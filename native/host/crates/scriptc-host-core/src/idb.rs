//! IndexedDB natively, on every thread (the page's and its workers' see the same databases): `indexedDB.open` and
//! `deleteDatabase` with their version changes, object stores and indexes, transactions, key ranges and cursors.
//!
//! - A database is one file, `indexed-db/<name>.idb` in the app's folder (config.rs `app_dir`; `<PREFIX>INDEXED_DB`
//!   names another folder, empty keeps the databases in memory). It is read whole on first use and written whole when a
//!   transaction that changed it completes (a new file moved over the old one), so this suits settings, handles and
//!   caches of some megabytes, not gigabytes.
//! - Values are what postMessage carries (channels.rs `Cloned`): plain objects, arrays, strings, numbers, booleans,
//!   BigInts, null, undefined, typed arrays. Keys are numbers, strings, typed arrays and arrays of them (no Dates).
//! - A transaction starts when no earlier one over a store of its scope still runs (readers run together), takes one
//!   request per loop turn, so the reactions to a request's success run before the next, and completes on the first
//!   turn that finds no request waiting.

use std::cell::{Cell, RefCell};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::{Arc, Mutex};

use crate::channels::{Cloned, Doorbell, clone_in, clone_out};
use crate::objects::{self, Value};
use crate::values;

// ── keys ───────────────────────────────────────────────────────────────

/// A key, in IndexedDB's order: numbers, strings, binary, arrays.
#[derive(Clone, Debug)]
enum Key {
    Number(f64),
    Text(String),
    Bytes(Vec<u8>),
    Array(Vec<Key>),
    /// Above every key: a bound, never stored.
    Max,
}

impl Key {
    /// Below every other key, or the lowest of them.
    const MIN: Key = Key::Number(f64::NEG_INFINITY);

    fn rank(&self) -> u8 {
        match self {
            Key::Number(_) => 0,
            Key::Text(_) => 1,
            Key::Bytes(_) => 2,
            Key::Array(_) => 3,
            Key::Max => 4,
        }
    }

    /// A value's key; None when it is not a valid one.
    fn of(c: &Cloned) -> Option<Key> {
        Some(match c {
            // Adding 0 makes -0 the same key as 0.
            Cloned::Number(n) if !n.is_nan() => Key::Number(*n + 0.0),
            Cloned::Str(s) => Key::Text(s.clone()),
            Cloned::Bytes(_, b) => Key::Bytes(b.clone()),
            Cloned::Array(items) => Key::Array(items.iter().map(Key::of).collect::<Option<_>>()?),
            _ => return None,
        })
    }

    fn cloned(&self) -> Cloned {
        match self {
            Key::Number(n) => Cloned::Number(*n),
            Key::Text(s) => Cloned::Str(s.clone()),
            Key::Bytes(b) => Cloned::Bytes(values::typed_array_elem("Uint8Array").unwrap_or(0), b.clone()),
            Key::Array(items) => Cloned::Array(items.iter().map(Key::cloned).collect()),
            Key::Max => Cloned::Undefined,
        }
    }
}

impl Ord for Key {
    fn cmp(&self, other: &Key) -> std::cmp::Ordering {
        match (self, other) {
            (Key::Number(a), Key::Number(b)) => a.total_cmp(b),
            // JavaScript compares strings by their UTF-16 code units.
            (Key::Text(a), Key::Text(b)) => a.encode_utf16().cmp(b.encode_utf16()),
            (Key::Bytes(a), Key::Bytes(b)) => a.cmp(b),
            (Key::Array(a), Key::Array(b)) => a.cmp(b),
            _ => self.rank().cmp(&other.rank()),
        }
    }
}
impl PartialOrd for Key {
    fn partial_cmp(&self, other: &Key) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}
impl PartialEq for Key {
    fn eq(&self, other: &Key) -> bool {
        self.cmp(other).is_eq()
    }
}
impl Eq for Key {}

#[derive(Clone, Default)]
struct Range {
    lower: Option<(Key, bool)>,
    upper: Option<(Key, bool)>,
}

impl Range {
    fn only(k: Key) -> Range {
        Range { lower: Some((k.clone(), false)), upper: Some((k, false)) }
    }

    fn has(&self, k: &Key) -> bool {
        self.lower.as_ref().is_none_or(|(l, open)| if *open { k > l } else { k >= l }) && self.upper.as_ref().is_none_or(|(u, open)| if *open { k < u } else { k <= u })
    }
}

/// A `keyPath`: none, a string, or an array of strings.
#[derive(Clone)]
enum Path {
    None,
    One(String),
    Many(Vec<String>),
}

impl Path {
    fn of(v: &Value) -> Path {
        match v {
            Value::Undefined | Value::Null => Path::None,
            Value::Object(r) if values::is_array(*r) => Path::Many(match clone_out(v) {
                Ok(Cloned::Array(items)) => items.iter().map(|c| if let Cloned::Str(s) = c { s.clone() } else { String::new() }).collect(),
                _ => Vec::new(),
            }),
            v => Path::One(objects::to_display(v)),
        }
    }

    fn value(&self) -> Value {
        match self {
            Path::None => Value::Null,
            Path::One(p) => Value::Str(p.clone()),
            Path::Many(p) => values::new_array(&p.iter().map(|s| Value::Str(s.clone())).collect::<Vec<_>>()),
        }
    }

    fn read(&self, v: &Cloned) -> Option<Cloned> {
        let one = |path: &str| {
            let mut at = v.clone();
            for part in path.split('.').filter(|p| !p.is_empty()) {
                at = match at {
                    Cloned::Object(props) => props.into_iter().find(|(k, _)| k == part)?.1,
                    Cloned::Array(items) if part == "length" => Cloned::Number(items.len() as f64),
                    Cloned::Str(s) if part == "length" => Cloned::Number(s.encode_utf16().count() as f64),
                    _ => return None,
                };
            }
            Some(at)
        };
        match self {
            Path::None => None,
            Path::One(p) => one(p),
            Path::Many(p) => p.iter().map(|p| one(p)).collect::<Option<Vec<_>>>().map(Cloned::Array),
        }
    }
}

/// Writes a generated key into `v` at `path`.
fn inject(v: &mut Cloned, path: &str, key: &Key) -> bool {
    let (head, rest) = path.split_once('.').map_or((path, None), |(h, r)| (h, Some(r)));
    let Cloned::Object(props) = v else { return false };
    let at = props.iter().position(|(k, _)| k == head).unwrap_or_else(|| {
        props.push((head.to_string(), Cloned::Object(Vec::new())));
        props.len() - 1
    });
    match rest {
        Some(rest) => inject(&mut props[at].1, rest, key),
        None => {
            props[at].1 = key.cloned();
            true
        }
    }
}

// ── a database's data ──────────────────────────────────────────────────

#[derive(Clone)]
struct Index {
    path: Path,
    unique: bool,
    multi: bool,
    rows: BTreeSet<(Key, Key)>,
}

impl Index {
    /// Whether a row other than `but` has the key.
    fn has(&self, k: &Key, but: Option<&Key>) -> bool {
        self.rows.range((k.clone(), Key::MIN)..=(k.clone(), Key::Max)).any(|(_, p)| Some(p) != but)
    }

    fn keys_of(&self, v: &Cloned) -> Vec<Key> {
        match self.path.read(v) {
            Some(Cloned::Array(items)) if self.multi => {
                let mut keys: Vec<Key> = items.iter().filter_map(Key::of).collect();
                keys.sort();
                keys.dedup();
                keys
            }
            Some(c) => Key::of(&c).into_iter().collect(),
            None => Vec::new(),
        }
    }
}

#[derive(Clone)]
struct Store {
    path: Path,
    auto: bool,
    /// The next generated key.
    next: f64,
    rows: BTreeMap<Key, Arc<Cloned>>,
    indexes: BTreeMap<String, Index>,
}

