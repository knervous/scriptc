//! The host's object table and its JavaScript-facing surface: the global names a page program reads (window,
//! document, console, performance, the timer functions), each object's properties and methods, and function objects
//! for methods read as values (`const log = console.log`). Plain values (objects, arrays, typed arrays, promises)
//! are `Kind::Value` entries whose data lives in values.rs.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;

use crate::dom::{self, NodeId};
use crate::timers;
use crate::values;

/// A value as the host holds it. `Object` and `Closure` references are borrowed unless the holder retained them.
#[derive(Clone, Debug)]
pub enum Value {
    Undefined,
    Null,
    Bool(bool),
    Number(f64),
    Str(String),
    Object(u64),
    Closure(u64),
    /// A compiled value the program handed over by reference (a class instance): opaque here, counted like a closure
    /// (the runtime's closure table holds it), and the same value when it goes back.
    Program(u64),
    /// A BigInt (the island's SCR_HV_BIGINT): a WebAssembly i64, or one the program hands a host function.
    BigInt(BigInt),
}

/// A BigInt as the host holds it: `Small` when it fits a signed 64-bit integer, else `Big`, its decimal text (a '-'
/// when negative, no leading zeros), so each value has one form and `==` compares values. The host carries BigInts and
/// converts them for WebAssembly (ToBigInt64, modulo 2^64); it does no other arithmetic on them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum BigInt {
    Small(i64),
    Big(String),
}

impl BigInt {
    /// A BigInt from decimal text (an optional sign, then digits; JavaScript's StringToBigInt also takes surrounding
    /// white space and 0x/0o/0b, which the callers that need it handle): None when it is not one.
    pub fn parse_decimal(text: &str) -> Option<BigInt> {
        let (negative, digits) = match text.as_bytes().first() {
            Some(b'-') => (true, &text[1..]),
            Some(b'+') => (false, &text[1..]),
            _ => (false, text),
        };
        if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        let digits = digits.trim_start_matches('0');
        if digits.is_empty() {
            return Some(BigInt::Small(0));
        }
        let signed = if negative { format!("-{digits}") } else { digits.to_string() };
        Some(match signed.parse::<i64>() {
            Ok(n) => BigInt::Small(n),
            Err(_) => BigInt::Big(signed),
        })
    }

    /// The value modulo 2^64 as an i64 (ToBigInt64; BigInt.asIntN(64, x)).
    pub fn wrapping_i64(&self) -> i64 {
        match self {
            BigInt::Small(n) => *n,
            BigInt::Big(text) => {
                let (negative, digits) = match text.strip_prefix('-') {
                    Some(d) => (true, d),
                    None => (false, text.as_str()),
                };
                let magnitude = digits.bytes().fold(0u64, |acc, d| acc.wrapping_mul(10).wrapping_add(u64::from(d - b'0')));
                (if negative { magnitude.wrapping_neg() } else { magnitude }) as i64
            }
        }
    }

    /// Its decimal text (BigInt.prototype.toString()).
    pub fn to_decimal(&self) -> String {
        match self {
            BigInt::Small(n) => n.to_string(),
            BigInt::Big(text) => text.clone(),
        }
    }
}

#[derive(Clone)]
pub(crate) enum Kind {
    Window,
    Console,
    Performance,
    Node(NodeId),
    /// A live list of a node's element children (`el.children`).
    Children(NodeId),
    /// A host function: a global (`setTimeout`), or a method read off its receiver.
    Function(Func),
    /// A DOM object that is not a node (dom.rs): a style, a class list, a node list, an event.
    Aux(dom::Aux),
    /// A plain value (values.rs holds its data under this reference).
    Value,
    /// A builtin namespace the program reads as a global: JSON, Object, Array (their statics, values.rs), and the
    /// host's constructors (URL).
    Builtin(&'static str),
    /// A DOM interface's prototype (prototypes.rs).
    Prototype(&'static str),
    /// A WHATWG URL (`new URL(input, base)`), parsed by the `url` crate as the page's URL is by the browser.
    Url(url::Url),
    /// A DOMMatrix or DOMMatrixReadOnly, and a DOMPoint or DOMPointReadOnly (geometry.rs).
    Matrix(std::rc::Rc<RefCell<crate::geometry::Matrix>>),
    Point(std::rc::Rc<RefCell<crate::geometry::Point>>),
    /// A fetch() Response (modules.rs: read in full by the network layer; the body is taken once).
    Response(std::rc::Rc<crate::modules::FetchResponse>),
    /// A Request (`new Request(input, init)`, or the one a layer's scheme handler is handed; modules.rs).
    Request(std::rc::Rc<crate::modules::FetchRequest>),
    /// A Headers list: a Response's or a Request's own (a change shows through it), or a new one. Names lowercased,
    /// in order.
    Headers(std::rc::Rc<RefCell<Vec<(String, String)>>>),
    /// One of the window's plain objects (page.rs: location, navigator, storage, a MediaQueryList, ...).
    Page(crate::page::PageObj),
    /// A ResizeObserver (true) or MutationObserver (false): its index in observers.rs.
    Observer(u32, bool),
    /// An IntersectionObserver: its index in intersections.rs.
    Intersection(u32),
    /// A Blob, a byte ReadableStream, a CompressionStream or DecompressionStream (streams.rs).
    Blob(std::rc::Rc<crate::streams::Blob>),
    ByteStream(std::rc::Rc<crate::streams::ByteStream>),
    Codec(crate::streams::Codec),
    /// A URLSearchParams: its name/value pairs, in order.
    SearchParams(std::rc::Rc<RefCell<Vec<(String, String)>>>),
    /// A URL's `searchParams`: a URLSearchParams over that URL object's query (it holds a count on the URL), read
    /// from the query on each call and written back to it when a call changes the pairs.
    UrlParams(u64),
    /// `getComputedStyle(el)`: the element's resolved style (getPropertyValue).
    Computed(NodeId),
    /// An ImageBitmap (a layer's image decode; bitmap.rs): its pixels until `close()`.
    Image(std::rc::Rc<crate::bitmap::Bitmap>),
    /// An OffscreenCanvas (render_thread.rs): a canvas the page handed a render thread, or one the program made.
    Canvas(std::rc::Rc<crate::render_thread::Canvas>),
    /// A MessageChannel (channels.rs): its two ports' objects, held while it lives.
    Channel(u64, u64),
    /// A MessagePort, by its id in channels.rs.
    Port(u32),
    /// A BroadcastChannel, by its id in channels.rs.
    Broadcast(u32),
    /// An IndexedDB object (idb.rs).
    Idb(crate::idb::Obj),
    /// The origin private file system's handles and streams (opfs.rs).
    FsHandle(std::rc::Rc<crate::opfs::Handle>),
    FsWritable(std::rc::Rc<crate::opfs::Writable>),
    FsSync(std::rc::Rc<crate::opfs::SyncHandle>),
    /// A worker piece's constructor (a `?worker` import's default export; workers.rs), by the piece's name.
    WorkerCtor(std::rc::Rc<str>),
    /// A Worker, by its id on this (its owner's) thread.
    Worker(u32),
    /// An Intl formatter (intl.rs): a NumberFormat, PluralRules or ListFormat.
    Intl(std::rc::Rc<crate::intl::Formatter>),
    /// An object of the layer's (layer.rs: its members, calls and construction are the layer's), by the layer's id.
    Layer(u64),
    /// An AbortController (its signal's state, and the signal's object, held while it lives) and an AbortSignal
    /// (abort.rs).
    AbortController(std::rc::Rc<crate::abort::Signal>, u64),
    /// An XMLHttpRequest (xhr.rs).
    Xhr(std::rc::Rc<crate::xhr::Xhr>),
    AbortSignal(std::rc::Rc<crate::abort::Signal>),
    /// An RTCPeerConnection and an RTCDataChannel, by their ids in rtc.rs.
    #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
    RtcPeer(u32),
    #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
    RtcChannel(u32),
    /// A Web Audio object (audio.rs): an AudioContext, a node, a param, the listener, a buffer.
    #[cfg(all(windows, feature = "audio"))]
    Audio(crate::audio::Handle),
    /// A WebAssembly object (wasm.rs): a Module, an Instance, an exported function, a Memory, a Table, a Global.
    #[cfg(feature = "wasm")]
    Wasm(crate::wasm::Obj),
    /// A WebGPU object (web_gpu.rs): `navigator.gpu` and what comes from it.
    #[cfg(feature = "gpu")]
    Gpu(std::rc::Rc<crate::web_gpu::Obj>),
}

thread_local! {
    /// The page objects' references, one each for the page's life (identity: `location === location`).
    static PAGE_OBJECTS: RefCell<HashMap<crate::page::PageObj, u64>> = RefCell::new(HashMap::new());
}

/// The host object for one of the page's objects (a borrowed reference to the one kept for identity).
pub fn page_object(p: crate::page::PageObj) -> Value {
    let r = PAGE_OBJECTS.with(|m| *m.borrow_mut().entry(p).or_insert_with(|| TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::Page(p)))));
    Value::Object(r)
}

/// A fresh host object of `kind`: its allocation's count drops when the current operation ends (as a plain value's
/// does), so it lives as long as someone holds it.
pub(crate) fn fresh(kind: Kind) -> u64 {
    let r = TABLE.with(|t| alloc(&mut t.borrow_mut(), kind));
    release_after_return(r);
    r
}

/// A new host object of the layer's (layer.rs `object_get` and the rest answer it), by the layer's id: its allocation's
/// count drops when the current operation ends, so a layer that keeps it retains it.
pub fn new_layer_object(id: u64) -> Value {
    Value::Object(fresh(Kind::Layer(id)))
}

/// The layer's id for one of its objects.
pub fn layer_object_id(r: u64) -> Option<u64> {
    match kind_of(r) {
        Some(Kind::Layer(id)) => Some(id),
        _ => None,
    }
}

/// New host objects for geometry.rs: a DOMMatrix (or DOMMatrixReadOnly) and a DOMPoint (or DOMPointReadOnly).
pub fn new_matrix(m: crate::geometry::Matrix) -> Value {
    Value::Object(fresh(Kind::Matrix(std::rc::Rc::new(RefCell::new(m)))))
}
pub fn new_point(p: crate::geometry::Point) -> Value {
    Value::Object(fresh(Kind::Point(std::rc::Rc::new(RefCell::new(p)))))
}
/// The matrix or point a host object holds (a copy), if it is one.
pub fn matrix_of(r: u64) -> Option<crate::geometry::Matrix> {
    match kind_of(r) {
        Some(Kind::Matrix(m)) => Some(*m.borrow()),
        _ => None,
    }
}
pub fn point_of(r: u64) -> Option<crate::geometry::Point> {
    match kind_of(r) {
        Some(Kind::Point(p)) => Some(*p.borrow()),
        _ => None,
    }
}

/// A new host object for a WebAssembly object (wasm.rs): its allocation's count dropped once the current operation's
/// result is out.
#[cfg(feature = "wasm")]
pub fn wasm_object(o: crate::wasm::Obj) -> Value {
    Value::Object(fresh(Kind::Wasm(o)))
}

/// The WebAssembly object a host object is, if it is one.
#[cfg(feature = "wasm")]
pub fn wasm_of(r: u64) -> Option<crate::wasm::Obj> {
    match kind_of(r) {
        Some(Kind::Wasm(o)) => Some(o),
        _ => None,
    }
}

/// A new host object for an IndexedDB one (idb.rs keeps one per piece of state while the program holds it).
pub fn new_idb(o: crate::idb::Obj) -> u64 {
    fresh(Kind::Idb(o))
}

/// The IndexedDB object a host object is, if it is one.
pub fn idb_of(r: u64) -> Option<crate::idb::Obj> {
    match kind_of(r) {
        Some(Kind::Idb(o)) => Some(o),
        _ => None,
    }
}

/// Whether a host object is a Response.
pub fn is_response(r: u64) -> bool {
    matches!(kind_of(r), Some(Kind::Response(_)))
}

/// A new host object for a Response.
pub fn new_response(r: crate::modules::FetchResponse) -> Value {
    Value::Object(fresh(Kind::Response(std::rc::Rc::new(r))))
}

/// A new host object for a Request.
pub fn new_request(r: crate::modules::FetchRequest) -> Value {
    Value::Object(fresh(Kind::Request(std::rc::Rc::new(r))))
}

/// The Content-Type a request body gives itself: text, a form's pairs, a Blob with a type.
pub fn body_type(v: &Value) -> Option<String> {
    match v {
        Value::Str(_) => Some("text/plain;charset=UTF-8".into()),
        Value::Object(r) => match kind_of(*r)? {
            Kind::SearchParams(_) | Kind::UrlParams(_) => Some("application/x-www-form-urlencoded;charset=UTF-8".into()),
            Kind::Blob(b) => (!b.kind.is_empty()).then(|| b.kind.clone()),
            _ => None,
        },
        _ => None,
    }
}

/// The Response `v` is, if it is one.
pub fn response_of(v: &Value) -> Option<std::rc::Rc<crate::modules::FetchResponse>> {
    match v {
        Value::Object(r) => match kind_of(*r) {
            Some(Kind::Response(x)) => Some(x),
            _ => None,
        },
        _ => None,
    }
}

/// The Request `v` is, if it is one.
pub fn request_of(v: &Value) -> Option<std::rc::Rc<crate::modules::FetchRequest>> {
    match v {
        Value::Object(r) => match kind_of(*r) {
            Some(Kind::Request(x)) => Some(x),
            _ => None,
        },
        _ => None,
    }
}

/// New host objects for streams.rs: a Blob, a byte stream, a codec.
pub fn new_blob(b: crate::streams::Blob) -> Value {
    Value::Object(fresh(Kind::Blob(std::rc::Rc::new(b))))
}
pub fn new_byte_stream(s: crate::streams::ByteStream) -> Value {
    Value::Object(fresh(Kind::ByteStream(std::rc::Rc::new(s))))
}
pub fn new_codec(c: crate::streams::Codec) -> Value {
    Value::Object(fresh(Kind::Codec(c)))
}
pub fn blob_of(r: u64) -> Option<std::rc::Rc<crate::streams::Blob>> {
    match kind_of(r) {
        Some(Kind::Blob(b)) => Some(b),
        _ => None,
    }
}
pub fn byte_stream_of(r: u64) -> Option<std::rc::Rc<crate::streams::ByteStream>> {
    match kind_of(r) {
        Some(Kind::ByteStream(s)) => Some(s),
        _ => None,
    }
}
/// A new host object for an OffscreenCanvas.
pub fn new_canvas(c: crate::render_thread::Canvas) -> Value {
    Value::Object(fresh(Kind::Canvas(std::rc::Rc::new(c))))
}
/// New host objects for opfs.rs: a file or directory handle, a writable stream, a sync access handle.
pub fn new_fs_handle(h: crate::opfs::Handle) -> Value {
    Value::Object(fresh(Kind::FsHandle(std::rc::Rc::new(h))))
}
pub fn new_fs_writable(w: crate::opfs::Writable) -> Value {
    Value::Object(fresh(Kind::FsWritable(std::rc::Rc::new(w))))
}
pub fn new_fs_sync(s: crate::opfs::SyncHandle) -> Value {
    Value::Object(fresh(Kind::FsSync(std::rc::Rc::new(s))))
}
thread_local! {
    /// The worker constructors, one per piece (identity), held for the thread's life.
    static WORKER_CTORS: RefCell<HashMap<String, u64>> = RefCell::new(HashMap::new());
}