type Failed = (&'static str, String);

impl Store {
    fn remove(&mut self, key: &Key) {
        if let Some(old) = self.rows.remove(key) {
            for index in self.indexes.values_mut() {
                for k in index.keys_of(&old) {
                    index.rows.remove(&(k, key.clone()));
                }
            }
        }
    }

    fn put(&mut self, key: Option<Key>, mut v: Cloned, add: bool) -> Result<Key, Failed> {
        let key = match key {
            Some(k) => k,
            None => {
                let k = Key::Number(self.next);
                self.next += 1.0;
                if let Path::One(p) = &self.path {
                    inject(&mut v, p, &k);
                }
                k
            }
        };
        if let (Key::Number(n), true) = (&key, self.auto)
            && *n >= self.next
        {
            self.next = n.floor() + 1.0;
        }
        if add && self.rows.contains_key(&key) {
            return Err(("ConstraintError", "Key already exists in the object store.".into()));
        }
        for (name, index) in self.indexes.iter().filter(|(_, i)| i.unique) {
            for k in index.keys_of(&v) {
                if index.has(&k, Some(&key)) {
                    return Err(("ConstraintError", format!("Unable to add key to index '{name}': at least one key does not satisfy the uniqueness requirements.")));
                }
            }
        }
        self.remove(&key);
        for index in self.indexes.values_mut() {
            for k in index.keys_of(&v) {
                index.rows.insert((k, key.clone()));
            }
        }
        self.rows.insert(key.clone(), Arc::new(v));
        Ok(key)
    }

    /// The rows a source (the store, or one of its indexes) has in `range`, from the one after `at` on: the source's key,
    /// the store's key.
    fn rows_in<'a>(&'a self, index: Option<&str>, range: &'a Range, reverse: bool, at: Option<&(Key, Key)>) -> Box<dyn Iterator<Item = (&'a Key, &'a Key)> + 'a> {
        use std::ops::Bound::{Excluded, Included};
        let mut from = Included((range.lower.as_ref().map_or(Key::MIN, |l| l.0.clone()), Key::MIN));
        let mut to = Included((range.upper.as_ref().map_or(Key::Max, |u| u.0.clone()), Key::Max));
        if let Some(at) = at {
            *(if reverse { &mut to } else { &mut from }) = Excluded(at.clone());
        }
        let rows: Box<dyn DoubleEndedIterator<Item = (&'a Key, &'a Key)>> = match index {
            None => Box::new(self.rows.range((from.map(|f| f.0), to.map(|t| t.0))).map(|(k, _)| (k, k))),
            Some(i) => match self.indexes.get(i) {
                Some(i) => Box::new(i.rows.range((from, to)).map(|(k, p)| (k, p))),
                None => Box::new(std::iter::empty()),
            },
        };
        // An open bound leaves out its own key.
        let rows = rows.filter(|(k, _)| range.has(k));
        if reverse { Box::new(rows.rev()) } else { Box::new(rows) }
    }

    fn entries(&self, index: Option<&str>, range: &Range) -> Vec<(Key, Key)> {
        self.rows_in(index, range, false, None).map(|(k, p)| (k.clone(), p.clone())).collect()
    }
}

#[derive(Clone, Default)]
struct Data {
    version: f64,
    stores: BTreeMap<String, Arc<Store>>,
}

/// A transaction as every thread sees it, in creation order.
struct Claim {
    id: u64,
    scope: Vec<String>,
    write: bool,
    doorbell: Doorbell,
}

/// An open connection as every thread sees it.
struct Open {
    id: u64,
    doorbell: Doorbell,
    /// A version change waits for this connection to close: (the old version, the new one or None for a deletion),
    /// until its thread says so.
    asked: Option<(f64, Option<f64>)>,
}

#[derive(Default)]
struct Shared {
    loaded: bool,
    data: Data,
    claims: Vec<Claim>,
    open: Vec<Open>,
    /// Open and delete requests, first come first served; the first one's thread works on it.
    waiting: VecDeque<(u64, Doorbell)>,
}

impl Shared {
    fn ring(&self) {
        self.claims.iter().map(|c| &c.doorbell).chain(self.open.iter().map(|o| &o.doorbell)).chain(self.waiting.iter().map(|w| &w.1)).for_each(Doorbell::ring);
    }

    fn may_run(&self, id: u64) -> bool {
        let Some(at) = self.claims.iter().position(|c| c.id == id) else { return false };
        let me = &self.claims[at];
        self.claims[..at].iter().all(|c| !(c.write || me.write) || !c.scope.iter().any(|s| me.scope.contains(s)))
    }
}

static DATABASES: Mutex<BTreeMap<String, Shared>> = Mutex::new(BTreeMap::new());
static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

fn next_id() -> u64 {
    NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
}

fn with_db<R>(name: &str, f: impl FnOnce(&mut Shared) -> R) -> R {
    let mut all = DATABASES.lock().unwrap_or_else(|e| e.into_inner());
    let db = all.entry(name.to_string()).or_default();
    if !db.loaded {
        db.loaded = true;
        if let Some(data) = file_of(name).and_then(|p| std::fs::read(p).ok()).and_then(|b| file::read(&b)) {
            db.data = data;
        }
    }
    f(db)
}

fn folder() -> Option<PathBuf> {
    match crate::config::var("INDEXED_DB") {
        Ok(p) if p.is_empty() => None,
        Ok(p) => Some(PathBuf::from(p)),
        Err(_) => crate::app_dir().map(|d| d.join("indexed-db")),
    }
}

/// A database's file: its name with every byte that is not a letter, a digit, `-` or `_` as %XX.
fn file_of(name: &str) -> Option<PathBuf> {
    let safe: String = name.bytes().map(|b| if b.is_ascii_alphanumeric() || b == b'-' || b == b'_' { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
    Some(folder()?.join(format!("{safe}.idb")))
}

fn name_of(file: &std::path::Path) -> Option<String> {
    let name = file.file_name()?.to_str()?.strip_suffix(".idb")?;
    crate::modules::percent_decode(name)
}

fn save(name: &str, data: &Data) -> Result<(), String> {
    let Some(path) = file_of(name) else { return Ok(()) };
    let write = || -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let new = path.with_extension("idb-new");
        std::fs::write(&new, file::write(data))?;
        std::fs::rename(&new, &path)
    };
    write().map_err(|e| format!("{}: {e}", path.display()))
}

/// The file: a header, then the data, every number little-endian and every list after its length.
mod file {
    use super::*;
    const HEADER: &[u8] = b"scriptc-idb 1\n";

    pub fn write(data: &Data) -> Vec<u8> {
        let mut out = HEADER.to_vec();
        num(&mut out, data.version);
        len(&mut out, data.stores.len());
        for (name, s) in &data.stores {
            text(&mut out, name);
            path(&mut out, &s.path);
            out.push(s.auto as u8);
            num(&mut out, s.next);
            len(&mut out, s.indexes.len());
            for (name, i) in &s.indexes {
                text(&mut out, name);
                path(&mut out, &i.path);
                out.push(i.unique as u8 | (i.multi as u8) << 1);
            }
            len(&mut out, s.rows.len());
            for (k, v) in &s.rows {
                value(&mut out, &k.cloned());
                value(&mut out, v);
            }
        }
        out
    }

    fn num(out: &mut Vec<u8>, n: f64) {
        out.extend_from_slice(&n.to_le_bytes());
    }
    fn len(out: &mut Vec<u8>, n: usize) {
        out.extend_from_slice(&(n as u32).to_le_bytes());
    }
    fn bytes(out: &mut Vec<u8>, b: &[u8]) {
        len(out, b.len());
        out.extend_from_slice(b);
    }
    fn text(out: &mut Vec<u8>, s: &str) {
        bytes(out, s.as_bytes());
    }
    fn path(out: &mut Vec<u8>, p: &Path) {
        match p {
            Path::None => out.push(0),
            Path::One(p) => {
                out.push(1);
                text(out, p);
            }
            Path::Many(all) => {
                out.push(2);
                len(out, all.len());
                all.iter().for_each(|p| text(out, p));
            }
        }
    }
    fn value(out: &mut Vec<u8>, v: &Cloned) {
        match v {
            // (clone_out makes no Message.)
            Cloned::Undefined | Cloned::Message(..) => out.push(0),
            Cloned::Null => out.push(1),
            Cloned::Bool(b) => out.push(2 + *b as u8),
            Cloned::Number(n) => {
                out.push(4);
                num(out, *n);
            }
            Cloned::Str(s) => {
                out.push(5);
                text(out, s);
            }
            Cloned::BigInt(b) => {
                out.push(6);
                text(out, &b.to_decimal());
            }
            Cloned::Array(items) => {
                out.push(7);
                len(out, items.len());
                items.iter().for_each(|v| value(out, v));
            }
            Cloned::Object(props) => {
                out.push(8);
                len(out, props.len());
                for (k, v) in props {
                    text(out, k);
                    value(out, v);
                }
            }
            Cloned::Bytes(elem, b) => {
                out.push(9);
                len(out, *elem as usize);
                bytes(out, b);
            }
        }
    }

    /// None for a file this host did not write, or a damaged one.
    pub fn read(b: &[u8]) -> Option<Data> {
        let mut r = Reader(b.strip_prefix(HEADER)?);
        let mut data = Data { version: r.num()?, stores: BTreeMap::new() };
        for _ in 0..r.len()? {
            let name = r.text()?;
            let mut s = Store { path: r.path()?, auto: r.byte()? != 0, next: r.num()?, rows: BTreeMap::new(), indexes: BTreeMap::new() };
            for _ in 0..r.len()? {
                let name = r.text()?;
                let path = r.path()?;
                let flags = r.byte()?;
                s.indexes.insert(name, Index { path, unique: flags & 1 != 0, multi: flags & 2 != 0, rows: BTreeSet::new() });
            }
            for _ in 0..r.len()? {
                let key = Key::of(&r.value()?)?;
                let v = r.value()?;
                for i in s.indexes.values_mut() {
                    for k in i.keys_of(&v) {
                        i.rows.insert((k, key.clone()));
                    }
                }
                s.rows.insert(key, Arc::new(v));
            }
            data.stores.insert(name, Arc::new(s));
        }
        Some(data)
    }

    struct Reader<'a>(&'a [u8]);
    impl Reader<'_> {
        fn take(&mut self, n: usize) -> Option<&[u8]> {
            let (a, b) = self.0.split_at_checked(n)?;
            self.0 = b;
            Some(a)
        }
        fn byte(&mut self) -> Option<u8> {
            Some(self.take(1)?[0])
        }
        fn num(&mut self) -> Option<f64> {
            Some(f64::from_le_bytes(self.take(8)?.try_into().ok()?))
        }
        fn len(&mut self) -> Option<usize> {
            Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?) as usize)
        }
        fn text(&mut self) -> Option<String> {
            let n = self.len()?;
            String::from_utf8(self.take(n)?.to_vec()).ok()
        }
        fn path(&mut self) -> Option<Path> {
            Some(match self.byte()? {
                0 => Path::None,
                1 => Path::One(self.text()?),
                _ => Path::Many((0..self.len()?).map(|_| self.text()).collect::<Option<_>>()?),
            })
        }
        fn value(&mut self) -> Option<Cloned> {
            Some(match self.byte()? {
                0 => Cloned::Undefined,
                1 => Cloned::Null,
                2 => Cloned::Bool(false),
                3 => Cloned::Bool(true),
                4 => Cloned::Number(self.num()?),
                5 => Cloned::Str(self.text()?),
                6 => {
                    let t = self.text()?;
                    Cloned::BigInt(t.parse::<i64>().map_or(objects::BigInt::Big(t.into()), objects::BigInt::Small))
                }
                7 => Cloned::Array((0..self.len()?).map(|_| self.value()).collect::<Option<_>>()?),
                8 => Cloned::Object((0..self.len()?).map(|_| Some((self.text()?, self.value()?))).collect::<Option<_>>()?),
                9 => {
                    let elem = self.len()? as u32;
                    let n = self.len()?;
                    Cloned::Bytes(elem, self.take(n)?.to_vec())
                }
                _ => return None,
            })
        }
    }
}

// ── the objects ────────────────────────────────────────────────────────

/// An event target's handlers, by event: the `on<event>` one (first) and the listeners.
#[derive(Default)]
struct Handlers(RefCell<Vec<(String, u64, bool)>>);

impl Handlers {
    fn get(&self, name: &str) -> Value {
        self.0.borrow().iter().find(|(e, _, on)| *on && Some(e.as_str()) == name.strip_prefix("on")).map_or(Value::Null, |(_, c, _)| Value::Closure(*c))
    }

    fn set(&self, name: &str, v: &Value) {
        let event = name.trim_start_matches("on").to_string();
        self.drop_where(|(e, _, on)| *on && *e == event);
        if let Value::Closure(c) = v {
            crate::abi::closure_retain(*c);
            self.0.borrow_mut().push((event, *c, true));
        }
    }

    fn listen(&self, add: bool, args: &[Value]) {
        let (Some(event), Some(Value::Closure(c))) = (args.first().map(objects::to_display), args.get(1)) else { return };
        let same = |(e, h, on): &(String, u64, bool)| !*on && *e == event && h == c;
        if !add {
            self.drop_where(same);
        } else if !self.0.borrow().iter().any(same) {
            crate::abi::closure_retain(*c);
            self.0.borrow_mut().push((event, *c, false));
        }
    }

    fn drop_where(&self, gone: impl Fn(&(String, u64, bool)) -> bool) {
        let (out, kept): (Vec<_>, Vec<_>) = self.0.take().into_iter().partition(gone);
        *self.0.borrow_mut() = kept;
        out.into_iter().for_each(|(_, c, _)| crate::abi::closure_release(c));
    }

    /// Nothing more will fire here: a handler usually holds its request or database, which holds it.
    fn clear(&self) {
        self.drop_where(|_| true);
    }

    fn of(&self, event: &str) -> Vec<u64> {
        self.0.borrow().iter().filter(|(e, _, _)| e == event).map(|(_, c, _)| *c).collect()
    }
}

impl Drop for Handlers {
    fn drop(&mut self) {
        self.clear();
    }
}

#[derive(Clone)]
pub enum Obj {
    Factory,
    Request(Rc<Request>),
    Database(Rc<Database>),
    Transaction(Rc<Transaction>),
    /// An object store (no index) or an index of a transaction.
    Source(Rc<Source>),
    Cursor(Rc<Cursor>),
    Range(Rc<KeyRange>),
    Event(Rc<Event>),
    /// A DOMStringList.
    Names(Rc<Vec<String>>),
}

/// The program's object for a piece of state, while the program holds one (`event.target === request`).
#[derive(Default)]
struct Face(Cell<u64>);

impl Face {
    fn value(&self, make: impl FnOnce() -> Obj) -> Value {
        if self.0.get() == 0 {
            self.0.set(objects::new_idb(make()));
        }
        Value::Object(self.0.get())
    }
}

/// A request's answer, held for the program once it read it.
enum Answer {
    Pending,
    Value(Cloned),
    Database(Rc<Database>),
    Cursor(Rc<Cursor>),
    Error(String, String),
}

pub struct Request {
    face: Face,
    handlers: Handlers,
    answer: RefCell<Answer>,
    read: RefCell<Option<Value>>,
    source: Option<Rc<Source>>,
    tx: RefCell<Option<Rc<Transaction>>>,
    /// indexedDB.open's or deleteDatabase's.
    open: bool,
}

impl Request {
    fn new(source: Option<Rc<Source>>, tx: Option<Rc<Transaction>>) -> Rc<Request> {
        let open = source.is_none();
        Rc::new(Request { face: Face::default(), handlers: Handlers::default(), answer: RefCell::new(Answer::Pending), read: RefCell::new(None), source, tx: RefCell::new(tx), open })
    }

    fn value(self: &Rc<Request>) -> Value {
        self.face.value(|| Obj::Request(self.clone()))
    }

    fn settle(&self, a: Answer) {
        *self.answer.borrow_mut() = a;
        if let Some(v) = self.read.take() {
            values::release_value(v);
        }
    }

    fn result(&self) -> Value {
        if let Some(v) = &*self.read.borrow() {
            return v.clone();
        }
        let v = match &*self.answer.borrow() {
            Answer::Value(c) => clone_in(c),
            Answer::Database(d) => return d.value(),
            Answer::Cursor(c) => return c.value(),
            Answer::Pending | Answer::Error(..) => return Value::Undefined,
        };
        values::retain_value(&v);
        *self.read.borrow_mut() = Some(v.clone());
        v
    }
}

impl Drop for Request {
    fn drop(&mut self) {
        if let Some(v) = self.read.take() {
            values::release_value(v);
        }
    }
}

pub struct Database {
    face: Face,
    handlers: Handlers,
    id: u64,
    name: String,
    version: Cell<f64>,
    closed: Cell<bool>,
    /// The version-change transaction, while it runs.
    upgrade: RefCell<Option<Rc<Transaction>>>,
}

impl Database {
    fn value(self: &Rc<Database>) -> Value {
        self.face.value(|| Obj::Database(self.clone()))
    }

    fn close(&self) {
        if !self.closed.replace(true) {
            with_db(&self.name, |db| {
                db.open.retain(|o| o.id != self.id);
                db.ring();
            });
            self.handlers.clear();
        }
    }
}

impl Drop for Database {
    // A connection the program let go of closes, as a browser's does when it is collected.
    fn drop(&mut self) {
        self.close();
    }
}

#[derive(Clone, Copy, PartialEq)]
enum State {
    Live,
    Done,
}

type Work = Box<dyn FnOnce(&Rc<Transaction>, &Rc<Request>) -> Result<Answer, Failed>>;

pub struct Transaction {
    face: Face,
    handlers: Handlers,
    id: u64,
    db: Rc<Database>,
    scope: Vec<String>,
    mode: &'static str,
    state: Cell<State>,
    /// The data as it was when the transaction started (an abort's); None until a change.
    before: RefCell<Option<Data>>,
    queue: RefCell<VecDeque<(Rc<Request>, Work)>>,
    sources: RefCell<Vec<Rc<Source>>>,
    /// The requests that answered with a cursor: alive, with their handlers, until the transaction ends.
    cursors: RefCell<Vec<Rc<Request>>>,
    error: RefCell<Option<(String, String)>>,
    /// What fires once the transaction is over: "complete" or "abort", then an open request's success or error.
    over: Cell<Option<&'static str>>,
    opening: RefCell<Option<Rc<Request>>>,
}

impl Transaction {
    fn value(self: &Rc<Transaction>) -> Value {
        self.face.value(|| Obj::Transaction(self.clone()))
    }

    /// Runs `f` over a store's data, kept as it was for an abort.
    fn change<R>(&self, store: &str, f: impl FnOnce(&mut Store) -> R) -> Result<R, Failed> {
        with_db(&self.db.name, |db| {
            self.before.borrow_mut().get_or_insert_with(|| db.data.clone());
            db.data.stores.get_mut(store).map(|s| f(Arc::make_mut(s)))
        })
        .ok_or_else(|| ("InvalidStateError", format!("The object store '{store}' has been deleted.")))
    }