/// A worker piece's constructor (workers.rs page_import).
pub fn worker_constructor(name: &str) -> Value {
    let r = WORKER_CTORS.with(|w| {
        *w.borrow_mut().entry(name.to_string()).or_insert_with(|| TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::WorkerCtor(name.into()))))
    });
    Value::Object(r)
}

/// A new Worker object (workers.rs construct).
pub fn new_worker(id: u32) -> Value {
    Value::Object(fresh(Kind::Worker(id)))
}

/// The signal an AbortSignal object is, if it is one (fetch's init.signal).
pub fn abort_signal_of(r: u64) -> Option<std::rc::Rc<crate::abort::Signal>> {
    match kind_of(r) {
        Some(Kind::AbortSignal(s)) => Some(s),
        _ => None,
    }
}

/// A new Web Audio object (audio.rs).
#[cfg(all(windows, feature = "audio"))]
pub fn new_audio(h: crate::audio::Handle) -> Value {
    Value::Object(fresh(Kind::Audio(h)))
}

/// The Web Audio object a reference is, if it is one.
#[cfg(all(windows, feature = "audio"))]
pub fn audio_of(r: u64) -> Option<crate::audio::Handle> {
    match kind_of(r) {
        Some(Kind::Audio(h)) => Some(h),
        _ => None,
    }
}

/// A new RTCDataChannel object (rtc.rs: one per channel, made when it is created or announced).
#[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
pub fn new_rtc_channel(id: u32) -> Value {
    Value::Object(fresh(Kind::RtcChannel(id)))
}

pub fn fs_handle_of(r: u64) -> Option<std::rc::Rc<crate::opfs::Handle>> {
    match kind_of(r) {
        Some(Kind::FsHandle(h)) => Some(h),
        _ => None,
    }
}
pub fn canvas_of(r: u64) -> Option<std::rc::Rc<crate::render_thread::Canvas>> {
    match kind_of(r) {
        Some(Kind::Canvas(c)) => Some(c),
        _ => None,
    }
}
pub fn codec_of(r: u64) -> Option<crate::streams::Codec> {
    match kind_of(r) {
        Some(Kind::Codec(c)) => Some(c),
        _ => None,
    }
}

/// A Headers object's pairs, when `v` is one.
pub fn headers_of(v: &Value) -> Option<std::rc::Rc<RefCell<Vec<(String, String)>>>> {
    match v {
        Value::Object(r) => match kind_of(*r) {
            Some(Kind::Headers(h)) => Some(h),
            _ => None,
        },
        _ => None,
    }
}

/// A HeadersInit's pairs (names lowercased): a Headers object, a sequence of [name, value] pairs, or a record's own
/// properties; nothing for undefined or null.
pub fn header_pairs(init: &Value) -> Result<Vec<(String, String)>, String> {
    if let Some(h) = headers_of(init) {
        return Ok(h.borrow().clone());
    }
    let Value::Object(r) = init else { return Ok(Vec::new()) };
    let r = *r;
    if values::is_array(r) {
        let n = match get(r, "length")? {
            Value::Number(n) => n as usize,
            _ => 0,
        };
        let mut pairs = Vec::with_capacity(n);
        for i in 0..n {
            let Value::Object(pair) = get(r, &i.to_string())? else { return Err("Failed to construct 'Headers': a header pair is not a sequence".into()) };
            pairs.push((to_display(&get(pair, "0")?).to_ascii_lowercase(), to_display(&get(pair, "1")?)));
        }
        return Ok(pairs);
    }
    own_keys(r).into_iter().map(|k| Ok((k.to_ascii_lowercase(), to_display(&get(r, &k)?)))).collect()
}

pub fn new_headers(pairs: Vec<(String, String)>) -> Value {
    Value::Object(fresh(Kind::Headers(std::rc::Rc::new(RefCell::new(pairs)))))
}

/// A Headers object over a Response's or a Request's own list (its changes show through).
pub fn headers_object(h: &std::rc::Rc<RefCell<Vec<(String, String)>>>) -> Value {
    Value::Object(fresh(Kind::Headers(h.clone())))
}

fn headers_call(h: &RefCell<Vec<(String, String)>>, name: &str, args: &[Value]) -> Result<Value, String> {
    let key = || args.first().map(to_display).unwrap_or_default().to_ascii_lowercase();
    let value = || args.get(1).map(to_display).unwrap_or_default().trim().to_string();
    let pair = |(k, v): &(String, String)| values::new_array(&[Value::Str(k.clone()), Value::Str(v.clone())]);
    // Iteration is in name order, as a Headers' sort-and-combine has it (one entry per name, values joined).
    let combined = || {
        let mut names: Vec<String> = h.borrow().iter().map(|(n, _)| n.clone()).collect();
        names.sort();
        names.dedup();
        names.into_iter().map(|n| {
            let v = h.borrow().iter().filter(|(k, _)| *k == n).map(|(_, v)| v.as_str()).collect::<Vec<_>>().join(", ");
            (n, v)
        }).collect::<Vec<_>>()
    };
    Ok(match name {
        "has" => {
            let key = key();
            Value::Bool(h.borrow().iter().any(|(n, _)| *n == key))
        }
        // Several values of one name join with ", ", as Headers.get does.
        "get" => {
            let key = key();
            let found: Vec<String> = h.borrow().iter().filter(|(n, _)| *n == key).map(|(_, v)| v.clone()).collect();
            if found.is_empty() { Value::Null } else { Value::Str(found.join(", ")) }
        }
        "getSetCookie" => values::new_array(&h.borrow().iter().filter(|(n, _)| n == "set-cookie").map(|(_, v)| Value::Str(v.clone())).collect::<Vec<_>>()),
        "append" => {
            h.borrow_mut().push((key(), value()));
            Value::Undefined
        }
        // The first entry of that name takes the value; the rest go.
        "set" => {
            let (key, value) = (key(), value());
            let mut pairs = h.borrow_mut();
            let mut seen = false;
            pairs.retain_mut(|(k, v)| {
                if *k != key {
                    return true;
                }
                if seen {
                    return false;
                }
                seen = true;
                *v = value.clone();
                true
            });
            if !seen {
                pairs.push((key, value));
            }
            Value::Undefined
        }
        "delete" => {
            let key = key();
            h.borrow_mut().retain(|(k, _)| *k != key);
            Value::Undefined
        }
        "forEach" => {
            let Some(callback) = args.first() else { return Err("Headers.forEach: the callback is not a function".into()) };
            for (k, v) in combined() {
                values::call_value(callback, None, &[Value::Str(v), Value::Str(k)])?;
            }
            Value::Undefined
        }
        "keys" => values::new_snapshot_iterator(combined().into_iter().map(|(k, _)| Value::Str(k)).collect()),
        "values" => values::new_snapshot_iterator(combined().into_iter().map(|(_, v)| Value::Str(v)).collect()),
        // Fresh pairs drop their own counts when the operation ends: the iterator's hold keeps them.
        "entries" => values::new_snapshot_iterator(combined().iter().map(pair).collect()),
        _ => return Err(format!("Headers.{name} is not a function")),
    })
}

pub fn url_href(v: &Value) -> Option<String> {
    match v {
        Value::Object(r) => match kind_of(*r) {
            Some(Kind::Url(u)) => Some(u.to_string()),
            _ => None,
        },
        _ => None,
    }
}

#[derive(Clone)]
enum Func {
    Global(&'static str),
    Method { receiver: u64, name: String },
    /// A prototype's accessor (prototypes.rs): reads the member off its `this`, past an accessor the program defined
    /// on that object (React's value tracker calls the interface's getter from its own).
    Getter(String),
    /// The writable accessor's setter: writes the member on its `this`, past the program's own accessor.
    Setter(String),
    /// `f.bind(thisArg, ...args)`: it holds the function, its receiver and the leading arguments.
    Bound { target: u64, this: Option<u64>, args: std::rc::Rc<Vec<Value>> },
}

struct Entry {
    rc: u64,
    kind: Kind,
}

#[derive(Default)]
struct Table {
    entries: Vec<Option<Entry>>,
    free: Vec<usize>,
    /// One reference per singleton and per node, for the object's life (identity).
    window: u64,
    console: u64,
    performance: u64,
    indexed_db: u64,
    globals: HashMap<&'static str, u64>,
    nodes: HashMap<NodeId, u64>,
    /// The live reference of each view of a node ([`view_key`]): `el.childNodes === el.childNodes`.
    views: HashMap<(u8, NodeId), u64>,
}

thread_local! {
    static TABLE: RefCell<Table> = RefCell::new(Table::default());
    /// Properties the program set on `window` (a page's expandos, e.g. a debug global): globals from then on.
    static WINDOW_PROPS: RefCell<Vec<(String, Value)>> = const { RefCell::new(Vec::new()) };
}

fn window_prop(name: &str) -> Option<Value> {
    WINDOW_PROPS.with(|p| p.borrow().iter().find(|(k, _)| k == name).map(|(_, v)| v.clone()))
}

fn alloc(t: &mut Table, kind: Kind) -> u64 {
    let entry = Entry { rc: 1, kind };
    match t.free.pop() {
        Some(i) => { t.entries[i] = Some(entry); i as u64 + 1 }
        None => { t.entries.push(Some(entry)); t.entries.len() as u64 }
    }
}

/// A node's own objects (its style, its lists, a canvas's context), each one object for as long as the program holds it.
fn view_key(kind: &Kind) -> Option<(u8, NodeId)> {
    use dom::Aux;
    Some(match kind {
        Kind::Children(n) => (0, *n),
        Kind::Aux(Aux::Style(n)) => (1, *n),
        Kind::Aux(Aux::ClassList(n)) => (2, *n),
        Kind::Aux(Aux::Dataset(n)) => (3, *n),
        Kind::Aux(Aux::ChildNodes(n)) => (4, *n),
        Kind::Aux(Aux::Attributes(n)) => (5, *n),
        Kind::Aux(Aux::Sheet(n)) => (6, *n),
        Kind::Aux(Aux::Rules(n)) => (7, *n),
        Kind::Aux(Aux::Canvas2d(n)) => (8, *n),
        // One object per Animation, per its effect, and the document's timeline (animations.rs).
        Kind::Aux(Aux::Anim(dom::animations::Handle::Animation(id))) => (9, NodeId::from_u64(*id)),
        Kind::Aux(Aux::Anim(dom::animations::Handle::Effect(id))) => (10, NodeId::from_u64(*id)),
        Kind::Aux(Aux::Anim(dom::animations::Handle::Timeline)) => (11, NodeId::from_u64(0)),
        _ => return None,
    })
}

/// A count of the view's live reference, else of a new one.
fn alloc_view(t: &mut Table, kind: Kind) -> u64 {
    let Some(key) = view_key(&kind) else { return alloc(t, kind) };
    if let Some(&r) = t.views.get(&key)
        && let Some(Some(e)) = t.entries.get_mut(r as usize - 1)
    {
        e.rc += 1;
        return r;
    }
    let r = alloc(t, kind);
    t.views.insert(key, r);
    r
}

/// Whether postMessage on this object sends what channels.rs `posted` clones: a worker, a port, a broadcast channel, a
/// worker's own scope.
pub fn takes_message(r: u64) -> bool {
    match kind_of(r) {
        Some(Kind::Worker(_) | Kind::Port(_) | Kind::Broadcast(_)) => true,
        Some(Kind::Window) => crate::workers::in_worker(),
        _ => false,
    }
}

pub(crate) fn kind_of(r: u64) -> Option<Kind> {
    TABLE.with(|t| t.borrow().entries.get((r as usize).wrapping_sub(1))?.as_ref().map(|e| e.kind.clone()))
}

/// A reference's count (0 when it names nothing).
pub fn count(r: u64) -> u64 {
    TABLE.with(|t| t.borrow().entries.get((r as usize).wrapping_sub(1)).and_then(|e| e.as_ref()).map_or(0, |e| e.rc))
}

pub fn retain(r: u64) {
    // try_with: at exit the table may be gone before the program's last counts are (abi::exiting).
    let _ = TABLE.try_with(|t| {
        if let Some(Some(e)) = t.borrow_mut().entries.get_mut((r as usize).wrapping_sub(1)) {
            e.rc += 1;
        }
    });
}

pub fn release(r: u64) {
    let Ok(freed) = TABLE.try_with(|t| {
        let mut t = t.borrow_mut();
        let i = (r as usize).wrapping_sub(1);
        let Some(Some(e)) = t.entries.get_mut(i) else { return None };
        e.rc -= 1;
        if e.rc > 0 {
            return None;
        }
        // The table holds each builtin for good, so a count somewhere was dropped twice. Freed, its slot would go to
        // the next object made, and the program's `new URL()` would reach that one.
        if let Kind::Builtin(name) = &e.kind {
            e.rc = 1;
            eprintln!("scriptc-host: {name} was released once too often (a host error): kept");
            return None;
        }
        let kind = t.entries[i].take().map(|e| e.kind);
        t.free.push(i);
        if let Some(Kind::Node(n)) = &kind {
            t.nodes.remove(n);
        }
        if let Some(key) = kind.as_ref().and_then(view_key) {
            t.views.remove(&key);
        }
        kind
    }) else {
        return;
    };
    if freed.is_some() {
        crate::abi::object_disposed(r);
    }
    match freed {
        // A method function holds its receiver.
        Some(Kind::Function(Func::Method { receiver, .. })) => release(receiver),
        Some(Kind::Function(Func::Bound { target, this, args })) => {
            release(target);
            if let Some(t) = this {
                release(t);
            }
            for v in std::rc::Rc::unwrap_or_clone(args) {
                values::release_value(v);
            }
        }
        Some(Kind::UrlParams(url)) => release(url),
        Some(Kind::Aux(a)) => dom::aux_freed(&a),
        Some(Kind::Canvas(c)) => dom::canvas2d::offscreen_freed(c.id.get()),
        Some(Kind::Value) => values::free(r),
        Some(Kind::Channel(a, b)) => {
            release(a);
            release(b);
        }
        Some(Kind::Port(id)) => crate::channels::port_freed(id),
        Some(Kind::Worker(id)) => crate::workers::worker_freed(id),
        Some(Kind::Broadcast(id)) => crate::channels::broadcast_freed(id),
        Some(Kind::Idb(o)) => crate::idb::freed(&o),
        Some(Kind::AbortController(_, signal)) => release(signal),
        Some(Kind::AbortSignal(s)) => s.freed(),
        Some(Kind::Xhr(x)) => x.freed(),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Some(Kind::RtcPeer(id)) => crate::rtc::peer_freed(id),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Some(Kind::RtcChannel(id)) => crate::rtc::channel_freed(id),
        #[cfg(all(windows, feature = "audio"))]
        Some(Kind::Audio(h)) => crate::audio::freed(h),
        Some(Kind::Layer(id)) => crate::layer::get().object_released(id),
        #[cfg(feature = "wasm")]
        Some(Kind::Wasm(o)) => crate::wasm::freed(r, o),
        #[cfg(feature = "gpu")]
        Some(Kind::Gpu(o)) => crate::web_gpu::freed(&o),
        _ => {}
    }
}

/// A fresh plain value's reference (its data is the caller's to store in values.rs); the allocation count is the
/// current operation's, dropped once its result is out.
pub fn alloc_value() -> u64 {
    let r = TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::Value));
    release_after_return(r);
    r
}