    fn read<R>(&self, store: &str, f: impl FnOnce(&Store) -> R) -> Result<R, Failed> {
        with_db(&self.db.name, |db| db.data.stores.get(store).cloned()).map(|s| f(&s)).ok_or_else(|| ("InvalidStateError", format!("The object store '{store}' has been deleted.")))
    }

    fn abort(&self, error: Option<(String, String)>) {
        if self.state.replace(State::Done) == State::Done {
            return;
        }
        *self.error.borrow_mut() = error;
        if let Some(before) = self.before.take() {
            with_db(&self.db.name, |db| match self.mode {
                "versionchange" => db.data = before,
                // Other stores are other transactions' to keep.
                _ => db.data.stores.extend(before.stores.into_iter().filter(|(s, _)| self.scope.contains(s))),
            });
        }
        for (r, _) in self.queue.take() {
            r.settle(Answer::Error("AbortError".into(), "The transaction was aborted, so the request cannot be fulfilled.".into()));
            r.handlers.clear();
        }
        self.over.set(Some("abort"));
    }

    fn commit(&self) {
        if self.state.get() == State::Done {
            return;
        }
        if self.before.borrow().is_some() || self.mode == "versionchange" {
            let saved = with_db(&self.db.name, |db| save(&self.db.name, &db.data));
            if let Err(e) = saved {
                return self.abort(Some(("UnknownError".into(), format!("The database could not be written: {e}"))));
            }
        }
        self.state.set(State::Done);
        self.before.take();
        self.over.set(Some("complete"));
    }
}

pub struct Source {
    face: Face,
    tx: Rc<Transaction>,
    store: String,
    index: Option<String>,
}

impl Source {
    fn value(self: &Rc<Source>) -> Value {
        self.face.value(|| Obj::Source(self.clone()))
    }
}

pub struct Cursor {
    face: Face,
    source: Rc<Source>,
    /// The request the cursor came from, which each move answers again (the two let go when the transaction ends).
    request: Rc<Request>,
    range: Range,
    reverse: bool,
    unique: bool,
    with_value: bool,
    at: RefCell<Option<(Key, Key)>>,
    value: RefCell<Option<Value>>,
}

impl Cursor {
    fn value(self: &Rc<Cursor>) -> Value {
        self.face.value(|| Obj::Cursor(self.clone()))
    }

    fn set_value(&self, v: Option<Cloned>) {
        let v = v.map(|c| clone_in(&c));
        if let Some(v) = &v {
            values::retain_value(v);
        }
        if let Some(old) = self.value.replace(v) {
            values::release_value(old);
        }
    }

    /// Moves `steps` rows on (to `to` or past it when given), and answers with the cursor, or null at the end.
    fn advance(self: &Rc<Cursor>, tx: &Transaction, steps: usize, to: Option<(Key, Option<Key>)>) -> Result<Answer, Failed> {
        let at = self.at.borrow().clone();
        let index = self.source.index.as_deref();
        let found = tx.read(&self.source.store, |s| {
            let reached = |k: &Key, p: &Key| {
                to.as_ref().is_none_or(|(key, primary)| {
                    let order = k.cmp(key).then_with(|| primary.as_ref().map_or(std::cmp::Ordering::Equal, |to| p.cmp(to)));
                    if self.reverse { order.is_le() } else { order.is_ge() }
                })
            };
            let mut last = at.as_ref().map(|a| &a.0);
            let (key, primary) = s
                .rows_in(index, &self.range, self.reverse, at.as_ref())
                // One row per key for a unique cursor.
                .filter(|(k, _)| !self.unique || last.replace(k) != Some(k))
                .filter(|(k, p)| reached(k, p))
                .nth(steps - 1)?;
            // Backwards, a unique cursor still takes each key's first row.
            let primary = if self.unique && self.reverse { s.rows_in(index, &Range::only(key.clone()), false, None).next().map(|r| r.1.clone())? } else { primary.clone() };
            Some((s.rows.get(&primary).cloned(), (key.clone(), primary)))
        })?;
        Ok(match found {
            Some((v, row)) => {
                *self.at.borrow_mut() = Some(row);
                self.set_value(v.filter(|_| self.with_value).map(|v| (*v).clone()));
                Answer::Cursor(self.clone())
            }
            None => {
                *self.at.borrow_mut() = None;
                self.set_value(None);
                Answer::Value(Cloned::Null)
            }
        })
    }
}

impl Drop for Cursor {
    fn drop(&mut self) {
        self.set_value(None);
    }
}

pub struct KeyRange(Range);

pub struct Event {
    face: Face,
    kind: String,
    target: Value,
    old: Option<f64>,
    new: Option<f64>,
    bubbles: bool,
    stopped: Cell<bool>,
    prevented: Cell<bool>,
}

impl Drop for Event {
    fn drop(&mut self) {
        values::release_value(std::mem::replace(&mut self.target, Value::Undefined));
    }
}

// ── the event loop's part ──────────────────────────────────────────────

/// An open or delete request under way on this thread.
struct Opening {
    id: u64,
    name: String,
    /// The version asked for; None for a deletion's `delete`, or an open without one.
    version: Option<f64>,
    delete: bool,
    request: Rc<Request>,
    asked: bool,
    blocked: bool,
}

thread_local! {
    static LIVE: RefCell<Vec<Rc<Transaction>>> = const { RefCell::new(Vec::new()) };
    static OPENING: RefCell<Vec<Opening>> = const { RefCell::new(Vec::new()) };
    /// This thread's open connections, to tell of a version change.
    static CONNECTIONS: RefCell<Vec<std::rc::Weak<Database>>> = const { RefCell::new(Vec::new()) };
}

/// A transaction or an open request is under way on this thread.
pub fn pending() -> bool {
    LIVE.with(|l| !l.borrow().is_empty()) || OPENING.with(|o| !o.borrow().is_empty())
}

/// One of them has something to do now (the rest wait for another thread or connection, which rings).
pub fn due() -> bool {
    LIVE.with(|l| l.borrow().iter().any(|t| t.over.get().is_some() || with_db(&t.db.name, |db| db.may_run(t.id))))
        || OPENING.with(|o| o.borrow().iter().any(|o| can_open(o)))
        || version_change().is_some()
}

fn can_open(o: &Opening) -> bool {
    with_db(&o.name, |db| {
        let first = db.waiting.front().is_some_and(|w| w.0 == o.id);
        // Once the others were asked to close, the request waits for them (after its `blocked` event).
        first && (db.open.is_empty() || !o.asked || !(o.blocked || db.open.iter().any(|c| c.asked.is_some())))
    })
}

/// A connection of this thread that a version change elsewhere waits for, with the versions, once.
fn version_change() -> Option<(Rc<Database>, f64, Option<f64>)> {
    let mine: Vec<Rc<Database>> = CONNECTIONS.with(|c| {
        c.borrow_mut().retain(|d| d.upgrade().is_some_and(|d| !d.closed.get()));
        c.borrow().iter().filter_map(std::rc::Weak::upgrade).collect()
    });
    mine.into_iter().find_map(|d| with_db(&d.name, |db| db.open.iter().find(|o| o.id == d.id).and_then(|o| o.asked)).map(|(old, new)| (d, old, new)))
}

/// Fires an event at `targets` in turn (the request, its transaction, its database). Err when a handler threw.
fn fire(kind: &str, target: Value, targets: &[&Handlers], versions: Option<(f64, Option<f64>)>) -> Result<bool, ()> {
    values::retain_value(&target);
    let e = Rc::new(Event {
        face: Face::default(),
        kind: kind.to_string(),
        target,
        old: versions.map(|v| v.0),
        new: versions.and_then(|v| v.1),
        bubbles: targets.len() > 1,
        stopped: Cell::new(false),
        prevented: Cell::new(false),
    });
    let mut threw = false;
    'all: for t in targets {
        for h in t.of(kind) {
            let event = e.face.value(|| Obj::Event(e.clone()));
            crate::abi::closure_retain(h);
            threw = crate::abi::call_closure(h, std::slice::from_ref(&event)).is_err();
            crate::abi::closure_release(h);
            if threw {
                break 'all;
            }
        }
        if e.stopped.get() {
            break;
        }
    }
    if threw { Err(()) } else { Ok(e.prevented.get()) }
}

/// One task of this thread's, if one is due: an event, with the program's reactions to it run before the next. True
/// when a handler threw (the exception stays pending and the loop reports it).
pub fn run() -> bool {
    if !pending() && CONNECTIONS.with(|c| c.borrow().is_empty()) {
        return false;
    }
    let _op = objects::Op::enter();
    if let Some((d, old, new)) = version_change() {
        with_db(&d.name, |db| {
            if let Some(o) = db.open.iter_mut().find(|o| o.id == d.id) {
                o.asked = None;
            }
            db.ring();
        });
        return fire("versionchange", d.value(), &[&d.handlers], Some((old, new))).is_err();
    }
    let ready = LIVE.with(|l| l.borrow().iter().find(|t| t.over.get().is_some() || with_db(&t.db.name, |db| db.may_run(t.id))).cloned());
    if let Some(t) = ready {
        return step(&t);
    }
    let opening = OPENING.with(|o| {
        let mut o = o.borrow_mut();
        let at = o.iter().position(can_open)?;
        Some(o.remove(at))
    });
    opening.is_some_and(open_step)
}

fn step(t: &Rc<Transaction>) -> bool {
    if let Some(event) = t.over.take() {
        return finish(t, event);
    }
    let Some((request, work)) = t.queue.borrow_mut().pop_front() else {
        t.commit();
        return false;
    };
    let answer = work(t, &request);
    let failed = match answer {
        Ok(a) => {
            request.settle(a);
            None
        }
        Err((name, message)) => {
            request.settle(Answer::Error(name.into(), message.clone()));
            Some((name.to_string(), message))
        }
    };
    let fired = match &failed {
        None => fire("success", request.value(), &[&request.handlers], None),
        Some(_) => fire("error", request.value(), &[&request.handlers, &t.handlers, &t.db.handlers], None),
    };
    // A cursor that moved on answers through this request again.
    if !t.queue.borrow().iter().any(|(r, _)| Rc::ptr_eq(r, &request)) && !matches!(*request.answer.borrow(), Answer::Cursor(_)) {
        request.handlers.clear();
    }
    match fired {
        Ok(prevented) => {
            if let Some(e) = failed.filter(|_| !prevented) {
                t.abort(Some(e));
            }
            false
        }
        Err(()) => {
            t.abort(Some(("AbortError".into(), "Uncaught exception in event handler.".into())));
            true
        }
    }
}

/// The transaction is over: its scope is free, `complete` or `abort` fires, then an open request's answer.
fn finish(t: &Rc<Transaction>, event: &'static str) -> bool {
    LIVE.with(|l| l.borrow_mut().retain(|o| !Rc::ptr_eq(o, t)));
    with_db(&t.db.name, |db| {
        db.claims.retain(|c| c.id != t.id);
        db.ring();
    });
    let mut threw = fire(event, t.value(), &[&t.handlers, &t.db.handlers][..if event == "abort" { 2 } else { 1 }], None).is_err();
    t.handlers.clear();
    t.sources.take();
    for r in t.cursors.take() {
        r.handlers.clear();
        // The request keeps its last answer for the program, a cursor over a finished transaction excepted.
        if matches!(*r.answer.borrow(), Answer::Cursor(_)) {
            r.settle(Answer::Value(Cloned::Null));
        }
    }
    t.db.upgrade.take();
    if let Some(request) = t.opening.take() {
        request.tx.take();
        with_db(&t.db.name, |db| {
            db.waiting.pop_front();
            db.ring();
        });
        if event == "abort" || t.db.closed.get() {
            t.db.close();
            request.settle(Answer::Error("AbortError".into(), "Version change transaction was aborted in upgradeneeded event handler.".into()));
            threw |= !threw && fire("error", request.value(), &[&request.handlers], None).is_err();
        } else {
            threw |= !threw && fire("success", request.value(), &[&request.handlers], None).is_err();
        }
        request.handlers.clear();
    }
    threw
}

fn open_step(mut o: Opening) -> bool {
    let (old, others) = with_db(&o.name, |db| (db.data.version, db.open.len()));
    let version = if o.delete { None } else { Some(o.version.unwrap_or(if old > 0.0 { old } else { 1.0 })) };
    let done = |o: &Opening| {
        with_db(&o.name, |db| {
            db.waiting.pop_front();
            db.ring();
        })
    };
    if version.is_some_and(|v| v < old) {
        done(&o);
        o.request.settle(Answer::Error("VersionError".into(), format!("The requested version ({}) is less than the existing version ({old}).", version.unwrap_or(0.0))));
        let threw = fire("error", o.request.value(), &[&o.request.handlers], None).is_err();
        o.request.handlers.clear();
        return threw;
    }
    if version != Some(old) && others > 0 {
        // Every open connection hears of the change; those still open after that block it.
        let blocked = o.asked;
        if !blocked {
            with_db(&o.name, |db| {
                db.open.iter_mut().for_each(|c| c.asked = Some((old, version)));
                db.ring();
            });
        }
        (o.asked, o.blocked) = (true, blocked);
        let request = o.request.clone();
        OPENING.with(|all| all.borrow_mut().insert(0, o));
        return blocked && fire("blocked", request.value(), &[&request.handlers], Some((old, version))).is_err();
    }
    let Some(version) = version else {
        with_db(&o.name, |db| db.data = Data::default());
        if let Some(file) = file_of(&o.name) {
            let _ = std::fs::remove_file(file);
        }
        done(&o);
        o.request.settle(Answer::Value(Cloned::Undefined));
        let threw = fire("success", o.request.value(), &[&o.request.handlers], Some((old, None))).is_err();
        o.request.handlers.clear();
        return threw;
    };
    let db = Rc::new(Database { face: Face::default(), handlers: Handlers::default(), id: next_id(), name: o.name.clone(), version: Cell::new(version), closed: Cell::new(false), upgrade: RefCell::new(None) });
    with_db(&o.name, |s| s.open.push(Open { id: db.id, doorbell: Doorbell::here(), asked: None }));
    CONNECTIONS.with(|c| c.borrow_mut().push(Rc::downgrade(&db)));
    o.request.settle(Answer::Database(db.clone()));
    if version == old {
        done(&o);
        let threw = fire("success", o.request.value(), &[&o.request.handlers], None).is_err();
        o.request.handlers.clear();
        return threw;
    }
    let tx = begin(&db, Vec::new(), "versionchange");
    *tx.before.borrow_mut() = Some(with_db(&o.name, |s| {
        let before = s.data.clone();
        s.data.version = version;
        before
    }));
    *tx.opening.borrow_mut() = Some(o.request.clone());
    *o.request.tx.borrow_mut() = Some(tx.clone());
    *db.upgrade.borrow_mut() = Some(tx.clone());
    let threw = fire("upgradeneeded", o.request.value(), &[&o.request.handlers], Some((old, Some(version)))).is_err();
    if threw {
        tx.abort(Some(("AbortError".into(), "Uncaught exception in event handler.".into())));
    }
    threw
}

fn begin(db: &Rc<Database>, scope: Vec<String>, mode: &'static str) -> Rc<Transaction> {
    let t = Rc::new(Transaction {
        face: Face::default(),
        handlers: Handlers::default(),
        id: next_id(),
        db: db.clone(),
        scope: scope.clone(),
        mode,
        state: Cell::new(State::Live),
        before: RefCell::new(None),
        queue: RefCell::new(VecDeque::new()),
        sources: RefCell::new(Vec::new()),
        cursors: RefCell::new(Vec::new()),
        error: RefCell::new(None),
        over: Cell::new(None),
        opening: RefCell::new(None),
    });
    with_db(&db.name, |s| s.claims.push(Claim { id: t.id, scope, write: mode != "readonly", doorbell: Doorbell::here() }));
    LIVE.with(|l| l.borrow_mut().push(t.clone()));
    t
}

// ── the program's calls ────────────────────────────────────────────────

fn dom_error(name: &str, message: &str) -> String {
    crate::abi::throw(values::new_error(name, message))
}

fn failed(what: &str, (name, message): Failed) -> String {
    dom_error(name, &format!("Failed to execute {what}: {message}"))
}

fn key_arg(v: &Value, what: &str) -> Result<Key, String> {
    clone_out(v).ok().as_ref().and_then(Key::of).ok_or_else(|| failed(what, ("DataError", "The parameter is not a valid key.".into())))
}

/// A query argument: a key, an IDBKeyRange, or everything when left out.
fn range_arg(v: Option<&Value>, what: &str) -> Result<Range, String> {
    match v {
        None | Some(Value::Undefined | Value::Null) => Ok(Range::default()),
        Some(Value::Object(r)) if let Some(Obj::Range(k)) = objects::idb_of(*r) => Ok(k.0.clone()),
        Some(v) => Ok(Range::only(key_arg(v, what)?)),
    }
}

fn names(list: impl IntoIterator<Item = String>) -> Value {
    Value::Object(objects::new_idb(Obj::Names(Rc::new(list.into_iter().collect()))))
}

fn name_list(v: &Value) -> Vec<String> {
    let mut all = match v {
        Value::Object(r) if let Some(Obj::Names(n)) = objects::idb_of(*r) => n.to_vec(),
        Value::Object(r) if values::is_array(*r) => match clone_out(v) {
            Ok(Cloned::Array(items)) => items.into_iter().map(|c| if let Cloned::Str(s) = c { s } else { String::new() }).collect(),
            _ => Vec::new(),
        },
        v => vec![objects::to_display(v)],
    };
    all.sort();
    all.dedup();
    all
}