pub fn is_value(r: u64) -> bool {
    matches!(kind_of(r), Some(Kind::Value))
}

/// A singleton's reference, made on first use and held by the table (so it is never freed).
fn singleton(pick: fn(&mut Table) -> &mut u64, kind: Kind) -> u64 {
    TABLE.with(|t| {
        let mut t = t.borrow_mut();
        if *pick(&mut t) == 0 {
            let r = alloc(&mut t, kind);
            *pick(&mut t) = r;
        }
        *pick(&mut t)
    })
}

/// A host function global (render_thread.rs's hooks), as a value.
pub fn global_function_value(name: &'static str) -> Value {
    Value::Object(global_function(name))
}

fn global_function(name: &'static str) -> u64 {
    TABLE.with(|t| {
        let mut t = t.borrow_mut();
        if let Some(r) = t.globals.get(name) {
            return *r;
        }
        let r = alloc(&mut t, Kind::Function(Func::Global(name)));
        t.globals.insert(name, r);
        r
    })
}

/// A builtin namespace's one reference (held by the table, like the singletons).
pub fn builtin(name: &'static str) -> u64 {
    TABLE.with(|t| {
        let mut t = t.borrow_mut();
        if let Some(r) = t.globals.get(name) {
            return *r;
        }
        let r = alloc(&mut t, Kind::Builtin(name));
        t.globals.insert(name, r);
        r
    })
}

/// A DOM interface's prototype, one for the page's life (identity).
pub fn interface_prototype(interface: &'static str) -> Value {
    thread_local!(static PROTOTYPES: RefCell<HashMap<&'static str, u64>> = RefCell::new(HashMap::new()));
    let r = PROTOTYPES.with(|m| *m.borrow_mut().entry(interface).or_insert_with(|| TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::Prototype(interface)))));
    Value::Object(r)
}

/// The interface `r` is the prototype of, if it is one.
pub fn prototype_interface(r: u64) -> Option<&'static str> {
    match kind_of(r) {
        Some(Kind::Prototype(interface)) => Some(interface),
        _ => None,
    }
}

/// A prototype's accessor for `name`, as a function.
pub fn getter(name: &str) -> Value {
    Value::Object(fresh(Kind::Function(Func::Getter(name.to_string()))))
}

/// A prototype accessor's setter as a function (prototypes.rs `own_descriptor`).
pub fn setter(name: &str) -> Value {
    Value::Object(fresh(Kind::Function(Func::Setter(name.to_string()))))
}

/// The one reference for a node (identity), made on first use. The table's own count is the node's.
/// The node a host object is, if it is one.
pub fn node_of(r: u64) -> Option<NodeId> {
    match kind_of(r) {
        Some(Kind::Node(n)) => Some(n),
        _ => None,
    }
}

pub fn node_ref(n: NodeId) -> u64 {
    TABLE.with(|t| {
        let mut t = t.borrow_mut();
        if let Some(r) = t.nodes.get(&n) {
            return *r;
        }
        let r = alloc(&mut t, Kind::Node(n));
        t.nodes.insert(n, r);
        r
    })
}

pub fn node_id(r: u64) -> Option<NodeId> {
    match kind_of(r) {
        Some(Kind::Node(n)) => Some(n),
        _ => None,
    }
}

const GLOBAL_FUNCTIONS: &[&str] = &["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "queueMicrotask", "fetch", "scriptcNodeFetch", "parseInt", "parseFloat", "atob", "btoa", "matchMedia", "getComputedStyle", "requestIdleCallback", "cancelIdleCallback", "scrollTo", "scroll", "scrollBy", "open", "Boolean", "String", "Number", "isNaN", "isFinite", "structuredClone", "createImageBitmap"];

/// An IdleDeadline's timeRemaining (requestIdleCallback's deadline object): a host function, not a global.
const IDLE_TIME_REMAINING: &str = "IdleDeadline.timeRemaining";

/// The longest idle period a browser grants an idle callback (the spec's 50 ms).
const IDLE_PERIOD_MS: f64 = 50.0;

pub fn global(name: &str) -> Result<Value, String> {
    // Off the main thread (a render thread, as the web's worker): the page hooks (render_thread.rs), and a worker's scope, so no
    // window, document or AppKit is ever made there.
    let off_main = !crate::render_thread::is_main_thread();
    // A worker's scope (workers.rs): its handler and functions read bare (`onmessage`, `postMessage(...)`).
    if crate::workers::in_worker() {
        if let Some(v) = crate::workers::scope_get(name) {
            return Ok(v);
        }
        if crate::workers::SCOPE_METHODS.contains(&name) {
            let scope = singleton(|t| &mut t.window, Kind::Window);
            retain(scope);
            let f = TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::Function(Func::Method { receiver: scope, name: name.to_string() })));
            release_after_return(f);
            return Ok(Value::Object(f));
        }
        if let Some(v) = crate::layer::get().worker_global(name) {
            return Ok(v);
        }
    } else if let Some(v) = crate::layer::get().global(name) {
        return Ok(v);
    }
    if off_main {
        crate::render_thread::trace_global(name);
        if crate::render_thread::hides(name) {
            return Err(format!("{name} is not defined"));
        }
    }
    if let Some(v) = window_prop(name) {
        return Ok(v);
    }
    if let Some(p) = crate::page::window_object(name).filter(|_| !off_main || matches!(name, "location" | "navigator" | "crypto")) {
        return Ok(page_object(p));
    }
    // The window's own numbers read bare (`innerWidth`), as on the page; a worker has only its scope's
    // (WorkerGlobalScope's crossOriginIsolated, isSecureContext, origin).
    if let Some(v) = crate::page::window_get(name).filter(|_| !off_main || matches!(name, "crossOriginIsolated" | "isSecureContext" | "origin")) {
        return Ok(v);
    }
    Ok(match name {
        "window" | "globalThis" | "self" => Value::Object(singleton(|t| &mut t.window, Kind::Window)),
        // The document is Blitz's root node (one reference, as every node).
        "document" => Value::Object(node_ref(dom::document())),
        "console" => Value::Object(singleton(|t| &mut t.console, Kind::Console)),
        "performance" => Value::Object(singleton(|t| &mut t.performance, Kind::Performance)),
        "JSON" => Value::Object(builtin("JSON")),
        "CSS" if !off_main => Value::Object(builtin("CSS")),
        "Object" => Value::Object(builtin("Object")),
        "Reflect" => Value::Object(builtin("Reflect")),
        "Array" => Value::Object(builtin("Array")),
        // The page's Promise statics over host values (values.rs promise_join): compiled code calls them when its
        // inputs are host promises.
        "Promise" => Value::Object(builtin("Promise")),
        "URL" => Value::Object(builtin("URL")),
        // Geometry Interfaces (geometry.rs).
        "DOMMatrix" => Value::Object(builtin("DOMMatrix")),
        "DOMMatrixReadOnly" => Value::Object(builtin("DOMMatrixReadOnly")),
        "DOMPoint" => Value::Object(builtin("DOMPoint")),
        "DOMPointReadOnly" => Value::Object(builtin("DOMPointReadOnly")),
        "Uint8Array" => Value::Object(builtin("Uint8Array")),
        "Int8Array" => Value::Object(builtin("Int8Array")),
        "Uint8ClampedArray" => Value::Object(builtin("Uint8ClampedArray")),
        "Uint16Array" => Value::Object(builtin("Uint16Array")),
        "Int16Array" => Value::Object(builtin("Int16Array")),
        "Uint32Array" => Value::Object(builtin("Uint32Array")),
        "Int32Array" => Value::Object(builtin("Int32Array")),
        "Float32Array" => Value::Object(builtin("Float32Array")),
        "Float64Array" => Value::Object(builtin("Float64Array")),
        "ArrayBuffer" => Value::Object(builtin("ArrayBuffer")),
        "ResizeObserver" => Value::Object(builtin("ResizeObserver")),
        "MutationObserver" => Value::Object(builtin("MutationObserver")),
        "IntersectionObserver" => Value::Object(builtin("IntersectionObserver")),
        "URLSearchParams" => Value::Object(builtin("URLSearchParams")),
        "DOMParser" if !off_main => Value::Object(builtin("DOMParser")),
        // ECMA-402's formatters (intl.rs).
        "Intl" => Value::Object(builtin("Intl")),
        "Blob" => Value::Object(builtin("Blob")),
        "File" => Value::Object(builtin("File")),
        "Response" => Value::Object(builtin("Response")),
        "Request" => Value::Object(builtin("Request")),
        "Headers" => Value::Object(builtin("Headers")),
        "CompressionStream" => Value::Object(builtin("CompressionStream")),
        "DecompressionStream" => Value::Object(builtin("DecompressionStream")),
        "OffscreenCanvas" => Value::Object(builtin("OffscreenCanvas")),
        "ImageData" => Value::Object(builtin("ImageData")),
        // A window's and a worker's both (channels.rs).
        "MessageChannel" => Value::Object(builtin("MessageChannel")),
        // The DOMException interface (an Error of a DOM name: instanceof and the constructor).
        "DOMException" => Value::Object(builtin("DOMException")),
        // The native error constructors (instanceof and `new`): the host's own errors (a rejected fetch's TypeError, a
        // DOMException) are these, so a page tests them as it does in a browser.
        n if ERROR_CTORS.contains(&n) => Value::Object(builtin(ERROR_CTORS.iter().copied().find(|c| *c == n).expect("an error constructor"))),
        // The Gamepad API's event interface (the window's).
        "GamepadEvent" if !off_main => Value::Object(builtin("GamepadEvent")),
        "BroadcastChannel" => Value::Object(builtin("BroadcastChannel")),
        // A window's and a worker's both (idb.rs).
        "indexedDB" => Value::Object(singleton(|t| &mut t.indexed_db, Kind::Idb(crate::idb::Obj::Factory))),
        _ if let Some(i) = crate::idb::INTERFACES.iter().find(|i| **i == name) => Value::Object(builtin(i)),
        // abort.rs.
        "AbortController" => Value::Object(builtin("AbortController")),
        "AbortSignal" => Value::Object(builtin("AbortSignal")),
        "XMLHttpRequest" => Value::Object(builtin("XMLHttpRequest")),
        // WebGPU's interfaces and its tables of flags (web_gpu.rs).
        #[cfg(feature = "gpu")]
        _ if let Some(i) = crate::web_gpu::global(name) => Value::Object(builtin(i)),
        // WebAssembly on wasmtime (wasm.rs): only in a host built with it, as in an engine built without it.
        #[cfg(feature = "wasm")]
        "WebAssembly" => Value::Object(builtin("WebAssembly")),
        // WebRTC's data channels (rtc.rs).
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        "RTCPeerConnection" => Value::Object(builtin("RTCPeerConnection")),
        // Web Audio (audio.rs): the page's main thread, once an output engine could be made.
        #[cfg(all(windows, feature = "audio"))]
        "AudioContext" if !off_main && crate::audio::available() => Value::Object(builtin("AudioContext")),
        // HTMLAudioElement's constructor (`new Audio()`; audio.rs), on the same output.
        #[cfg(all(windows, feature = "audio"))]
        "Audio" if !off_main && crate::audio::available() => Value::Object(builtin("Audio")),
        // Elsewhere `new Audio()` makes an <audio> element, which plays nothing here (its play() rejects, dom.rs).
        #[cfg(not(all(windows, feature = "audio")))]
        "Audio" if !off_main => Value::Object(builtin("Audio")),
        // Hidden unless the layer has it (an Electron page) or SCRIPTC_HOST_WORKER_GLOBAL=1, and this executable has
        // worker pieces to run (workers.rs), on every platform: with it defined, a page's decoder that checks `typeof Worker === 'undefined'` leaves its
        // main-thread path for a real worker that may not run it (a dynamic island limit: "an 'unknown' value holding
        // a runtime handle cannot enter dynamically-executed code", "setting 'log' on a dynamic console is not
        // supported yet"). The `?worker` imports
        // (workers.rs page_import) do not need the global, and the one-thread build (no worker pieces) never had it.
        "Worker" if crate::workers::any() && (crate::layer::get().worker_constructor() || std::env::var_os("SCRIPTC_HOST_WORKER_GLOBAL").is_some()) => Value::Object(builtin("Worker")),
        // The DOM's interface objects (instanceof targets, as a browser's window members).
        _ if dom::INTERFACES.contains(&name) => Value::Object(builtin(dom::INTERFACES.iter().find(|i| **i == name).copied().unwrap())),
        _ => match GLOBAL_FUNCTIONS.iter().find(|g| **g == name) {
            Some(g) => Value::Object(global_function(g)),
            // The window's own methods read bare (`addEventListener(...)`), bound to the window.
            None if !off_main && (dom::window_has_method(name) || crate::page::is_window_method(name)) => {
                let window = singleton(|t| &mut t.window, Kind::Window);
                retain(window);
                let f = TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::Function(Func::Method { receiver: window, name: name.to_string() })));
                release_after_return(f);
                Value::Object(f)
            }
            None => {
                unanswered(&format!("global {name}"));
                return Err(format!("{name} is not defined"));
            }
        },
    })
}

pub fn get(obj: u64, name: &str) -> Result<Value, String> {
    let kind = kind_of(obj).ok_or_else(|| format!("a released host object (reading {name})"))?;
    if let Some((getter, _)) = crate::prototypes::accessor(&kind, name) {
        return if matches!(getter, Value::Undefined) { Ok(Value::Undefined) } else { values::call_value(&getter, Some(obj), &[]) };
    }
    platform_get(obj, kind, name)
}

/// The member as the platform answers it, past an accessor the program defined on the object.
fn platform_get(obj: u64, kind: Kind, name: &str) -> Result<Value, String> {
    let property = match &kind {
        // A render thread's global object reads as a worker's (global's filter), the page's members not among them.
        Kind::Window if crate::workers::in_worker() && crate::workers::scope_get(name).is_some() => crate::workers::scope_get(name),
        Kind::Window if name == "constructor" => Some(Value::Object(builtin("Window"))),
        Kind::Window if !crate::render_thread::is_main_thread() => global(name).ok(),
        Kind::Window => crate::page::window_get(name).or_else(|| global(name).ok()),
        Kind::Page(p) => crate::page::get(*p, name),
        Kind::Performance => crate::user_timing::get(name),
        Kind::Console => None,
        Kind::Node(n) => dom::get(*n, name)?,
        Kind::Aux(a) => dom::aux_get(a, name)?,
        Kind::Children(n) => {
            let children = dom::element_children(*n);
            if name == "length" {
                Some(Value::Number(children.len() as f64))
            } else {
                name.parse::<usize>().ok().map(|i| children.get(i).map_or(Value::Undefined, |c| Value::Object(node_ref(*c))))
            }
        }
        Kind::Function(_) => match name {
            "name" => Some(Value::Str(String::new())),
            _ => None,
        },
        Kind::Value => values::get(obj, name)?,
        Kind::Layer(id) => Some(crate::layer::get().object_get(*id, name)?),
        // Intl's constructors (`Intl.PluralRules`).
        Kind::Builtin("Intl") => crate::intl::namespace_get(name).map(|ctor| Value::Object(builtin(ctor))),
        // WebAssembly's constructors and error types (`WebAssembly.Memory`).
        #[cfg(feature = "wasm")]
        Kind::Builtin("WebAssembly") => crate::wasm::namespace_get(name).map(|ctor| Value::Object(builtin(ctor))),
        #[cfg(feature = "wasm")]
        Kind::Wasm(o) => crate::wasm::get(*o, name)?,
        #[cfg(feature = "gpu")]
        Kind::Gpu(o) => crate::web_gpu::get(o, name),
        #[cfg(feature = "gpu")]
        Kind::Builtin(b) if crate::web_gpu::constant(b, name).is_some() => crate::web_gpu::constant(b, name),
        Kind::Intl(_) => None,
        // A constructor's name (`window.HTMLElement.name`); the namespaces have none.
        Kind::Builtin(ctor) if name == "name" && !matches!(*ctor, "JSON" | "CSS" | "Math" | "Reflect" | "Atomics") => Some(Value::Str(ctor.rsplit('.').next().unwrap_or(ctor).to_string())),
        Kind::Builtin(interface) if name == "prototype" && dom::INTERFACES.contains(interface) => Some(interface_prototype(interface)),
        // Node's constants on the DOM's interface objects (`Node.TEXT_NODE`).
        Kind::Builtin("XMLHttpRequest") if crate::xhr::constant(name).is_some() => crate::xhr::constant(name),
        Kind::Builtin(interface) => dom::node_constant(interface, name).map(Value::Number),
        // A prototype's methods are read below. Its accessors read null, so `'id' in Element.prototype` is true (a browser
        // throws "Illegal invocation" for the read itself).
        Kind::Prototype(interface) if name == "constructor" => dom::INTERFACES.contains(interface).then(|| Value::Object(builtin(interface))),
        Kind::Prototype(interface) => (crate::prototypes::inherited(interface, name) == Some(crate::prototypes::Member::Getter)).then_some(Value::Null),
        // A view over this URL's query, holding the URL (a fresh view per read: the pairs live in the URL).
        Kind::Url(_) if name == "searchParams" => {
            retain(obj);
            Some(Value::Object(fresh(Kind::UrlParams(obj))))
        }
        Kind::Url(u) => url_get(u, name)?,
        Kind::Matrix(m) => crate::geometry::matrix_get(&m.borrow(), name),
        Kind::Point(p) => crate::geometry::point_get(&p.borrow(), name),
        Kind::Response(r) => match name {
            "headers" => Some(headers_object(&r.headers)),
            _ => crate::modules::response_get(r, name),
        },
        Kind::Request(r) => match name {
            "headers" => Some(headers_object(&r.headers)),
            _ => crate::modules::request_get(r, name),
        },
        Kind::Headers(_) => None,
        Kind::Blob(b) => crate::streams::blob_get(b, name),
        Kind::ByteStream(s) => crate::streams::stream_get(s, name),
        Kind::Codec(_) => None,
        Kind::Canvas(c) => crate::render_thread::canvas_get(c, name),
        Kind::Channel(a, b) => match name {
            "port1" => Some(Value::Object(*a)),
            "port2" => Some(Value::Object(*b)),
            _ => None,
        },
        Kind::Port(id) => crate::channels::port_get(*id, name),
        Kind::Broadcast(id) => crate::channels::broadcast_get(*id, name),
        Kind::Idb(o) => crate::idb::get(o, name)?,
        Kind::FsHandle(h) => crate::opfs::handle_get(h, name),
        Kind::FsWritable(_) | Kind::FsSync(_) | Kind::WorkerCtor(_) => None,
        Kind::Worker(id) => crate::workers::worker_get(*id, name),
        Kind::AbortController(_, signal) => (name == "signal").then_some(Value::Object(*signal)),
        Kind::AbortSignal(s) => crate::abort::signal_get(s, name),
        Kind::Xhr(x) => crate::xhr::get(x, name),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcPeer(id) => crate::rtc::peer_get(*id, name),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcChannel(id) => crate::rtc::channel_get(*id, name),
        #[cfg(all(windows, feature = "audio"))]
        Kind::Audio(h) => crate::audio::get(*h, name)?,
        // An observer has methods only.
        Kind::Observer(..) => None,
        Kind::Intersection(id) => crate::intersections::get(*id, name),
        Kind::SearchParams(p) => (name == "size").then(|| Value::Number(p.borrow().len() as f64)),
        Kind::UrlParams(url) => (name == "size").then(|| Value::Number(url_pairs(*url).len() as f64)),
        // A property read by name (`style.visibility`, `style.backgroundColor`): the resolved value of its kebab-case
        // property, as getPropertyValue answers it (`cssFloat` is `float`).
        Kind::Computed(n) if name != "getPropertyValue" => Some(Value::Str(dom::resolved_style(*n, &css_property_name(name)))),
        Kind::Computed(_) => None,
        // Its size, 0 once closed.
        Kind::Image(b) => {
            let size = b.borrow().as_ref().map_or((0, 0), |p| (p.width, p.height));
            match name {
                "width" => Some(Value::Number(f64::from(size.0))),
                "height" => Some(Value::Number(f64::from(size.1))),
                _ => None,
            }
        }
    };
    if let Some(v) = property {
        return Ok(v);
    }
    // A method read as a value: a function bound to its receiver.
    if has_method(&kind, name) || (matches!(kind, Kind::Value) && values::has_method(obj, name)) {
        retain(obj);
        let f = TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::Function(Func::Method { receiver: obj, name: name.to_string() })));
        // The new function's only count is the caller's: hand it over without another retain.
        let v = Value::Object(f);
        release_after_return(f);
        return Ok(v);
    }
    // `value.constructor`: its interface object, or Object, Array, an error's or a typed array's constructor.
    if name == "constructor" {
        if let Some(Ok(ctor)) = constructor_name(obj, &kind).map(|n| global(&n)) {
            return Ok(ctor);
        }
    }
    trace_undefined(&kind, name);
    Ok(Value::Undefined)
}

fn constructor_name(obj: u64, kind: &Kind) -> Option<String> {
    match kind {
        Kind::Value => values::constructor_name(obj),
        // A node's or another DOM object's interface (`input.constructor === HTMLInputElement`, whose prototype React's
        // value tracker reads `value` from).
        Kind::Node(_) | Kind::Aux(_) => crate::prototypes::interface_of(obj).filter(|i| dom::INTERFACES.contains(i)).map(str::to_string),
        #[cfg(feature = "gpu")]
        Kind::Gpu(_) => Some(kind_label(kind)),
        Kind::Url(_) | Kind::SearchParams(_) | Kind::UrlParams(_) | Kind::Response(_) | Kind::Request(_) | Kind::Headers(_) | Kind::Blob(_)
        | Kind::Codec(_) | Kind::Canvas(_) | Kind::Channel(..) | Kind::Broadcast(_) | Kind::Idb(_) | Kind::AbortController(..) | Kind::AbortSignal(_) | Kind::Xhr(_) => Some(kind_label(kind)),
        _ => None,
    }
}

/// A CSSStyleDeclaration member's property name: camelCase to kebab-case (`webkitTransform` to `-webkit-transform`).
fn css_property_name(name: &str) -> String {
    if name == "cssFloat" {
        return "float".into();
    }
    let mut out = String::with_capacity(name.len() + 4);
    if name.starts_with("webkit") || name.starts_with("moz") {
        out.push('-');
    }
    for c in name.chars() {
        if c.is_ascii_uppercase() {
            out.push('-');
            out.push(c.to_ascii_lowercase());
        } else {
            out.push(c);
        }
    }
    out
}

/// SCRIPTC_HOST_TRACE_UNDEFINED=1 (or SCRIPTC_HOST_TRACE_UNANSWERED=1): each member a host object (not a plain value)
/// answers undefined, once per kind and name, on stderr. A compiled `expected number, got undefined` does not say what
/// it read; this names the candidates.
fn trace_undefined(kind: &Kind, name: &str) {
    if matches!(kind, Kind::Value) {
        return;
    }
    unanswered(&format!("property {}.{name}", kind_label(kind)));
}

/// A host object's kind as the call trace names it (abi.rs `calls`; SCRIPTC_HOST_TRACE_CALLS only).
pub fn trace_label(r: u64) -> String {
    match kind_of(r) {
        Some(Kind::Value) => match values::trace_kind(r) {
            Some(k) => k.to_string(),
            None => "value".to_string(),
        },
        Some(k) => kind_label(&k),
        None => "released".to_string(),
    }
}

/// A host object's kind as the unanswered trace names it.
fn kind_label(kind: &Kind) -> String {
    match kind {
        Kind::Value => "value".to_string(),
        Kind::Window => "window".to_string(),
        Kind::Console => "console".to_string(),
        Kind::Performance => "performance".to_string(),
        Kind::Node(n) => format!("node <{}>", dom::tag_of(*n).unwrap_or_default()),
        Kind::Children(_) => "children".to_string(),
        Kind::Function(Func::Global(g)) => format!("function {g}"),
        Kind::Layer(id) => format!("layer object {id}"),
        Kind::Function(Func::Method { name, .. }) => format!("function {name}"),
        Kind::Function(Func::Getter(name)) => format!("getter {name}"),
        Kind::Function(Func::Setter(name)) => format!("setter {name}"),
        Kind::Function(Func::Bound { .. }) => "function bound".to_string(),
        Kind::Aux(dom::Aux::ClassList(_)) => "DOMTokenList".to_string(),
        Kind::Aux(a) => dom::aux_display(a).trim_start_matches("[object ").trim_end_matches(']').to_string(),
        Kind::Builtin(b) => format!("builtin {b}"),
        Kind::Prototype(i) => format!("{i}.prototype"),
        Kind::Url(_) => "URL".to_string(),
        Kind::Matrix(m) => if m.borrow().read_only { "DOMMatrixReadOnly" } else { "DOMMatrix" }.to_string(),
        Kind::Point(p) => if p.borrow().read_only { "DOMPointReadOnly" } else { "DOMPoint" }.to_string(),
        Kind::Response(_) => "Response".to_string(),
        Kind::Request(_) => "Request".to_string(),
        Kind::Blob(_) => "Blob".to_string(),
        Kind::ByteStream(s) => if s.reader { "ReadableStreamDefaultReader" } else { "ReadableStream" }.to_string(),
        Kind::Codec(c) => if c.compress { "CompressionStream" } else { "DecompressionStream" }.to_string(),
        Kind::Headers(_) => "Headers".to_string(),
        Kind::Page(p) => format!("page {p:?}"),
        Kind::Observer(..) | Kind::Intersection(_) => "observer".to_string(),
        Kind::SearchParams(_) | Kind::UrlParams(_) => "URLSearchParams".to_string(),
        Kind::Computed(_) => "computed style".to_string(),
        Kind::Image(_) => "ImageBitmap".to_string(),
        Kind::Canvas(_) => "OffscreenCanvas".to_string(),
        Kind::Channel(..) => "MessageChannel".to_string(),
        Kind::Port(_) => "MessagePort".to_string(),
        Kind::Broadcast(_) => "BroadcastChannel".to_string(),
        Kind::Idb(o) => crate::idb::interfaces(o)[0].to_string(),
        Kind::FsHandle(_) => "FileSystemHandle".to_string(),
        Kind::FsWritable(_) => "FileSystemWritableFileStream".to_string(),
        Kind::FsSync(_) => "FileSystemSyncAccessHandle".to_string(),
        Kind::WorkerCtor(n) => format!("worker constructor {n}"),
        Kind::Worker(_) => "Worker".to_string(),
        Kind::Intl(_) => "Intl formatter".to_string(),
        Kind::AbortController(..) => "AbortController".to_string(),
        Kind::AbortSignal(_) => "AbortSignal".to_string(),
        Kind::Xhr(_) => "XMLHttpRequest".to_string(),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcPeer(_) => "RTCPeerConnection".to_string(),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcChannel(_) => "RTCDataChannel".to_string(),
        #[cfg(all(windows, feature = "audio"))]
        Kind::Audio(h) => crate::audio::interface(*h).to_string(),
        #[cfg(feature = "wasm")]
        Kind::Wasm(o) => crate::wasm::interface(*o).to_string(),
        #[cfg(feature = "gpu")]
        Kind::Gpu(o) => o.interface().to_string(),
    }
}

/// What Object.prototype.toString names a host object (`[object X]`'s X): the window's `Window`, a DOM object's
/// interface, a page object's, a plain value's kind (`Object`, `Array`, `Promise`, an Error's `Error`, a typed array's
/// element type), a function's `Function`, a namespace's own name. dnd-kit tells the window from a node by it
/// (`Object.prototype.toString.call(el) === "[object Window]"`).
pub fn object_tag(r: u64) -> String {
    let Some(kind) = kind_of(r) else { return "Object".into() };
    match kind {
        Kind::Window => "Window".into(),
        Kind::Console => "console".into(),
        Kind::Performance => "Performance".into(),
        Kind::Node(n) => dom::interface_name(n).to_string(),
        Kind::Children(_) => "HTMLCollection".into(),
        Kind::Page(p) => crate::page::interface(p).into(),
        Kind::Computed(_) => "CSSStyleDeclaration".into(),
        Kind::Observer(_, resize) => if resize { "ResizeObserver" } else { "MutationObserver" }.into(),
        Kind::Intersection(_) => "IntersectionObserver".into(),
        Kind::Prototype(i) => i.to_string(),
        Kind::Value => match values::constructor_name(r) {
            Some(n) if objects_error_name(&n) => "Error".into(),
            Some(n) => n,
            None => "Object".into(),
        },
        Kind::Builtin(b) if matches!(b, "JSON" | "Math" | "Reflect" | "Atomics" | "CSS" | "Intl" | "WebAssembly") => b.to_string(),
        _ if is_callable(r) => "Function".into(),
        Kind::Function(_) | Kind::Builtin(_) | Kind::WorkerCtor(_) => "Function".into(),
        Kind::Intl(_) => "Object".into(),
        Kind::Layer(_) => "Object".into(),
        kind => kind_label(&kind),
    }
}

/// An Error constructor's name (an Error's tag is `Error` whatever its name).
fn objects_error_name(name: &str) -> bool {
    name == "Error" || ERROR_CTORS.contains(&name)
}

pub fn tracing_unanswered() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var_os("SCRIPTC_HOST_TRACE_UNANSWERED").is_some() || std::env::var_os("SCRIPTC_HOST_TRACE_UNDEFINED").is_some())
}