fn option(v: Option<&Value>, name: &str) -> Value {
    match v {
        Some(Value::Object(r)) => objects::get(*r, name).unwrap_or(Value::Undefined),
        _ => Value::Undefined,
    }
}

fn truthy(v: &Value) -> bool {
    matches!(v, Value::Bool(true)) || matches!(v, Value::Number(n) if *n != 0.0) || matches!(v, Value::Str(s) if !s.is_empty())
}

const STORE_METHODS: &[&str] = &["get", "getKey", "getAll", "getAllKeys", "count", "openCursor", "openKeyCursor", "put", "add", "delete", "clear", "index", "createIndex", "deleteIndex"];
const TARGET_METHODS: &[&str] = &["addEventListener", "removeEventListener"];

pub fn has_method(o: &Obj, name: &str) -> bool {
    match o {
        Obj::Factory => matches!(name, "open" | "deleteDatabase" | "databases" | "cmp"),
        Obj::Request(_) => TARGET_METHODS.contains(&name),
        Obj::Database(_) => TARGET_METHODS.contains(&name) || matches!(name, "close" | "transaction" | "createObjectStore" | "deleteObjectStore"),
        Obj::Transaction(_) => TARGET_METHODS.contains(&name) || matches!(name, "objectStore" | "abort" | "commit"),
        Obj::Source(s) => STORE_METHODS[..if s.index.is_some() { 7 } else { STORE_METHODS.len() }].contains(&name),
        Obj::Cursor(_) => matches!(name, "continue" | "continuePrimaryKey" | "advance" | "update" | "delete"),
        Obj::Range(_) => name == "includes",
        Obj::Event(_) => matches!(name, "preventDefault" | "stopPropagation" | "stopImmediatePropagation"),
        Obj::Names(_) => matches!(name, "contains" | "item"),
    }
}

/// The interfaces an object is an instance of, its own first.
pub fn interfaces(o: &Obj) -> &'static [&'static str] {
    match o {
        Obj::Factory => &["IDBFactory"],
        Obj::Request(r) if r.open => &["IDBOpenDBRequest", "IDBRequest", "EventTarget"],
        Obj::Request(_) => &["IDBRequest", "EventTarget"],
        Obj::Database(_) => &["IDBDatabase", "EventTarget"],
        Obj::Transaction(_) => &["IDBTransaction", "EventTarget"],
        Obj::Source(s) if s.index.is_some() => &["IDBIndex"],
        Obj::Source(_) => &["IDBObjectStore"],
        Obj::Cursor(c) if c.with_value => &["IDBCursorWithValue", "IDBCursor"],
        Obj::Cursor(_) => &["IDBCursor"],
        Obj::Range(_) => &["IDBKeyRange"],
        Obj::Event(_) => &["IDBVersionChangeEvent", "Event"],
        Obj::Names(_) => &["DOMStringList"],
    }
}

/// The interface objects the program can read as globals.
pub const INTERFACES: &[&str] = &["IDBFactory", "IDBOpenDBRequest", "IDBRequest", "IDBDatabase", "IDBTransaction", "IDBIndex", "IDBObjectStore", "IDBCursorWithValue", "IDBCursor", "IDBKeyRange", "IDBVersionChangeEvent"];

/// The program let go of an object: the state it showed may be shown by another later.
pub fn freed(o: &Obj) {
    match o {
        Obj::Request(x) => x.face.0.set(0),
        Obj::Database(x) => x.face.0.set(0),
        Obj::Transaction(x) => x.face.0.set(0),
        Obj::Source(x) => x.face.0.set(0),
        Obj::Cursor(x) => x.face.0.set(0),
        Obj::Event(x) => x.face.0.set(0),
        Obj::Factory | Obj::Range(_) | Obj::Names(_) => {}
    }
}

pub fn get(o: &Obj, name: &str) -> Result<Option<Value>, String> {
    let error = |e: &Option<(String, String)>| e.as_ref().map_or(Value::Null, |(n, m)| values::new_error(n, m));
    Ok(Some(match (o, name) {
        (Obj::Request(r), "readyState") => Value::Str(if matches!(*r.answer.borrow(), Answer::Pending) { "pending" } else { "done" }.into()),
        (Obj::Request(r), "result" | "error") if matches!(*r.answer.borrow(), Answer::Pending) => {
            return Err(dom_error("InvalidStateError", &format!("Failed to read the '{name}' property from 'IDBRequest': The request has not finished.")));
        }
        (Obj::Request(r), "result") => r.result(),
        (Obj::Request(r), "error") => match &*r.answer.borrow() {
            Answer::Error(n, m) => values::new_error(n, m),
            _ => Value::Null,
        },
        (Obj::Request(r), "source") => r.source.as_ref().map_or(Value::Null, Source::value),
        (Obj::Request(r), "transaction") => r.tx.borrow().as_ref().map_or(Value::Null, Transaction::value),
        (Obj::Request(r), n) if n.starts_with("on") => r.handlers.get(n),
        (Obj::Database(d), "name") => Value::Str(d.name.clone()),
        (Obj::Database(d), "version") => Value::Number(d.version.get()),
        (Obj::Database(d), "objectStoreNames") => names(with_db(&d.name, |db| db.data.stores.keys().cloned().collect::<Vec<_>>())),
        (Obj::Database(d), n) if n.starts_with("on") => d.handlers.get(n),
        (Obj::Transaction(t), "mode") => Value::Str(t.mode.into()),
        (Obj::Transaction(t), "db") => t.db.value(),
        (Obj::Transaction(_), "durability") => Value::Str("default".into()),
        (Obj::Transaction(t), "error") => error(&t.error.borrow()),
        (Obj::Transaction(t), "objectStoreNames") if t.mode == "versionchange" => return get(&Obj::Database(t.db.clone()), name),
        (Obj::Transaction(t), "objectStoreNames") => names(t.scope.iter().cloned()),
        (Obj::Transaction(t), n) if n.starts_with("on") => t.handlers.get(n),
        (Obj::Source(s), "name") => Value::Str(s.index.clone().unwrap_or_else(|| s.store.clone())),
        (Obj::Source(s), "objectStore") if s.index.is_some() => source(&s.tx, &s.store, None).value(),
        (Obj::Source(s), "transaction") if s.index.is_none() => s.tx.value(),
        (Obj::Source(s), _) => {
            let read = s.tx.read(&s.store, |store| {
                Some(match (s.index.as_ref().map(|i| store.indexes.get(i)), name) {
                    (None, "keyPath") => store.path.value(),
                    (None, "autoIncrement") => Value::Bool(store.auto),
                    (None, "indexNames") => names(store.indexes.keys().cloned()),
                    (Some(Some(i)), "keyPath") => i.path.value(),
                    (Some(Some(i)), "unique") => Value::Bool(i.unique),
                    (Some(Some(i)), "multiEntry") => Value::Bool(i.multi),
                    _ => return None,
                })
            });
            return Ok(read.ok().flatten());
        }
        (Obj::Cursor(c), "key") => c.at.borrow().as_ref().map_or(Value::Undefined, |(k, _)| clone_in(&k.cloned())),
        (Obj::Cursor(c), "primaryKey") => c.at.borrow().as_ref().map_or(Value::Undefined, |(_, k)| clone_in(&k.cloned())),
        (Obj::Cursor(c), "value") if c.with_value => c.value.borrow().clone().unwrap_or(Value::Undefined),
        (Obj::Cursor(c), "source") => c.source.value(),
        (Obj::Cursor(c), "request") => c.request.value(),
        (Obj::Cursor(c), "direction") => Value::Str(format!("{}{}", if c.reverse { "prev" } else { "next" }, if c.unique { "unique" } else { "" })),
        (Obj::Range(r), "lower") => r.0.lower.as_ref().map_or(Value::Undefined, |(k, _)| clone_in(&k.cloned())),
        (Obj::Range(r), "upper") => r.0.upper.as_ref().map_or(Value::Undefined, |(k, _)| clone_in(&k.cloned())),
        (Obj::Range(r), "lowerOpen") => Value::Bool(r.0.lower.as_ref().is_none_or(|l| l.1)),
        (Obj::Range(r), "upperOpen") => Value::Bool(r.0.upper.as_ref().is_none_or(|u| u.1)),
        (Obj::Event(e), "type") => Value::Str(e.kind.clone()),
        (Obj::Event(e), "target" | "currentTarget") => e.target.clone(),
        (Obj::Event(e), "oldVersion") if e.old.is_some() => Value::Number(e.old.unwrap_or(0.0)),
        (Obj::Event(e), "newVersion") if e.old.is_some() => e.new.map_or(Value::Null, Value::Number),
        (Obj::Event(e), "bubbles" | "cancelable") => Value::Bool(e.bubbles),
        (Obj::Event(e), "defaultPrevented") => Value::Bool(e.prevented.get()),
        (Obj::Names(n), "length") => Value::Number(n.len() as f64),
        (Obj::Names(n), i) if let Ok(i) = i.parse::<usize>() => n.get(i).map_or(Value::Undefined, |s| Value::Str(s.clone())),
        _ => return Ok(None),
    }))
}