/// SCRIPTC_HOST_TRACE_UNANSWERED=1 (SCRIPTC_HOST_TRACE_UNDEFINED=1 too): what the program asked of the host that it
/// did not answer (an absent global, a host object's property read as undefined, a method it has not, a constructor it
/// does not make), and each error it threw (which the program may catch and hide), once per thread kind and item,
/// process-wide, on stderr.
pub fn unanswered(what: &str) {
    if !tracing_unanswered() {
        return;
    }
    static SEEN: std::sync::Mutex<Option<std::collections::HashSet<String>>> = std::sync::Mutex::new(None);
    let thread = if crate::render_thread::is_main_thread() { "main" } else { "render" };
    let key = format!("[{thread}] {what}");
    let mut seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    if seen.get_or_insert_with(Default::default).insert(key.clone()) {
        eprintln!("scriptc-host: unanswered {key}");
    }
}

/// A fresh object handed out as a result carries one count from its allocation; the result conversion adds the
/// receiver's own, so the allocation count is dropped once the result is out.
fn release_after_return(r: u64) {
    release_value_after_return(Value::Object(r));
}

/// A count the current operation hands over with its result (a fresh object's allocation, an element popped off an
/// array), dropped once the result is out.
pub fn release_value_after_return(v: Value) {
    PENDING_RELEASE.with(|p| p.borrow_mut().push((DEPTH.get(), v)));
}

thread_local! {
    /// Counts to drop, each tagged with the depth of the operation that made it.
    static PENDING_RELEASE: RefCell<Vec<(u32, Value)>> = const { RefCell::new(Vec::new()) };
    static DEPTH: Cell<u32> = const { Cell::new(0) };
}

/// One host operation (a vtable call, a loop turn). Operations nest when a callback the host runs calls back into
/// the host; each drops only the counts made at its depth or deeper, when it ends (after its result is converted).
pub struct Op(bool);

impl Op {
    pub fn enter() -> Op {
        DEPTH.set(DEPTH.get() + 1);
        Op(true)
    }
    /// An operation that makes a typed array the program hands over (new_bytes_owned): its own end does not copy it
    /// ([`values::copy_held_bytes`]), as the value is only now going to the program.
    pub fn enter_bytes() -> Op {
        DEPTH.set(DEPTH.get() + 1);
        Op(false)
    }
}

impl Drop for Op {
    fn drop(&mut self) {
        settle();
        // A typed array the host still holds past this operation is copied now, so it keeps the program's bytes as
        // they were when the program handed it over (values.rs, lazy bytes).
        if self.0 {
            values::copy_held_bytes();
        }
        DEPTH.set(DEPTH.get() - 1);
    }
}

/// Whether a host operation is running (a loop turn, a vtable call): counts handed over now are dropped when it ends.
pub fn in_operation() -> bool {
    DEPTH.get() > 0
}

/// Drops the counts the current operation (and any it ran) handed over.
pub fn settle() {
    let depth = DEPTH.get();
    let pending: Vec<Value> = PENDING_RELEASE.with(|p| {
        let mut p = p.borrow_mut();
        // The depths only grow along the list, so the search from its end passes just the counts it drops: a callback
        // given a message of 100,000 objects reads it while the outer operation's counts wait here.
        let keep = p.iter().rposition(|(d, _)| *d < depth).map_or(0, |i| i + 1);
        p.drain(keep..).map(|(_, v)| v).collect()
    });
    for v in pending {
        values::release_value(v);
    }
}

/// A page object whose own members the host answers, which inherits Object.prototype's `hasOwnProperty`.
fn inherits_object_members(kind: &Kind) -> bool {
    matches!(kind, Kind::Node(_) | Kind::Aux(_) | Kind::Window)
}

fn has_method(kind: &Kind, name: &str) -> bool {
    if name == "hasOwnProperty" && inherits_object_members(kind) {
        return true;
    }
    // Object.prototype.toString, which every page object inherits where its own interface has none.
    if name == "toString" && !matches!(kind, Kind::Value) {
        return true;
    }
    own_method(kind, name)
}

/// The methods a host object's own interface has.
fn own_method(kind: &Kind, name: &str) -> bool {
    match kind {
        Kind::Console => matches!(name, "log" | "info" | "warn" | "error" | "debug"),
        Kind::Performance => crate::user_timing::METHODS.contains(&name),
        Kind::Function(_) => matches!(name, "call" | "apply" | "bind"),
        Kind::Node(n) => dom::has_method(*n, name),
        Kind::Aux(a) => dom::aux_has_method(a, name),
        // A render thread's global scope is a worker's: none of the window's own functions.
        Kind::Window if crate::workers::in_worker() && crate::workers::SCOPE_METHODS.contains(&name) => true,
        Kind::Window if !crate::render_thread::is_main_thread() && crate::render_thread::hides(name) => false,
        Kind::Window => GLOBAL_FUNCTIONS.contains(&name) || dom::window_has_method(name) || crate::page::is_window_method(name),
        Kind::Page(p) => crate::page::has_method(*p, name),
        Kind::Observer(_, resize) => crate::observers::has_method(*resize, name),
        Kind::Intersection(_) => crate::intersections::has_method(name),
        Kind::Computed(_) => name == "getPropertyValue",
        Kind::SearchParams(_) | Kind::UrlParams(_) => matches!(name, "get" | "getAll" | "has" | "set" | "append" | "delete" | "sort" | "forEach" | "toString" | "keys" | "values" | "entries"),
        Kind::Prototype(interface) => crate::prototypes::inherited(interface, name) == Some(crate::prototypes::Member::Method),
        Kind::Builtin("JSON") => matches!(name, "stringify" | "parse"),
        Kind::Builtin("CSS") => matches!(name, "escape" | "supports"),
        Kind::Builtin("Object") => matches!(name, "keys" | "values" | "entries" | "assign" | "freeze" | "seal" | "preventExtensions" | "hasOwn" | "getPrototypeOf" | "getOwnPropertyDescriptor" | "defineProperty" | "prototype.toString"),
        Kind::Builtin("Reflect") => name == "deleteProperty",
        Kind::Builtin("Array") => matches!(name, "isArray" | "of" | "from"),
        Kind::Builtin("Promise") => matches!(name, "all" | "allSettled" | "race" | "any" | "resolve" | "reject"),
        Kind::Builtin("URL") => matches!(name, "canParse" | "createObjectURL" | "revokeObjectURL"),
        Kind::Intl(f) => crate::intl::has_method(f, name),
        Kind::Url(_) => matches!(name, "toString" | "toJSON"),
        Kind::Response(_) | Kind::Request(_) => matches!(name, "text" | "json" | "arrayBuffer" | "bytes" | "blob" | "clone"),
        Kind::Matrix(m) => crate::geometry::matrix_has_method(&m.borrow(), name),
        Kind::Point(_) => crate::geometry::point_has_method(name),
        Kind::Builtin("DOMMatrix" | "DOMMatrixReadOnly") => crate::geometry::MATRIX_STATICS.contains(&name),
        Kind::Builtin("DOMPoint" | "DOMPointReadOnly") => name == "fromPoint",
        Kind::Blob(_) => crate::streams::blob_has_method(name),
        Kind::ByteStream(s) => crate::streams::stream_has_method(s, name),
        Kind::Headers(_) => matches!(name, "get" | "has" | "getSetCookie" | "set" | "append" | "delete" | "forEach" | "keys" | "values" | "entries"),
        Kind::Image(_) => name == "close",
        Kind::Canvas(_) => matches!(name, "getContext" | "convertToBlob" | "transferToImageBitmap"),
        Kind::Port(_) => crate::channels::PORT_METHODS.contains(&name),
        Kind::Broadcast(_) => crate::channels::BROADCAST_METHODS.contains(&name),
        Kind::Idb(o) => crate::idb::has_method(o, name),
        Kind::Builtin("IDBKeyRange") => crate::idb::is_range_static(name),
        Kind::FsHandle(h) => crate::opfs::handle_has_method(h, name),
        Kind::FsWritable(_) => crate::opfs::writable_has_method(name),
        Kind::FsSync(_) => crate::opfs::sync_has_method(name),
        Kind::Worker(_) => crate::workers::WORKER_METHODS.contains(&name),
        Kind::AbortController(..) => name == "abort",
        Kind::AbortSignal(_) => crate::abort::SIGNAL_METHODS.contains(&name),
        Kind::Xhr(_) => crate::xhr::METHODS.contains(&name),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcPeer(_) => crate::rtc::PEER_METHODS.contains(&name),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcChannel(_) => crate::rtc::CHANNEL_METHODS.contains(&name),
        #[cfg(all(windows, feature = "audio"))]
        Kind::Audio(h) => crate::audio::has_method(*h, name),
        #[cfg(feature = "wasm")]
        Kind::Wasm(o) => crate::wasm::has_method(*o, name),
        #[cfg(feature = "gpu")]
        Kind::Gpu(o) => crate::web_gpu::has_method(o, name),
        #[cfg(feature = "wasm")]
        Kind::Builtin(b) if b.starts_with("WebAssembly") => crate::wasm::static_has_method(b, name),
        _ => false,
    }
}

pub fn set(obj: u64, name: &str, value: Value) -> Result<(), String> {
    if let Some((_, setter)) = kind_of(obj).and_then(|kind| crate::prototypes::accessor(&kind, name)) {
        return if matches!(setter, Value::Undefined) { Ok(()) } else { values::call_value(&setter, Some(obj), &[value]).map(|_| ()) };
    }
    platform_set(obj, name, value)
}

/// The member written as the platform takes it, past an accessor the program defined on the object.
pub(crate) fn platform_set(obj: u64, name: &str, value: Value) -> Result<(), String> {
    match kind_of(obj).ok_or_else(|| format!("a released host object (setting {name})"))? {
        Kind::Node(n) => dom::set(n, name, value),
        Kind::Aux(a) => dom::aux_set(&a, name, value),
        Kind::Value => values::set(obj, name, value),
        Kind::Layer(id) => crate::layer::get().object_set(id, name, &value),
        Kind::Url(_) => url_set(obj, name, &value),
        Kind::Matrix(m) => crate::geometry::matrix_set(&mut m.borrow_mut(), name, &value),
        Kind::Point(p) => crate::geometry::point_set(&mut p.borrow_mut(), name, &value),
        Kind::Canvas(c) => crate::render_thread::canvas_set(&c, name, &value),
        Kind::Port(id) => crate::channels::port_set(id, name, &value),
        Kind::Broadcast(id) => crate::channels::broadcast_set(id, name, &value),
        Kind::Idb(o) => crate::idb::set(&o, name, &value),
        Kind::Worker(id) => crate::workers::worker_set(id, name, &value),
        Kind::AbortSignal(s) => crate::abort::signal_set(&s, name, &value),
        Kind::Xhr(x) => crate::xhr::set(&x, name, &value),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcPeer(id) => crate::rtc::peer_set(id, name, &value),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcChannel(id) => crate::rtc::channel_set(id, name, &value),
        #[cfg(all(windows, feature = "audio"))]
        Kind::Audio(h) => crate::audio::set(h, name, &value),
        #[cfg(feature = "wasm")]
        Kind::Wasm(o) => crate::wasm::set(o, name, &value),
        #[cfg(feature = "gpu")]
        Kind::Gpu(o) => crate::web_gpu::set(&o, name, &value),
        // A worker's scope takes its handlers (`self.onmessage = ...`).
        Kind::Window if crate::workers::in_worker() && crate::workers::scope_set(name, &value) => Ok(()),
        // A page's window takes any property (the host's own globals stay what they are underneath).
        Kind::Window => {
            values::retain_value(&value);
            let old = WINDOW_PROPS.with(|p| {
                let mut p = p.borrow_mut();
                match p.iter_mut().find(|(k, _)| k == name) {
                    Some((_, old)) => Some(std::mem::replace(old, value)),
                    None => {
                        p.push((name.into(), value));
                        None
                    }
                }
            });
            if let Some(old) = old {
                values::release_value(old);
            }
            Ok(())
        }
        _ => Err(format!("cannot set '{name}' on this host object")),
    }
}

/// `delete obj[name]`: whether the property is gone afterwards. What an interface gives its objects is not their own.
pub fn remove(obj: u64, name: &str) -> bool {
    // An accessor the program defined goes first, and the platform's member answers again (React's value tracker
    // stops so: `delete node.value`).
    if let Some(kind) = kind_of(obj)
        && crate::prototypes::remove_accessor(&kind, name)
    {
        if let Kind::Node(n) = kind {
            dom::remove_expando(n, name);
        }
        return true;
    }
    match kind_of(obj) {
        Some(Kind::Value) => return values::remove(obj, name),
        Some(Kind::Node(n)) => dom::remove_expando(n, name),
        Some(Kind::Aux(dom::Aux::Dataset(n))) => dom::remove_data(n, name),
        Some(Kind::Window) => {
            let old = WINDOW_PROPS.with(|p| {
                let mut p = p.borrow_mut();
                p.iter().position(|(k, _)| k == name).map(|i| p.remove(i).1)
            });
            if let Some(old) = old {
                values::release_value(old);
            }
        }
        _ => {}
    }
    true
}

pub fn call(f: u64, this: Option<u64>, args: &[Value]) -> Result<Value, String> {
    match kind_of(f).ok_or("a released host object")? {
        Kind::Function(Func::Global(name)) => call_global(name, args),
        // On `this` when given, except a plain object carrying this very function as its member (a structural copy
        // of the receiver the program made: `const scope: { postMessage(...) } = self`), which means the receiver.
        Kind::Function(Func::Method { receiver, name }) => {
            let target = match this {
                Some(t) if is_value(t) && matches!(values::get(t, &name), Ok(Some(Value::Object(g))) if g == f) => receiver,
                Some(t) => t,
                None => receiver,
            };
            call_method(target, &name, args)
        }
        Kind::Function(Func::Getter(name)) => {
            let this = this.filter(|t| prototype_interface(*t).is_none()).ok_or("Illegal invocation")?;
            platform_get(this, kind_of(this).ok_or("a released host object")?, &name)
        }
        Kind::Function(Func::Setter(name)) => {
            let this = this.filter(|t| prototype_interface(*t).is_none()).ok_or("Illegal invocation")?;
            platform_set(this, &name, args.first().cloned().unwrap_or(Value::Undefined)).map(|()| Value::Undefined)
        }
        Kind::Function(Func::Bound { target, this, args: leading }) => {
            let all: Vec<Value> = leading.iter().chain(args).cloned().collect();
            call(target, this, &all)
        }
        Kind::Layer(id) => crate::layer::get().object_call(id, this, args),
        Kind::Builtin("Intl.Collator" | "Intl.NumberFormat") => construct(f, args),
        #[cfg(feature = "wasm")]
        Kind::Wasm(crate::wasm::Obj::Func(id)) => crate::wasm::call(id, args),
        _ => Err("not a function".into()),
    }
}