pub fn set(o: &Obj, name: &str, v: &Value) -> Result<(), String> {
    match o {
        Obj::Request(r) if name.starts_with("on") => r.handlers.set(name, v),
        Obj::Database(d) if name.starts_with("on") => d.handlers.set(name, v),
        Obj::Transaction(t) if name.starts_with("on") => t.handlers.set(name, v),
        _ => return Err(format!("cannot set '{name}' on an {}", interfaces(o)[0])),
    }
    Ok(())
}

/// A transaction's one object for a store or an index.
fn source(tx: &Rc<Transaction>, store: &str, index: Option<&str>) -> Rc<Source> {
    if let Some(s) = tx.sources.borrow().iter().find(|s| s.store == store && s.index.as_deref() == index) {
        return s.clone();
    }
    let s = Rc::new(Source { face: Face::default(), tx: tx.clone(), store: store.into(), index: index.map(String::from) });
    if tx.state.get() == State::Live {
        tx.sources.borrow_mut().push(s.clone());
    }
    s
}

/// Queues a request on the source's transaction.
fn ask(s: &Rc<Source>, what: &str, work: impl FnOnce(&Rc<Transaction>, &Rc<Request>) -> Result<Answer, Failed> + 'static) -> Result<Value, String> {
    if s.tx.state.get() == State::Done {
        return Err(failed(what, ("TransactionInactiveError", "The transaction has finished.".into())));
    }
    let r = Request::new(Some(s.clone()), Some(s.tx.clone()));
    s.tx.queue.borrow_mut().push_back((r.clone(), Box::new(work)));
    Ok(r.value())
}

pub fn call(o: &Obj, name: &str, args: &[Value]) -> Result<Value, String> {
    let arg = |i: usize| args.get(i).cloned().unwrap_or(Value::Undefined);
    let what = format!("'{name}' on '{}'", interfaces(o)[0]);
    let refuse = |error: &'static str, message: String| Err(failed(&what, (error, message)));
    let listen = |h: &Handlers| {
        h.listen(name == "addEventListener", args);
        Ok(Value::Undefined)
    };
    match o {
        Obj::Factory => match name {
            "open" | "deleteDatabase" => {
                let version = match args.get(1) {
                    Some(v) if name == "open" && !matches!(v, Value::Undefined) => match values::to_number(v) {
                        n if n >= 1.0 && n <= 9007199254740991.0 => Some(n.floor()),
                        _ => return Err(crate::abi::throw(values::new_error("TypeError", &format!("Failed to execute {what}: The version provided must not be 0 or negative.")))),
                    },
                    _ => None,
                };
                let (id, db) = (next_id(), objects::to_display(&arg(0)));
                with_db(&db, |s| s.waiting.push_back((id, Doorbell::here())));
                let request = Request::new(None, None);
                OPENING.with(|o| o.borrow_mut().push(Opening { id, name: db, version, delete: name == "deleteDatabase", request: request.clone(), asked: false, blocked: false }));
                Ok(request.value())
            }
            "databases" => {
                let files = folder().and_then(|d| std::fs::read_dir(d).ok()).into_iter().flatten().flatten().filter_map(|e| name_of(&e.path()));
                let mut all: BTreeSet<String> = files.collect();
                all.extend(DATABASES.lock().unwrap_or_else(|e| e.into_inner()).keys().cloned());
                let known = all.into_iter().filter_map(|n| {
                    let version = with_db(&n, |db| db.data.version);
                    (version > 0.0).then(|| Cloned::Object(vec![("name".into(), Cloned::Str(n)), ("version".into(), Cloned::Number(version))]))
                });
                Ok(crate::modules::resolved(clone_in(&Cloned::Array(known.collect()))))
            }
            _ => Ok(Value::Number(f64::from(key_arg(&arg(0), &what)?.cmp(&key_arg(&arg(1), &what)?) as i8))),
        },
        Obj::Request(r) => listen(&r.handlers),
        Obj::Database(d) => match name {
            "close" => {
                d.close();
                Ok(Value::Undefined)
            }
            "transaction" => {
                if d.closed.get() || d.upgrade.borrow().is_some() {
                    return refuse("InvalidStateError", if d.closed.get() { "The database connection is closing." } else { "A version change transaction is running." }.into());
                }
                let scope = name_list(&arg(0));
                if scope.is_empty() {
                    return refuse("InvalidAccessError", "The storeNames parameter was empty.".into());
                }
                if !with_db(&d.name, |db| scope.iter().all(|s| db.data.stores.contains_key(s))) {
                    return refuse("NotFoundError", "One of the specified object stores was not found.".into());
                }
                let mode = match arg(1) {
                    Value::Undefined => "readonly",
                    v => match objects::to_display(&v).as_str() {
                        "readonly" => "readonly",
                        "readwrite" => "readwrite",
                        other => return Err(crate::abi::throw(values::new_error("TypeError", &format!("Failed to execute {what}: The provided value '{other}' is not a valid enum value of type IDBTransactionMode.")))),
                    },
                };
                Ok(begin(d, scope, mode).value())
            }
            "createObjectStore" | "deleteObjectStore" => {
                let Some(tx) = d.upgrade.borrow().clone().filter(|t| t.state.get() == State::Live) else {
                    return refuse("InvalidStateError", "The database is not running a version change transaction.".into());
                };
                let store = objects::to_display(&arg(0));
                let exists = with_db(&d.name, |db| db.data.stores.contains_key(&store));
                if name == "deleteObjectStore" {
                    if !exists {
                        return refuse("NotFoundError", "The specified object store was not found.".into());
                    }
                    with_db(&d.name, |db| db.data.stores.remove(&store));
                    tx.sources.borrow_mut().retain(|s| s.store != store);
                    return Ok(Value::Undefined);
                }
                if exists {
                    return refuse("ConstraintError", format!("An object store with the specified name '{store}' already exists."));
                }
                let new = Store { path: Path::of(&option(args.get(1), "keyPath")), auto: truthy(&option(args.get(1), "autoIncrement")), next: 1.0, rows: BTreeMap::new(), indexes: BTreeMap::new() };
                with_db(&d.name, |db| db.data.stores.insert(store.clone(), Arc::new(new)));
                Ok(source(&tx, &store, None).value())
            }
            _ => listen(&d.handlers),
        },
        Obj::Transaction(t) => match name {
            "objectStore" => {
                let store = objects::to_display(&arg(0));
                if t.state.get() == State::Done {
                    return refuse("InvalidStateError", "The transaction has finished.".into());
                }
                let there = with_db(&t.db.name, |db| db.data.stores.contains_key(&store));
                if !there || !(t.mode == "versionchange" || t.scope.contains(&store)) {
                    return refuse("NotFoundError", "The specified object store was not found.".into());
                }
                Ok(source(t, &store, None).value())
            }
            "abort" | "commit" => {
                if t.state.get() == State::Done {
                    return refuse("InvalidStateError", "The transaction has finished.".into());
                }
                // commit() only says that no more requests come: the transaction completes after those it has.
                if name == "abort" {
                    t.abort(None);
                }
                Ok(Value::Undefined)
            }
            _ => listen(&t.handlers),
        },
        Obj::Source(s) => source_call(s, name, args, &what),
        Obj::Cursor(c) => {
            let request = c.request.clone();
            let Some(at) = c.at.borrow().clone() else {
                return refuse("InvalidStateError", "The cursor is being iterated or has iterated past its end.".into());
            };
            if matches!(name, "update" | "delete") {
                if c.source.tx.mode == "readonly" {
                    return refuse("ReadOnlyError", "The record may not be changed inside a read-only transaction.".into());
                }
                let store = c.source.store.clone();
                let v = if name == "update" { Some(clone_out(&arg(0))?) } else { None };
                return ask(&c.source, &what, move |t, _| {
                    t.change(&store, |s| match v {
                        Some(v) => s.put(Some(at.1), v, false).map(|k| Answer::Value(k.cloned())),
                        None => {
                            s.remove(&at.1);
                            Ok(Answer::Value(Cloned::Undefined))
                        }
                    })?
                });
            }
            let steps = if name == "advance" { values::to_number(&arg(0)).max(1.0) as usize } else { 1 };
            let to = match arg(0) {
                Value::Undefined => None,
                _ if name == "advance" => None,
                v => Some((key_arg(&v, &what)?, if name == "continuePrimaryKey" { Some(key_arg(&arg(1), &what)?) } else { None })),
            };
            let tx = c.source.tx.clone();
            if tx.state.get() == State::Done {
                return refuse("TransactionInactiveError", "The transaction has finished.".into());
            }
            if tx.queue.borrow().iter().any(|(r, _)| Rc::ptr_eq(r, &request)) {
                return refuse("InvalidStateError", "The cursor is being iterated or has iterated past its end.".into());
            }
            let cursor = c.clone();
            tx.queue.borrow_mut().push_back((request, Box::new(move |t, _| cursor.advance(t, steps, to))));
            Ok(Value::Undefined)
        }
        Obj::Range(r) => Ok(Value::Bool(r.0.has(&key_arg(&arg(0), &what)?))),
        Obj::Event(e) => {
            match name {
                "preventDefault" => e.prevented.set(e.bubbles),
                _ => e.stopped.set(true),
            }
            Ok(Value::Undefined)
        }
        Obj::Names(n) => Ok(match name {
            "contains" => Value::Bool(n.contains(&objects::to_display(&arg(0)))),
            _ => n.get(values::to_number(&arg(0)) as usize).map_or(Value::Null, |s| Value::Str(s.clone())),
        }),
    }
}