fn call_global(name: &str, args: &[Value]) -> Result<Value, String> {
    let delay = |i: usize| match args.get(i) { Some(Value::Number(n)) if n.is_finite() && *n > 0.0 => *n, _ => 0.0 };
    let callback = || match args.first() { Some(Value::Closure(c)) => Ok(*c), _ => Err(format!("{name}: the callback is not a function")) };
    let id = || match args.first() { Some(Value::Number(n)) => *n as u64, _ => 0 };
    Ok(match name {
        _ if crate::layer::get().global_function(name) => return crate::layer::get().call_global(name, args),
        // window.open: the host shows one page, so no window opens (a browser's blocked popup); a layer may answer it.
        "open" => Value::Null,
        // An idle callback (the window's, not a worker's): a task once the loop is idle, handed an IdleDeadline whose
        // timeRemaining is the time left before the window's next frame (at most the spec's 50 ms).
        "requestIdleCallback" => {
            let deadline = values::new_object();
            if let Value::Object(d) = deadline {
                values::set(d, "didTimeout", Value::Bool(false))?;
                values::set(d, "timeRemaining", Value::Object(global_function(IDLE_TIME_REMAINING)))?;
            }
            Value::Number(timers::add(callback()?, 0.0, false, vec![deadline]) as f64)
        }
        "cancelIdleCallback" => { timers::cancel(id()); Value::Undefined }
        IDLE_TIME_REMAINING => Value::Number(crate::window::frame_wait_ms().unwrap_or(IDLE_PERIOD_MS).clamp(0.0, IDLE_PERIOD_MS)),
        "fetch" => crate::modules::fetch_global(args),
        "scriptcNodeFetch" => crate::modules::node_fetch(args),
        // window.scrollTo(x, y) / scroll / scrollBy, or with `{ left, top }`: the viewport's scroll, clamped to the page
        // (the About and Legal pages open at their top; it used to throw "scrollTo is not a function").
        "scrollTo" | "scroll" | "scrollBy" => {
            let by = name == "scrollBy";
            let num = |v: Option<Value>| match v { Some(Value::Number(n)) if n.is_finite() => Some(n), _ => None };
            let (x, y) = match args.first() {
                Some(Value::Object(r)) => (num(crate::values::get(*r, "left")?), num(crate::values::get(*r, "top")?)),
                first => (num(first.cloned()), num(args.get(1).cloned())),
            };
            let at = crate::dom::viewport_scroll();
            let (dx, dy) = if by { (x.unwrap_or(0.0), y.unwrap_or(0.0)) } else { (x.map_or(0.0, |x| x - at.0), y.map_or(0.0, |y| y - at.1)) };
            crate::dom::scroll_viewport(dx, dy);
            Value::Undefined
        }
        "matchMedia" => return crate::page::window_call(name, args).unwrap_or_else(|| Err(format!("{name} is not a function"))),
        "getComputedStyle" => match args.first().and_then(|a| if let Value::Object(r) = a { node_of(*r) } else { None }) {
            Some(n) => Value::Object(fresh(Kind::Computed(n))),
            None => return Err("Failed to execute 'getComputedStyle' on 'Window': parameter 1 is not of type 'Element'.".into()),
        },
        "parseInt" => {
            let radix = match args.get(1) { Some(Value::Number(n)) => Some(*n), _ => None };
            Value::Number(crate::web::parse_int(&args.first().map(to_display).unwrap_or_else(|| "undefined".into()), radix))
        }
        "parseFloat" => Value::Number(crate::web::parse_float(&args.first().map(to_display).unwrap_or_else(|| "undefined".into()))),
        // The conversion functions as untyped code passes them (`values.filter(Boolean)`, `values.map(String)`); compiled
        // calls and members (`Number.isInteger`) never come here.
        "Boolean" => Value::Bool(args.first().is_some_and(values::truthy)),
        "String" => Value::Str(args.first().map(to_display).unwrap_or_default()),
        "Number" => Value::Number(args.first().map_or(0.0, to_numeric)),
        "isNaN" => Value::Bool(args.first().is_none_or(|v| to_numeric(v).is_nan())),
        "isFinite" => Value::Bool(args.first().is_some_and(|v| to_numeric(v).is_finite())),
        "createImageBitmap" => crate::images::create_bitmap(args),
        "structuredClone" => crate::channels::structured_clone(args.first().unwrap_or(&Value::Undefined))?,
        "atob" | "btoa" => {
            let units: Vec<u16> = args.first().map(to_display).unwrap_or_else(|| "undefined".into()).encode_utf16().collect();
            let out = if name == "btoa" { crate::web::btoa(&units) } else { crate::web::atob(&units) };
            match out {
                Some(u) => Value::Str(String::from_utf16_lossy(&u)),
                None => return Err(crate::abi::throw(values::new_error("InvalidCharacterError", if name == "btoa" {
                    "btoa: the string contains characters outside of the Latin1 range"
                } else {
                    "atob: the string to be decoded is not correctly encoded"
                }))),
            }
        }
        "setTimeout" => Value::Number(timers::add(callback()?, delay(1), false, args.get(2..).unwrap_or(&[]).to_vec()) as f64),
        "setInterval" => Value::Number(timers::add(callback()?, delay(1), true, args.get(2..).unwrap_or(&[]).to_vec()) as f64),
        "requestAnimationFrame" => Value::Number(timers::add_frame(callback()?) as f64),
        // The program's microtask queue, with its promise reactions, in the order they were queued (a timer of 0 ms ran
        // after every reaction).
        "queueMicrotask" => { crate::abi::queue_microtask(callback()?); Value::Undefined }
        "clearTimeout" | "clearInterval" | "cancelAnimationFrame" => { timers::clear(id()); Value::Undefined }
        _ => return Err(format!("{name} is not a function")),
    })
}

/// SCRIPTC_HOST_CONSOLE_FILE: console output also appended to that file, whole (Android's log splits and drops long
/// lines, such as an error's stack).
fn console_file(level: &str, line: &str) {
    let Some(path) = std::env::var_os("SCRIPTC_HOST_CONSOLE_FILE") else { return };
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "[{:.3} {level}] {line}", timers::now_ms() / 1000.0);
    }
}

/// A method call on a host object (the vtable's call_method). One the host has no method for throws "is not a
/// function", as the page's would, and is named once under SCRIPTC_HOST_TRACE_UNANSWERED.
pub fn call_method(obj: u64, name: &str, args: &[Value]) -> Result<Value, String> {
    let r = call_method_inner(obj, name, args);
    if let Err(e) = &r
        && e.ends_with("is not a function")
        && let Some(kind) = kind_of(obj)
        && !matches!(kind, Kind::Value)
    {
        unanswered(&format!("method {}.{name}()", kind_label(&kind)));
    }
    r
}

fn call_method_inner(obj: u64, name: &str, args: &[Value]) -> Result<Value, String> {
    let kind = kind_of(obj).ok_or_else(|| format!("a released host object (calling {name})"))?;
    // Object.prototype's own test, which a page object inherits (`node.hasOwnProperty("value")`, React's value tracker).
    if name == "hasOwnProperty" && inherits_object_members(&kind) {
        return Ok(Value::Bool(has_own(obj, &args.first().map(to_display).unwrap_or_default())));
    }
    // Object.prototype.toString where the object's interface has no toString of its own (`String(window)` is
    // "[object Window]"); a function's is its source text.
    if name == "toString" && !matches!(kind, Kind::Value) && !own_method(&kind, name) {
        return Ok(Value::Str(if is_callable(obj) { to_display(&Value::Object(obj)) } else { format!("[object {}]", object_tag(obj)) }));
    }
    match kind {
        Kind::Console => {
            let line = args.iter().map(|a| values::inspect(a, 0).unwrap_or_else(|| to_display(a))).collect::<Vec<_>>().join(" ");
            if matches!(name, "warn" | "error") { eprintln!("{line}") } else { println!("{line}") }
            console_file(name, &line);
            Ok(Value::Undefined)
        }
        Kind::Performance => crate::user_timing::call(name, args),
        // The two Intl constructors that work without `new`.
        Kind::Builtin("Intl") if matches!(name, "Collator" | "NumberFormat") => match get(obj, name)? {
            Value::Object(ctor) => construct(ctor, args),
            _ => Err(format!("{name} is not a function")),
        },
        Kind::Node(n) => dom::call(n, name, args),
        Kind::Aux(a) => dom::aux_call(obj, &a, name, args),
        // A function the program put on `window`.
        Kind::Window if window_prop(name).is_some_and(|f| !matches!(f, Value::Undefined)) => {
            let f = window_prop(name).unwrap_or(Value::Undefined);
            values::retain_value(&f);
            let r = if values::callable(&f) { values::call_value(&f, Some(obj), args) } else { Err(format!("{name} is not a function")) };
            values::release_value(f);
            r
        }
        Kind::Window if crate::workers::in_worker() && crate::workers::SCOPE_METHODS.contains(&name) => crate::workers::scope_call(name, args),
        Kind::Window if dom::window_has_method(name) => dom::window_call(name, args),
        Kind::Window if crate::page::is_window_method(name) => crate::page::window_call(name, args).unwrap_or_else(|| Err(format!("{name} is not a function"))),
        Kind::Page(p) => crate::page::call(p, name, args),
        // The render thread draws through a layer's scene (its GPU stream), never a canvas context.
        Kind::Canvas(c) if name == "getContext" => Ok(if c.handed_id().is_none() && matches!(args.first(), Some(Value::Str(s)) if s == "2d") { dom::canvas2d::offscreen(&c, obj) } else { Value::Null }),
        Kind::Canvas(c) => crate::images::offscreen_call(&c, name, args),
        Kind::Port(id) => crate::channels::port_call(id, name, args),
        Kind::Broadcast(id) => crate::channels::broadcast_call(id, name, args),
        Kind::Idb(o) if crate::idb::has_method(&o, name) => crate::idb::call(&o, name, args),
        Kind::Builtin("IDBKeyRange") if crate::idb::is_range_static(name) => crate::idb::range_call(name, args),
        Kind::FsHandle(h) => crate::opfs::handle_call(&h, name, args),
        Kind::FsWritable(w) => crate::opfs::writable_call(&w, name, args),
        Kind::FsSync(s) => crate::opfs::sync_call(&s, name, args),
        Kind::Worker(id) => crate::workers::worker_call(id, name, args),
        Kind::AbortController(s, _) => crate::abort::controller_call(&s, name, args),
        Kind::AbortSignal(s) => crate::abort::signal_call(&s, name, args),
        Kind::Xhr(x) => crate::xhr::call(&x, name, args),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcPeer(id) => crate::rtc::peer_call(id, name, args),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::RtcChannel(id) => crate::rtc::channel_call(id, name, args),
        #[cfg(all(windows, feature = "audio"))]
        Kind::Audio(h) => crate::audio::call(obj, h, name, args),
        #[cfg(feature = "wasm")]
        Kind::Wasm(o) => crate::wasm::call_method(obj, o, name, args),
        #[cfg(feature = "gpu")]
        Kind::Gpu(o) => crate::web_gpu::call(&o, name, args),
        #[cfg(feature = "wasm")]
        Kind::Builtin(b) if b.starts_with("WebAssembly") => crate::wasm::static_call(b, name, args),
        Kind::Observer(id, _) => crate::observers::call(id, name, args),
        Kind::Intersection(id) => crate::intersections::call(id, name, args),
        Kind::SearchParams(p) => search_params_call(&p, name, args),
        Kind::UrlParams(url) => url_params_call(url, name, args),
        Kind::Computed(n) if name == "getPropertyValue" => Ok(Value::Str(dom::resolved_style(n, &args.first().map(to_display).unwrap_or_default()))),
        Kind::Window => call_global(GLOBAL_FUNCTIONS.iter().find(|g| **g == name).ok_or(format!("{name} is not a function"))?, args),
        Kind::Function(_) => match name {
            "call" => call(obj, match args.first() { Some(Value::Object(r)) => Some(*r), _ => None }, args.get(1..).unwrap_or(&[])),
            "apply" => {
                let this = match args.first() { Some(Value::Object(r)) => Some(*r), _ => None };
                let list = match args.get(1) {
                    Some(Value::Object(a)) if values::is_array(*a) => values::own_keys(*a).iter().filter(|k| k.parse::<usize>().is_ok()).map(|k| get(*a, k)).collect::<Result<Vec<_>, _>>()?,
                    Some(Value::Undefined | Value::Null) | None => Vec::new(),
                    _ => return Err("CreateListFromArrayLike called on non-object".into()),
                };
                call(obj, this, &list)
            }
            "bind" => {
                let this = match args.first() { Some(Value::Object(r)) => Some(*r), _ => None };
                let leading = args.get(1..).unwrap_or(&[]).to_vec();
                retain(obj);
                if let Some(t) = this {
                    retain(t);
                }
                leading.iter().for_each(values::retain_value);
                let f = TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::Function(Func::Bound { target: obj, this, args: std::rc::Rc::new(leading) })));
                release_after_return(f);
                Ok(Value::Object(f))
            }
            _ => Err(format!("{name} is not a function")),
        },
        Kind::Value => values::call_method(obj, name, args),
        // The layer's method, else its member called with the object as its receiver.
        Kind::Layer(id) => match crate::layer::get().object_call_method(id, name, args) {
            Some(r) => r,
            None => match crate::layer::get().object_get(id, name)? {
                Value::Undefined => Err(format!("{name} is not a function")),
                f => values::call_value(&f, Some(obj), args),
            },
        },
        Kind::Builtin("CSS") => {
            let text = |i: usize| args.get(i).map(to_display).unwrap_or_default();
            Ok(match (name, args.len()) {
                ("escape", _) => Value::Str(dom::css_escape(&text(0))),
                (_, 0 | 1) => Value::Bool(dom::with_document_quiet(|d| d.css_supports_condition(&text(0)))),
                _ => Value::Bool(dom::with_document_quiet(|d| d.css_declaration_is_valid(&text(0), &text(1)))),
            })
        }
        Kind::Builtin("JSON") => match name {
            "stringify" => values::json_stringify(args),
            "parse" => values::json_parse(args).map_err(|(message, error)| crate::abi::throw(values::new_error(error, &message))),
            _ => Err(format!("JSON.{name} is not a function")),
        },
        // Object URLs (streams.rs): a Blob's bytes under a `blob:` URL a fetch, an `Audio` element's source and a
        // document load read until it is revoked.
        Kind::Builtin("URL") if name == "createObjectURL" => match args.first() {
            Some(Value::Object(r)) if blob_of(*r).is_some() => {
                let blob = blob_of(*r).expect("a Blob");
                crate::streams::create_object_url(&blob).map(Value::Str).map_err(|e| crate::abi::throw(values::new_error("TypeError", &e)))
            }
            _ => Err(crate::abi::throw(values::new_error("TypeError", "Failed to execute 'createObjectURL' on 'URL': Overload resolution failed."))),
        },
        Kind::Builtin("URL") if name == "revokeObjectURL" => {
            crate::streams::revoke_object_url(&args.first().map(to_display).unwrap_or_default());
            Ok(Value::Undefined)
        }
        Kind::Builtin("URL") if name == "canParse" => {
            Ok(Value::Bool(parse_url(&args.first().cloned().unwrap_or(Value::Undefined), args.get(1)).is_ok()))
        }
        Kind::Builtin(ctor @ ("DOMMatrix" | "DOMMatrixReadOnly")) => crate::geometry::matrix_static(ctor == "DOMMatrixReadOnly", name, args),
        Kind::Builtin(ctor @ ("DOMPoint" | "DOMPointReadOnly")) => crate::geometry::point_static(ctor == "DOMPointReadOnly", name, args),
        Kind::Builtin(object) => values::builtin_call(object, name, args),
        Kind::Intl(f) => crate::intl::call(&f, name, args),
        Kind::Url(u) if matches!(name, "toString" | "toJSON") => Ok(Value::Str(u.to_string())),
        Kind::Matrix(m) => crate::geometry::matrix_call(&m, obj, name, args),
        Kind::Point(p) => crate::geometry::point_call(&p.borrow(), name, args),
        Kind::Response(r) => crate::modules::response_call(&r, name),
        Kind::Request(r) => crate::modules::request_call(&r, name),
        Kind::Blob(b) => crate::streams::blob_call(&b, name, args),
        Kind::ByteStream(s) => crate::streams::stream_call(&s, name, args),
        Kind::Image(b) if name == "close" => {
            b.borrow_mut().take();
            Ok(Value::Undefined)
        }
        Kind::Headers(h) => headers_call(&h, name, args),
        _ => Err(format!("{name} is not a function")),
    }
}

/// `new URLSearchParams(init)`'s pairs: a query string (a leading "?" dropped), a record's own properties, a sequence
/// of [name, value] pairs, or another URLSearchParams.
fn search_params_init(init: &Value) -> Result<Vec<(String, String)>, String> {
    Ok(match init {
        Value::Undefined | Value::Null => Vec::new(),
        Value::Object(r) => match kind_of(*r) {
            Some(Kind::SearchParams(p)) => p.borrow().clone(),
            Some(Kind::UrlParams(url)) => url_pairs(url),
            _ if values::is_array(*r) => {
                let mut pairs = Vec::new();
                for key in values::own_keys(*r).iter().filter(|k| k.parse::<usize>().is_ok()) {
                    let Value::Object(pair) = get(*r, key)? else { return Err("Failed to construct 'URLSearchParams': The provided value cannot be converted to a sequence.".into()) };
                    let (name, value) = (get(pair, "0")?, get(pair, "1")?);
                    pairs.push((to_display(&name), to_display(&value)));
                }
                pairs
            }
            _ => own_keys(*r).into_iter().map(|k| { let v = get(*r, &k).unwrap_or(Value::Undefined); (k, to_display(&v)) }).collect(),
        },
        other => {
            let text = to_display(other);
            url::form_urlencoded::parse(text.strip_prefix('?').unwrap_or(&text).as_bytes()).map(|(k, v)| (k.into_owned(), v.into_owned())).collect()
        }
    })
}

fn search_params_call(p: &std::rc::Rc<RefCell<Vec<(String, String)>>>, name: &str, args: &[Value]) -> Result<Value, String> {
    let arg = |i: usize| args.get(i).map(to_display).unwrap_or_else(|| "undefined".into());
    let pair = |(k, v): &(String, String)| values::new_array(&[Value::Str(k.clone()), Value::Str(v.clone())]);
    Ok(match name {
        "get" => p.borrow().iter().find(|(k, _)| *k == arg(0)).map_or(Value::Null, |(_, v)| Value::Str(v.clone())),
        "getAll" => values::new_array(&p.borrow().iter().filter(|(k, _)| *k == arg(0)).map(|(_, v)| Value::Str(v.clone())).collect::<Vec<_>>()),
        "has" => Value::Bool(p.borrow().iter().any(|(k, _)| *k == arg(0))),
        "append" => { p.borrow_mut().push((arg(0), arg(1))); Value::Undefined }
        "set" => {
            // The first pair of that name takes the value; the rest go.
            let (key, value) = (arg(0), arg(1));
            let mut pairs = p.borrow_mut();
            let mut seen = false;
            pairs.retain_mut(|(k, v)| {
                if *k != key { return true; }
                if seen { return false; }
                seen = true;
                *v = value.clone();
                true
            });
            if !seen { pairs.push((key, value)); }
            Value::Undefined
        }
        "delete" => { let key = arg(0); p.borrow_mut().retain(|(k, _)| *k != key); Value::Undefined }
        "sort" => { p.borrow_mut().sort_by(|a, b| a.0.encode_utf16().cmp(b.0.encode_utf16())); Value::Undefined }
        "toString" => Value::Str(url::form_urlencoded::Serializer::new(String::new()).extend_pairs(p.borrow().iter()).finish()),
        "forEach" => {
            let Some(callback) = args.first() else { return Err("URLSearchParams.forEach: the callback is not a function".into()) };
            let pairs = p.borrow().clone();
            for (k, v) in pairs {
                values::call_value(callback, None, &[Value::Str(v), Value::Str(k)])?;
            }
            Value::Undefined
        }
        "keys" => values::new_snapshot_iterator(p.borrow().iter().map(|(k, _)| Value::Str(k.clone())).collect()),
        "values" => values::new_snapshot_iterator(p.borrow().iter().map(|(_, v)| Value::Str(v.clone())).collect()),
        // Fresh pairs drop their own counts when the operation ends: the iterator's hold keeps them.
        "entries" => values::new_snapshot_iterator(p.borrow().iter().map(pair).collect()),
        _ => return Err(format!("URLSearchParams.{name} is not a function")),
    })
}

/// `new URL(input, base)`'s parse: the base (a string or URL) first, then the input against it.
fn parse_url(input: &Value, base: Option<&Value>) -> Result<url::Url, String> {
    let text = |v: &Value| match v {
        Value::Object(r) => match kind_of(*r) {
            Some(Kind::Url(u)) => u.to_string(),
            _ => to_display(v),
        },
        _ => to_display(v),
    };
    let input = text(input);
    let parsed = match base {
        Some(b) if !matches!(b, Value::Undefined) => url::Url::parse(&text(b)).and_then(|b| b.join(&input)),
        _ => url::Url::parse(&input),
    };
    parsed.map_err(|_| crate::abi::throw(values::new_error("TypeError", &format!("Failed to construct 'URL': Invalid URL '{input}'"))))
}

/// A URL's component, as the URL interface spells it.
fn url_get(u: &url::Url, name: &str) -> Result<Option<Value>, String> {
    let s = |v: &str| Some(Value::Str(v.to_string()));
    let with_prefix = |prefix: &str, v: Option<&str>| s(&v.filter(|v| !v.is_empty()).map_or(String::new(), |v| format!("{prefix}{v}")));
    Ok(match name {
        "href" => s(u.as_str()),
        "origin" => s(&crate::page::origin_of(u)),
        "protocol" => s(&format!("{}:", u.scheme())),
        "username" => s(u.username()),
        "password" => s(u.password().unwrap_or("")),
        "host" => s(&match (u.host_str(), u.port()) {
            (Some(h), Some(p)) => format!("{h}:{p}"),
            (Some(h), None) => h.to_string(),
            _ => String::new(),
        }),
        "hostname" => s(u.host_str().unwrap_or("")),
        "port" => s(&u.port().map_or(String::new(), |p| p.to_string())),
        "pathname" => s(u.path()),
        "search" => with_prefix("?", u.query()),
        "hash" => with_prefix("#", u.fragment()),
        _ => None,
    })
}

/// A URL object's query as name/value pairs (none for a released one).
fn url_pairs(url: u64) -> Vec<(String, String)> {
    match kind_of(url) {
        Some(Kind::Url(u)) => u.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect(),
        _ => Vec::new(),
    }
}

/// A URLSearchParams call on a URL's `searchParams`: over the query's pairs, which are written back as the URL's
/// query when the call changed them (an emptied list drops the "?", as a browser's URL does).
fn url_params_call(url: u64, name: &str, args: &[Value]) -> Result<Value, String> {
    let before = url_pairs(url);
    let pairs = std::rc::Rc::new(RefCell::new(before.clone()));
    let out = search_params_call(&pairs, name, args)?;
    let after = pairs.borrow().clone();
    if after != before {
        TABLE.with(|t| {
            if let Some(Some(Entry { kind: Kind::Url(u), .. })) = t.borrow_mut().entries.get_mut((url as usize).wrapping_sub(1)) {
                if after.is_empty() {
                    u.set_query(None);
                } else {
                    u.query_pairs_mut().clear().extend_pairs(after.iter());
                }
            }
        });
    }
    Ok(out)
}

/// A URL component written (the parts a page sets: href, pathname, search, hash).
fn url_set(obj: u64, name: &str, value: &Value) -> Result<(), String> {
    let text = to_display(value);
    TABLE.with(|t| {
        let mut t = t.borrow_mut();
        let Some(Some(Entry { kind: Kind::Url(u), .. })) = t.entries.get_mut(obj as usize - 1) else { return Err("a released host object".to_string()) };
        match name {
            "href" => *u = url::Url::parse(&text).map_err(|_| format!("Failed to set the 'href' property on 'URL': Invalid URL '{text}'"))?,
            "pathname" => u.set_path(&text),
            "search" => u.set_query(Some(text.trim_start_matches('?')).filter(|q| !q.is_empty())),
            "hash" => u.set_fragment(Some(text.trim_start_matches('#')).filter(|f| !f.is_empty())),
            _ => return Err(format!("URL.{name} cannot be set natively yet")),
        }
        Ok(())
    })
}

pub fn construct(ctor: u64, args: &[Value]) -> Result<Value, String> {
    match kind_of(ctor).ok_or("a released host object")? {
        Kind::Builtin("URL") => {
            let u = parse_url(&args.first().cloned().unwrap_or(Value::Undefined), args.get(1))?;
            Ok(Value::Object(fresh(Kind::Url(u))))
        }
        Kind::Builtin(name) if values::typed_array_elem(name).is_some() => values::typed_array_construct(name, args),
        Kind::Builtin(name @ ("DOMMatrix" | "DOMMatrixReadOnly")) => crate::geometry::construct_matrix(name == "DOMMatrixReadOnly", args),
        Kind::Builtin(name @ ("DOMPoint" | "DOMPointReadOnly")) => crate::geometry::construct_point(name == "DOMPointReadOnly", args),
        Kind::Builtin(name) if dom::CONSTRUCTIBLE_EVENTS.contains(&name) => dom::construct_event(name, args),
        Kind::Builtin("Blob") => crate::streams::construct_blob(args),
        Kind::Builtin("File") => crate::streams::construct_file(args),
        Kind::Builtin("CompressionStream") => crate::streams::construct_codec(args, true),
        Kind::Builtin("DecompressionStream") => crate::streams::construct_codec(args, false),
        Kind::Builtin("OffscreenCanvas") => Ok(crate::render_thread::construct_canvas(args)),
        Kind::Builtin("ImageData") => dom::canvas2d::construct_image_data(args),
        Kind::Builtin("MessageChannel") => {
            let (a, b) = crate::channels::new_channel();
            // The channel holds its ports' objects (one count each, released with it).
            let (pa, pb) = TABLE.with(|t| {
                let mut t = t.borrow_mut();
                (alloc(&mut t, Kind::Port(a)), alloc(&mut t, Kind::Port(b)))
            });
            Ok(Value::Object(fresh(Kind::Channel(pa, pb))))
        }
        // new DOMException(message, name): an Error of that name ("Error" by default).
        Kind::Builtin("DOMException") => {
            let message = args.first().filter(|v| !matches!(v, Value::Undefined)).map(to_display).unwrap_or_default();
            let name = args.get(1).filter(|v| !matches!(v, Value::Undefined)).map(to_display).unwrap_or_else(|| "Error".into());
            Ok(values::new_error(&name, &message))
        }
        // new TypeError(message) and its kin: an Error of that name.
        Kind::Builtin(name) if ERROR_CTORS.contains(&name) => {
            let message = args.first().filter(|v| !matches!(v, Value::Undefined)).map(to_display).unwrap_or_default();
            Ok(values::new_error(name, &message))
        }
        Kind::Builtin("Worker") => crate::workers::construct(None, args),
        #[cfg(feature = "wasm")]
        Kind::Builtin(name) if name.starts_with("WebAssembly.") => crate::wasm::construct(name, args),
        Kind::Builtin(name) if name.starts_with("Intl.") => Ok(Value::Object(fresh(Kind::Intl(std::rc::Rc::new(crate::intl::construct(name, args)?))))),
        Kind::WorkerCtor(n) => crate::workers::construct(Some(&n), args),
        Kind::Builtin("BroadcastChannel") => {
            let name = args.first().ok_or("Failed to construct 'BroadcastChannel': 1 argument required, but only 0 present.")?;
            Ok(Value::Object(fresh(Kind::Broadcast(crate::channels::new_broadcast(to_display(name))))))
        }
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Kind::Builtin("RTCPeerConnection") => {
            let id = crate::rtc::construct(args)?;
            let r = fresh(Kind::RtcPeer(id));
            crate::rtc::set_peer_object(id, r);
            Ok(Value::Object(r))
        }
        #[cfg(all(windows, feature = "audio"))]
        Kind::Builtin("AudioContext") => crate::audio::construct(args),
        #[cfg(all(windows, feature = "audio"))]
        Kind::Builtin("Audio") => crate::audio::construct_media(args),
        // `new Audio(src)` with no audio output: an <audio> element with that source and preload "auto", as the
        // constructor makes one (todometer plays its notification sound so; it threw "Audio is not a constructor").
        #[cfg(not(all(windows, feature = "audio")))]
        Kind::Builtin("Audio") => {
            let Value::Object(doc) = global("document")? else { return Err("Failed to construct 'Audio': there is no document".into()) };
            let element = call_method(doc, "createElement", &[Value::Str("audio".into())])?;
            let Value::Object(el) = element else { return Err("Failed to construct 'Audio'".into()) };
            call_method(el, "setAttribute", &[Value::Str("preload".into()), Value::Str("auto".into())])?;
            if let Some(src) = args.first().filter(|v| !matches!(v, Value::Undefined)) {
                call_method(el, "setAttribute", &[Value::Str("src".into()), Value::Str(to_display(src))])?;
            }
            Ok(element)
        }
        Kind::Builtin("DOMParser") => Ok(page_object(crate::page::PageObj::DomParser)),
        Kind::Builtin("AbortController") => {
            let state = crate::abort::new_signal();
            // The controller holds its signal's object (one count, released with it): `c.signal === c.signal`.
            let signal = TABLE.with(|t| alloc(&mut t.borrow_mut(), Kind::AbortSignal(state.clone())));
            state.set_object(signal);
            Ok(Value::Object(fresh(Kind::AbortController(state, signal))))
        }
        Kind::Builtin("XMLHttpRequest") => {
            let state = std::rc::Rc::new(crate::xhr::Xhr::default());
            let r = fresh(Kind::Xhr(state.clone()));
            state.set_object(r);
            Ok(Value::Object(r))
        }
        Kind::Builtin("Response") => crate::modules::construct_response(args),
        Kind::Builtin("Request") => crate::modules::construct_request(args),
        Kind::Builtin("Headers") => Ok(new_headers(header_pairs(args.first().unwrap_or(&Value::Undefined))?)),
        Kind::Builtin("URLSearchParams") => {
            let pairs = search_params_init(args.first().unwrap_or(&Value::Undefined))?;
            Ok(Value::Object(fresh(Kind::SearchParams(std::rc::Rc::new(RefCell::new(pairs))))))
        }
        Kind::Builtin("IntersectionObserver") => {
            let id = crate::intersections::construct(args)?;
            let r = fresh(Kind::Intersection(id));
            crate::intersections::set_handle(id, r);
            Ok(Value::Object(r))
        }
        Kind::Builtin(name @ ("ResizeObserver" | "MutationObserver")) => {
            let resize = name == "ResizeObserver";
            let id = crate::observers::construct(resize, args)?;
            let r = fresh(Kind::Observer(id, resize));
            crate::observers::set_handle(id, r);
            Ok(Value::Object(r))
        }
        Kind::Layer(id) => crate::layer::get().object_construct(id, args),
        other => {
            unanswered(&format!("new {}()", kind_label(&other)));
            Err("not a constructor".into())
        }
    }
}