fn source_call(s: &Rc<Source>, name: &str, args: &[Value], what: &str) -> Result<Value, String> {
    let arg = |i: usize| args.get(i).cloned().unwrap_or(Value::Undefined);
    let refuse = |error: &'static str, message: &str| Err(failed(what, (error, message.into())));
    let (store, index) = (s.store.clone(), s.index.clone());
    if matches!(name, "put" | "add" | "delete" | "clear") && s.tx.mode == "readonly" {
        return refuse("ReadOnlyError", "The transaction is read-only.");
    }
    if matches!(name, "createIndex" | "deleteIndex") && s.tx.mode != "versionchange" {
        return refuse("InvalidStateError", "The database is not running a version change transaction.");
    }
    match name {
        "put" | "add" => {
            let v = clone_out(&arg(0))?;
            let (path, auto) = s.tx.read(&store, |s| (s.path.clone(), s.auto)).map_err(|e| failed(what, e))?;
            let key = match (&path, args.get(1)) {
                (Path::None, None | Some(Value::Undefined)) if auto => None,
                (Path::None, None | Some(Value::Undefined)) => return refuse("DataError", "The object store uses out-of-line keys and has no key generator and the key parameter was not provided."),
                (Path::None, Some(k)) => Some(key_arg(k, what)?),
                (_, Some(k)) if !matches!(k, Value::Undefined) => return refuse("DataError", "The object store uses in-line keys and the key parameter was provided."),
                (path, _) => match path.read(&v) {
                    Some(c) => Some(Key::of(&c).ok_or_else(|| failed(what, ("DataError", "Evaluating the object store's key path yielded a value that is not a valid key.".into())))?),
                    None if auto && matches!(v, Cloned::Object(_)) => None,
                    None => return refuse("DataError", "Evaluating the object store's key path did not yield a value."),
                },
            };
            let add = name == "add";
            ask(s, what, move |t, _| t.change(&store, |s| s.put(key, v, add))?.map(|k| Answer::Value(k.cloned())))
        }
        "delete" => {
            if matches!(arg(0), Value::Undefined | Value::Null) {
                return refuse("DataError", "No key or key range specified.");
            }
            let range = range_arg(args.first(), what)?;
            ask(s, what, move |t, _| {
                t.change(&store, |s| s.entries(None, &range).iter().for_each(|(k, _)| s.remove(k)))?;
                Ok(Answer::Value(Cloned::Undefined))
            })
        }
        "clear" => ask(s, what, move |t, _| {
            t.change(&store, |s| {
                s.rows.clear();
                s.indexes.values_mut().for_each(|i| i.rows.clear());
            })?;
            Ok(Answer::Value(Cloned::Undefined))
        }),
        "get" | "getKey" => {
            if matches!(arg(0), Value::Undefined | Value::Null) {
                return refuse("DataError", "No key or key range specified.");
            }
            let (range, value) = (range_arg(args.first(), what)?, name == "get");
            ask(s, what, move |t, _| {
                t.read(&store, |s| {
                    let row = s.rows_in(index.as_deref(), &range, false, None).next();
                    Answer::Value(match row {
                        Some((_, k)) if value => s.rows.get(k).map_or(Cloned::Undefined, |v| (**v).clone()),
                        Some((_, k)) => k.cloned(),
                        None => Cloned::Undefined,
                    })
                })
            })
        }
        "getAll" | "getAllKeys" | "count" => {
            let (range, name) = (range_arg(args.first(), what)?, name.to_string());
            let limit = match arg(1) {
                Value::Number(n) if n >= 1.0 => n as usize,
                _ => usize::MAX,
            };
            ask(s, what, move |t, _| {
                t.read(&store, |s| {
                    let rows = s.entries(index.as_deref(), &range);
                    Answer::Value(match name.as_str() {
                        "count" => Cloned::Number(rows.len() as f64),
                        "getAllKeys" => Cloned::Array(rows.iter().take(limit).map(|(_, k)| k.cloned()).collect()),
                        _ => Cloned::Array(rows.iter().take(limit).filter_map(|(_, k)| s.rows.get(k)).map(|v| (**v).clone()).collect()),
                    })
                })
            })
        }
        "openCursor" | "openKeyCursor" => {
            let (range, from, with_value) = (range_arg(args.first(), what)?, s.clone(), name == "openCursor");
            let direction = match arg(1) {
                Value::Undefined => "next".to_string(),
                v => objects::to_display(&v),
            };
            if !matches!(direction.as_str(), "next" | "nextunique" | "prev" | "prevunique") {
                return Err(crate::abi::throw(values::new_error("TypeError", &format!("Failed to execute {what}: The provided value '{direction}' is not a valid enum value of type IDBCursorDirection."))));
            }
            ask(s, what, move |t, request| {
                let cursor = Rc::new(Cursor {
                    face: Face::default(),
                    source: from,
                    request: request.clone(),
                    range,
                    reverse: direction.starts_with("prev"),
                    unique: direction.ends_with("unique"),
                    with_value,
                    at: RefCell::new(None),
                    value: RefCell::new(None),
                });
                t.cursors.borrow_mut().push(request.clone());
                cursor.advance(t, 1, None)
            })
        }
        "index" => {
            let name = objects::to_display(&arg(0));
            if !s.tx.read(&store, |s| s.indexes.contains_key(&name)).map_err(|e| failed(what, e))? {
                return refuse("NotFoundError", "The specified index was not found.");
            }
            Ok(source(&s.tx, &store, Some(&name)).value())
        }
        "deleteIndex" => {
            let name = objects::to_display(&arg(0));
            match s.tx.change(&store, |s| s.indexes.remove(&name)).map_err(|e| failed(what, e))? {
                Some(_) => Ok(Value::Undefined),
                None => refuse("NotFoundError", "The specified index was not found."),
            }
        }
        _ => {
            let name = objects::to_display(&arg(0));
            let mut new = Index { path: Path::of(&arg(1)), unique: truthy(&option(args.get(2), "unique")), multi: truthy(&option(args.get(2), "multiEntry")), rows: BTreeSet::new() };
            let made = s.tx.change(&store, |s| {
                if s.indexes.contains_key(&name) {
                    return Err("ConstraintError");
                }
                for (k, v) in &s.rows {
                    for i in new.keys_of(v) {
                        if new.unique && new.has(&i, None) {
                            return Err("AbortError");
                        }
                        new.rows.insert((i, k.clone()));
                    }
                }
                s.indexes.insert(name.clone(), new);
                Ok(())
            });
            match made.map_err(|e| failed(what, e))? {
                Ok(()) => Ok(source(&s.tx, &store, Some(&name)).value()),
                // Rows that are not unique abort the version change (the index object is still handed back).
                Err("AbortError") => {
                    s.tx.abort(Some(("ConstraintError".into(), format!("Unable to add key to index '{name}': at least one key does not satisfy the uniqueness requirements."))));
                    Ok(source(&s.tx, &store, Some(&name)).value())
                }
                Err(_) => refuse("ConstraintError", "An index with the specified name already exists."),
            }
        }
    }
}

/// `IDBKeyRange.only`, `bound`, `lowerBound`, `upperBound`.
pub fn range_call(name: &str, args: &[Value]) -> Result<Value, String> {
    let what = format!("'{name}' on 'IDBKeyRange'");
    let key = |i: usize| key_arg(args.get(i).unwrap_or(&Value::Undefined), &what);
    let open = |i: usize| args.get(i).is_some_and(truthy);
    let range = match name {
        "only" => Range::only(key(0)?),
        "lowerBound" => Range { lower: Some((key(0)?, open(1))), upper: None },
        "upperBound" => Range { lower: None, upper: Some((key(0)?, open(1))) },
        _ => {
            let (lower, upper) = ((key(0)?, open(2)), (key(1)?, open(3)));
            if lower.0 > upper.0 || (lower.0 == upper.0 && (lower.1 || upper.1)) {
                return Err(failed(&what, ("DataError", "The lower key is greater than the upper key.".into())));
            }
            Range { lower: Some(lower), upper: Some(upper) }
        }
    };
    Ok(Value::Object(objects::new_idb(Obj::Range(Rc::new(KeyRange(range))))))
}

pub fn is_range_static(name: &str) -> bool {
    matches!(name, "only" | "bound" | "lowerBound" | "upperBound")
}