/// `obj instanceof ctor`: a DOM interface answers from the value's kind (a node's namespace and tag, an event's type),
/// URL from the URL objects; anything else is not an instance.
pub fn instance_of(obj: u64, ctor: u64) -> bool {
    let Some(Kind::Builtin(iface)) = kind_of(ctor) else { return false };
    #[cfg(feature = "gpu")]
    if iface.starts_with("GPU") {
        return matches!(kind_of(obj), Some(Kind::Gpu(o)) if o.interface() == iface || (iface == "GPUError" && o.is_error()));
    }
    #[cfg(feature = "wasm")]
    if iface.starts_with("WebAssembly.") {
        return match kind_of(obj) {
            Some(Kind::Wasm(o)) => crate::wasm::instance_of(o, iface),
            // CompileError, LinkError, RuntimeError: native errors of that name.
            Some(Kind::Value) => {
                values::type_probe(obj, "isNativeError")
                    && matches!((crate::wasm::error_name(iface), values::get(obj, "name")), (Some(want), Ok(Some(Value::Str(n)))) if n == want)
            }
            _ => false,
        };
    }
    match kind_of(obj) {
        Some(Kind::Value) if matches!(iface, "Object" | "Array" | "Promise") => iface == "Object" || values::constructor_name(obj).as_deref() == Some(iface),
        Some(_) if iface == "Object" => true,
        Some(Kind::SearchParams(_) | Kind::UrlParams(_)) => iface == "URLSearchParams",
        Some(Kind::Node(n)) => dom::node_interfaces(n).contains(&iface),
        Some(Kind::Aux(a)) => dom::aux_interfaces(&a).contains(&iface),
        Some(Kind::Window) => iface == "Window",
        Some(Kind::Url(_)) => iface == "URL",
        Some(Kind::Matrix(m)) => iface == "DOMMatrixReadOnly" || (iface == "DOMMatrix" && !m.borrow().read_only),
        Some(Kind::Point(p)) => iface == "DOMPointReadOnly" || (iface == "DOMPoint" && !p.borrow().read_only),
        Some(Kind::Blob(b)) => iface == "Blob" || (iface == "File" && b.file.is_some()),
        Some(Kind::FsHandle(h)) => iface == "FileSystemHandle" || iface == if crate::opfs::is_directory(&h) { "FileSystemDirectoryHandle" } else { "FileSystemFileHandle" },
        Some(Kind::FsWritable(_)) => matches!(iface, "FileSystemWritableFileStream" | "WritableStream"),
        Some(Kind::FsSync(_)) => iface == "FileSystemSyncAccessHandle",
        // Every native error is an Error; a TypeError (and its kin) is one of that name.
        Some(Kind::Value) if ERROR_CTORS.contains(&iface) => {
            values::type_probe(obj, "isNativeError") && (iface == "Error" || matches!(values::get(obj, "name"), Ok(Some(Value::Str(n))) if n == iface))
        }
        // An Error of a DOM exception's name (the host's DOMExceptions are Errors so named).
        Some(Kind::Value) if iface == "DOMException" => {
            values::type_probe(obj, "isNativeError") && matches!(values::get(obj, "name"), Ok(Some(Value::Str(n))) if DOM_EXCEPTION_NAMES.contains(&n.as_str()))
        }
        // Image data is a plain object of its four members.
        Some(Kind::Value) if iface == "ImageData" => ["width", "height", "data", "colorSpace"].iter().all(|k| matches!(values::get(obj, k), Ok(Some(_)))),
        Some(Kind::ByteStream(s)) => iface == if s.reader { "ReadableStreamDefaultReader" } else { "ReadableStream" },
        Some(Kind::Response(_)) => iface == "Response",
        Some(Kind::Request(_)) => iface == "Request",
        Some(Kind::Headers(_)) => iface == "Headers",
        Some(Kind::Canvas(_)) => iface == "OffscreenCanvas",
        Some(Kind::Channel(..)) => iface == "MessageChannel",
        Some(Kind::Port(_)) => iface == "MessagePort",
        Some(Kind::Broadcast(_)) => iface == "BroadcastChannel",
        Some(Kind::Idb(o)) => crate::idb::interfaces(&o).contains(&iface),
        Some(Kind::Worker(_)) => iface == "Worker",
        Some(Kind::Observer(_, resize)) => iface == if resize { "ResizeObserver" } else { "MutationObserver" },
        Some(Kind::Intersection(_)) => iface == "IntersectionObserver",
        Some(Kind::AbortController(..)) => iface == "AbortController",
        Some(Kind::AbortSignal(_)) => iface == "AbortSignal",
        Some(Kind::Xhr(_)) => matches!(iface, "XMLHttpRequest" | "XMLHttpRequestEventTarget" | "EventTarget"),
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Some(Kind::RtcPeer(_)) => iface == "RTCPeerConnection",
        #[cfg(all(any(windows, target_os = "android"), feature = "webrtc"))]
        Some(Kind::RtcChannel(_)) => iface == "RTCDataChannel",
        #[cfg(all(windows, feature = "audio"))]
        Some(Kind::Audio(h)) => crate::audio::instance_of(h, iface),
        Some(Kind::Codec(c)) => iface == if c.compress { "CompressionStream" } else { "DecompressionStream" },
        // The host's ArrayBuffers are the program's own (values::new_array_buffer): its bytes are typed arrays.
        Some(Kind::Value) => iface != "ArrayBuffer" && values::typed_array_elem(iface).is_some_and(|e| values::bytes_of(obj).is_some_and(|(elem, _)| elem == e)),
        _ => false,
    }
}

/// The native error constructors the host supplies.
pub(crate) const ERROR_CTORS: &[&str] = &["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError"];

/// The DOMException names (WebIDL's error names table).
const DOM_EXCEPTION_NAMES: &[&str] = &[
    "IndexSizeError", "HierarchyRequestError", "WrongDocumentError", "InvalidCharacterError", "NoModificationAllowedError",
    "NotFoundError", "NotSupportedError", "InvalidStateError", "InUseAttributeError", "SyntaxError", "InvalidModificationError",
    "NamespaceError", "InvalidAccessError", "TypeMismatchError", "SecurityError", "NetworkError", "AbortError", "URLMismatchError",
    "QuotaExceededError", "TimeoutError", "InvalidNodeTypeError", "DataCloneError", "EncodingError", "NotReadableError",
    "UnknownError", "ConstraintError", "DataError", "TransactionInactiveError", "ReadOnlyError", "VersionError",
    "OperationError", "NotAllowedError", "OptOutError",
];

pub fn is_callable(obj: u64) -> bool {
    match kind_of(obj) {
        Some(Kind::Function(_)) => true,
        Some(Kind::Layer(id)) => crate::layer::get().object_callable(id),
        // An interface object or a constructor (`typeof AbortController === "function"`); the namespaces are objects.
        Some(Kind::Builtin(name)) => !matches!(name, "JSON" | "Intl" | "WebAssembly" | "CSS"),
        Some(Kind::WorkerCtor(_)) => true,
        #[cfg(feature = "wasm")]
        Some(Kind::Wasm(crate::wasm::Obj::Func(_))) => true,
        _ => false,
    }
}

/// `Number(v)`: a BigInt's value, and an object through its string (`Number([5])` is 5).
fn to_numeric(v: &Value) -> f64 {
    match v {
        Value::BigInt(b) => b.to_decimal().parse().unwrap_or(f64::NAN),
        Value::Object(_) => values::to_number(&Value::Str(to_display(v))),
        _ => values::to_number(v),
    }
}

/// `String(v)` as console.log prints it.
pub fn to_display(v: &Value) -> String {
    match v {
        Value::Undefined => "undefined".into(),
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => number_to_string(*n),
        Value::Str(s) => s.clone(),
        Value::Closure(_) => "function () { [native code] }".into(),
        Value::Program(p) if values::program_bytes(*p).is_some() => "[object ArrayBuffer]".into(),
        // A program's object or array written to a page member crosses by reference (the runtime's hi_dynjs_key_set):
        // a member that takes text reads it as JavaScript's String() would, from a copy (`["a", "b"]` is "a,b").
        Value::Program(p) => match crate::channels::program_fields(*p) {
            Some(copy) => {
                let text = to_display(&Value::Object(copy));
                release(copy);
                text
            }
            None => "[object Object]".into(),
        },
        Value::BigInt(b) => b.to_decimal(),
        Value::Object(r) => match kind_of(*r) {
            Some(Kind::Node(n)) => format!("[object {}]", dom::interface_name(n)),
            Some(Kind::Function(_)) => "function () { [native code] }".into(),
            Some(Kind::Children(_)) => "[object HTMLCollection]".into(),
            Some(Kind::Image(_)) => "[object ImageBitmap]".into(),
            // The matrix's stringifier; a matrix with a non-finite value, whose toString throws, reads as its tag.
            Some(Kind::Matrix(m)) => crate::geometry::matrix_text(&m.borrow()).unwrap_or_else(|| "[object DOMMatrix]".into()),
            Some(Kind::Point(p)) => if p.borrow().read_only { "[object DOMPointReadOnly]" } else { "[object DOMPoint]" }.into(),
            Some(Kind::Aux(a)) => dom::aux_display(&a),
            Some(Kind::Value) => values::display(*r).unwrap_or_default(),
            Some(Kind::Window) => "[object Window]".into(),
            Some(Kind::Builtin("JSON")) => "[object JSON]".into(),
            Some(Kind::Builtin("CSS")) => "[object CSS]".into(),
            Some(Kind::Prototype(interface)) => format!("[object {interface}]"),
            Some(Kind::Builtin(name)) => format!("function {name}() {{ [native code] }}"),
            _ => "[object Object]".into(),
        },
    }
}

/// Number::toString for the common cases (integers without a fraction, shortest round-trip otherwise).
pub fn number_to_string(n: f64) -> String {
    if n.is_nan() {
        "NaN".into()
    } else if n.is_infinite() {
        if n > 0.0 { "Infinity".into() } else { "-Infinity".into() }
    } else if n == 0.0 {
        "0".into()
    } else if n.fract() == 0.0 && n.abs() < 1e21 {
        format!("{n:.0}")
    } else {
        format!("{n}")
    }
}

pub fn children_ref(n: NodeId) -> u64 {
    let r = TABLE.with(|t| alloc_view(&mut t.borrow_mut(), Kind::Children(n)));
    release_after_return(r);
    r
}

/// An object for a DOM value that is not a node (one count: the caller's), a node's view its live one.
pub fn aux_ref(a: dom::Aux) -> u64 {
    TABLE.with(|t| alloc_view(&mut t.borrow_mut(), Kind::Aux(a)))
}

/// A fresh DOM object handed out as an operation's result (its allocation count is dropped once it is out).
pub fn aux_value(a: dom::Aux) -> Value {
    let r = aux_ref(a);
    release_after_return(r);
    Value::Object(r)
}

/// The DOM object a reference names, if it is one.
pub fn aux_of(r: u64) -> Option<dom::Aux> {
    match kind_of(r) {
        Some(Kind::Aux(a)) => Some(a),
        _ => None,
    }
}

/// GetIterator over a host object: plain values iterate themselves; a DOM list is read at every step.
pub fn iterator(obj: u64) -> Result<Value, String> {
    match kind_of(obj).ok_or("a released host object")? {
        Kind::Value => values::iterator(obj).ok_or_else(|| "not iterable".to_string()),
        Kind::Children(_) => Ok(values::new_list_iterator(obj)),
        Kind::Aux(a) if dom::aux_iterates(&a) => Ok(values::new_list_iterator(obj)),
        Kind::SearchParams(p) => search_params_call(&p, "entries", &[]),
        Kind::UrlParams(url) => url_params_call(url, "entries", &[]),
        Kind::Headers(h) => headers_call(&h, "entries", &[]),
        #[cfg(feature = "gpu")]
        Kind::Gpu(o) if o.interface() == "GPUSupportedFeatures" => crate::web_gpu::call(&o, "values", &[]),
        _ => Err("not iterable".into()),
    }
}

/// Object.keys of a host object: a plain value's own keys; other host objects expose none.
pub fn own_keys(obj: u64) -> Vec<String> {
    match kind_of(obj) {
        Some(Kind::Value) => values::own_keys(obj),
        Some(Kind::Layer(id)) => crate::layer::get().object_keys(id),
        // What the program put on a node, in the order it did: the properties it set and the enumerable accessors it
        // defined.
        Some(kind @ Kind::Node(n)) => {
            let hidden: Vec<String> = crate::prototypes::accessor_names(&kind).into_iter().filter(|(_, enumerable)| !enumerable).map(|(k, _)| k).collect();
            dom::expando_names(n).into_iter().filter(|k| !hidden.contains(k)).collect()
        }
        _ => Vec::new(),
    }
}

/// `o.hasOwnProperty(name)` on a host object: a plain value's own properties; on a node or the window, what the program
/// put there (a property it set, an accessor it defined). The platform's members are its prototypes'.
pub fn has_own(obj: u64, name: &str) -> bool {
    match kind_of(obj) {
        Some(Kind::Value) => values::has_own(obj, name),
        Some(Kind::Node(n)) => dom::expando_names(n).iter().any(|k| k == name),
        Some(kind @ Kind::Window) => crate::prototypes::accessor(&kind, name).is_some() || window_prop(name).is_some(),
        _ => false,
    }
}

/// A new ImageBitmap holding `pixels` (its allocation's count dropped once the current operation's result is out).
pub fn new_bitmap(pixels: crate::bitmap::Pixels) -> Value {
    Value::Object(fresh(Kind::Image(std::rc::Rc::new(RefCell::new(Some(pixels))))))
}

/// The pixels `v` holds when it is an ImageBitmap: Some(None) when it is one that was closed, None when it is not one.
pub fn bitmap_pixels(v: &Value) -> Option<Option<crate::bitmap::Pixels>> {
    let Value::Object(r) = v else { return None };
    match kind_of(*r)? {
        Kind::Image(b) => Some(b.borrow().clone()),
        _ => None,
    }
}
