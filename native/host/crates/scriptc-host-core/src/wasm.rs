//! WebAssembly (the `wasm` feature): the JavaScript API's `WebAssembly` namespace on wasmtime, through scriptc-wasm's
//! engine. `validate`, `compile`, `instantiate` (bytes or a Module, with imports), `compileStreaming` and
//! `instantiateStreaming` (over the host's fetch Response), `Module` (with `exports`, `imports`, `customSections`),
//! `Instance`, `Memory`, `Table`, `Global`, and `CompileError`, `LinkError` and `RuntimeError`.
//!
//! - One engine per process; one wasmtime store per thread, kept for the thread's life (wasmtime frees a store's
//!   instances with the store, and the JavaScript API lets instances share memories, tables and functions, which
//!   wasmtime allows only within one store). A program that instantiates without end grows its thread's store.
//! - Modules: a build without the `wasm-jit` feature runs only modules precompiled when the app was built
//!   (scriptc-wasm: found by the bytes' SHA-256); other valid bytes fail with a CompileError that says so.
//! - Imports call the program's functions (a compiled closure, or a host function); exports are host functions the
//!   program calls. While wasm runs an import, the operations it reaches re-enter through that import's `Caller`
//!   (ACTIVE), so wasm, the program and wasm again can nest.
//! - A memory's `buffer` is a compiled ArrayBuffer over the memory itself (the runtime's scr_host_alias_buffer): the
//!   program's typed arrays and DataViews read and write wasm memory in place, as on the web. Memories never move
//!   (scriptc-wasm's config), so a view never dangles; when a memory grows, its old buffer is detached (its views read
//!   as empty), at once for `memory.grow()` and, for wasm's own `memory.grow`, at the next crossing between wasm and
//!   the program (an import's entry, an export's return), before the program can look.
//! - Shared memories (the threads proposal: `new WebAssembly.Memory({ shared: true, maximum })`, or a module's own
//!   shared memory) are the engine's, not a store's, and grow as the web's do: the old buffer keeps its length and its
//!   views stay usable, and the next `buffer` read is the grown one. Its buffer is a compiled ArrayBuffer like any
//!   memory's, not a SharedArrayBuffer. A shared memory serves the thread that made it (postMessage does not carry one).
//! - Values: i32, f32 and f64 are numbers; i64 is a BigInt both ways (the island's SCR_HV_BIGINT), converted as the JS
//!   API does: ToBigInt64 takes a BigInt modulo 2^64, a boolean or an integer string, and a number is a TypeError.
//!   externref carries any value (null is the null reference); funcref holds
//!   exported wasm functions only (a JavaScript function in a funcref slot is a TypeError, as on the web). v128 is a
//!   TypeError, as on the web.
//! - Traps throw RuntimeError (stack exhaustion: RangeError, as V8 does) with V8's messages; an exception the
//!   program's import threw passes through wasm unchanged.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};
use std::mem::MaybeUninit;
use std::rc::Rc;

use scriptc_wasm::wasmtime::{
    self, AsContext, AsContextMut, Caller, Extern, ExternRef, ExternType, Func, FuncType, Global, GlobalType, HeapType, Instance, Memory, MemoryType, Module, Mutability, Ref,
    RefType, RootScope, SharedMemory, Store, StoreContextMut, Table, TableType, Trap, Val, ValRaw, ValType,
};

use crate::abi::{self, HostVal};
use crate::objects::{self, Value};
use crate::values::{self, to_number};

/// A WebAssembly object the host hands the program (objects.rs `Kind::Wasm`), by its id in this thread's tables.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Obj {
    Module(u32),
    Instance(u32),
    Func(u32),
    Memory(u32),
    Table(u32),
    Global(u32),
}

/// The namespace's constructors and error types, as objects.rs's builtins name them.
const CONSTRUCTORS: &[&str] = &[
    "WebAssembly.Module",
    "WebAssembly.Instance",
    "WebAssembly.Memory",
    "WebAssembly.Table",
    "WebAssembly.Global",
    "WebAssembly.CompileError",
    "WebAssembly.LinkError",
    "WebAssembly.RuntimeError",
];

/// The namespace's functions.
const FUNCTIONS: &[&str] = &["validate", "compile", "instantiate", "compileStreaming", "instantiateStreaming"];

unsafe extern "C" {
    fn scr_host_alias_buffer(data: *mut u8, len: usize, out: *mut HostVal) -> i32;
    fn scr_host_alias_buffer_detach(program: u64);
}

/// A value an externref holds: one count of it, given back (on the thread's next quiet moment) when wasm's
/// collector drops the reference.
struct Held(Value);

impl Drop for Held {
    fn drop(&mut self) {
        let v = std::mem::replace(&mut self.0, Value::Undefined);
        // At a thread's end the host's tables may be gone already: the count goes with them.
        let _ = DEFERRED.try_with(|d| d.borrow_mut().push(v));
    }
}

/// An import's failure, carried through wasm's unwinding to the export call that started it: the program's
/// exception (still pending in the program, the message empty) or a host function's error.
#[derive(Debug)]
struct Threw(String);

impl std::fmt::Display for Threw {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(if self.0.is_empty() { "the import threw" } else { &self.0 })
    }
}

impl std::error::Error for Threw {}

struct ModuleEntry {
    module: Module,
    /// The bytes it was made from (customSections reads them).
    bytes: Rc<[u8]>,
}

#[derive(Default)]
struct State {
    next: u32,
    modules: HashMap<u32, ModuleEntry>,
    /// An instance and its exports object (one count held).
    instances: HashMap<u32, (Instance, u64)>,
    /// An exported function and the name it was exported under (its `name`).
    funcs: HashMap<u32, (Func, String)>,
    memories: HashMap<u32, Mem>,
    tables: HashMap<u32, Table>,
    globals: HashMap<u32, Global>,
    /// Identity (`a === b`): a function's host object by its funcref, a memory's by its base address (memories never
    /// move). Weak: the entry goes with the object.
    func_refs: HashMap<usize, u64>,
    memory_refs: HashMap<usize, u64>,
    /// The program's functions imported into wasm, by their funcref: a table read of one answers the function itself.
    /// Held for the store's life, as the wasm function that calls it is.
    imported: HashMap<usize, Value>,
    /// The live buffer of each memory that has one: its compiled ArrayBuffer (one count held) and its byte length.
    buffers: HashMap<u32, (u64, usize)>,
}

thread_local! {
    static STORE: RefCell<Option<Store<()>>> = const { RefCell::new(None) };
    /// The import running now (a `Caller<'_, ()>`), null outside wasm: what re-entrant operations use as the store.
    static ACTIVE: Cell<*mut ()> = const { Cell::new(std::ptr::null_mut()) };
    static STATE: RefCell<State> = RefCell::new(State::default());
    /// Counts the collector gave back while wasm ran, dropped once the host is between operations.
    static DEFERRED: RefCell<Vec<Value>> = const { RefCell::new(Vec::new()) };
    /// Continuations of the streaming functions' promises (subscribe's ctx).
    static WAITING: RefCell<HashMap<usize, Box<dyn FnOnce(bool, Value)>>> = RefCell::new(HashMap::new());
    static NEXT_WAIT: Cell<usize> = const { Cell::new(1) };
    /// The fast call path's tables (below).
    static FAST: RefCell<FastState> = RefCell::new(FastState::default());
}

// ── the fast call path ───────────────────────────────────────────────────
//
// A call of an exported function whose parameters and result are numbers (i32, f32, f64, and i64 as a BigInt) goes
// from the island's vtable call (abi.rs op_call / op_call_method) straight to wasmtime's unchecked call: the arguments
// read off the wire into raw wasm values, the result written back, with no host `Value`s, no argument vector, no
// property read of the exports object and no type check (the signature was read once, when the function's object was
// made). Anything else (a string or an object argument, a reference type, several results) takes the general path.
// The same holds the other way for an import whose signature is numbers and whose function is the program's own:
// wasm's arguments go to the closure as wire values (import_func).

/// A wasm number type, as the fast path converts it.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Num {
    I32,
    I64,
    F32,
    F64,
}

/// The most parameters (or results) a fast call carries on the stack.
const FAST_ARITY: usize = 16;

/// An exported function the fast path calls: the function and its signature.
struct Fast {
    func: Func,
    params: Box<[Num]>,
    result: Option<Num>,
}

/// `ty` as the fast path's signature: numbers only, at most FAST_ARITY parameters, at most one result.
fn fast_sig(ty: &FuncType) -> Option<(Box<[Num]>, Option<Num>)> {
    let num = |t: ValType| match t {
        ValType::I32 => Some(Num::I32),
        ValType::I64 => Some(Num::I64),
        ValType::F32 => Some(Num::F32),
        ValType::F64 => Some(Num::F64),
        _ => None,
    };
    if ty.params().len() > FAST_ARITY || ty.results().len() > 1 {
        return None;
    }
    let params = ty.params().map(num).collect::<Option<Box<[Num]>>>()?;
    let result = match ty.results().next() {
        Some(t) => Some(num(t)?),
        None => None,
    };
    Some((params, result))
}

/// FxHash's mixing step: the fast path's tables hash a host reference or a short export name, where SipHash's
/// strength buys nothing.
#[derive(Default)]
struct FxHasher(u64);

impl Hasher for FxHasher {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, bytes: &[u8]) {
        let mut chunks = bytes.chunks_exact(8);
        for c in &mut chunks {
            self.write_u64(u64::from_le_bytes(c.try_into().unwrap()));
        }
        for b in chunks.remainder() {
            self.write_u64(u64::from(*b));
        }
    }
    fn write_u64(&mut self, n: u64) {
        self.0 = (self.0.rotate_left(5) ^ n).wrapping_mul(0x51_7c_c1_b7_27_22_0a_95);
    }
    fn write_u8(&mut self, n: u8) {
        self.write_u64(u64::from(n));
    }
    fn write_usize(&mut self, n: usize) {
        self.write_u64(n as u64);
    }
}

type FxMap<K, V> = HashMap<K, V, BuildHasherDefault<FxHasher>>;

#[derive(Default)]
struct FastState {
    /// Exported functions the fast path takes, by their host object.
    funcs: FxMap<u64, Rc<Fast>>,
    /// Each instance's exports object (frozen, one count held for the thread's life: its reference never names another
    /// object), its members by name: the value, and the fast call when it is one.
    exports: FxMap<u64, FxMap<Box<str>, (Value, Option<Rc<Fast>>)>>,
}

/// An argument off the wire as a number (ToNumber of a primitive), or None for a value the general path converts.
fn wire_number(v: Option<&HostVal>) -> Option<f64> {
    let Some(v) = v else { return Some(f64::NAN) };
    Some(match v.kind {
        abi::KIND_NUMBER => v.number,
        abi::KIND_BOOL => f64::from(u8::from(v.flag != 0)),
        abi::KIND_UNDEFINED => f64::NAN,
        abi::KIND_NULL => 0.0,
        _ => return None,
    })
}

/// A wire BigInt modulo 2^64 (ToBigInt64), or None for any other value (the general path converts it, or throws).
fn wire_i64(v: Option<&HostVal>) -> Option<i64> {
    let v = v?;
    if v.kind != abi::KIND_BIGINT {
        return None;
    }
    if v.flag != 0 {
        return Some(v.r#ref as i64);
    }
    // SAFETY: the island's text, borrowed for the call.
    match unsafe { abi::value_from_wire(v) } {
        Value::BigInt(b) => Some(b.wrapping_i64()),
        _ => None,
    }
}

/// An argument off the wire as the raw value of type `t`, or None for a value the general path converts.
fn wire_raw(t: Num, v: Option<&HostVal>) -> Option<ValRaw> {
    Some(match t {
        Num::I32 => ValRaw::i32(to_int32(wire_number(v)?)),
        Num::I64 => ValRaw::i64(wire_i64(v)?),
        Num::F32 => ValRaw::f32((wire_number(v)? as f32).to_bits()),
        Num::F64 => ValRaw::f64(wire_number(v)?.to_bits()),
    })
}

/// A raw value of type `t` as a wire value: a number, or a BigInt for i64.
fn wire_of(t: Num, r: &ValRaw) -> HostVal {
    let number = |n: f64| HostVal { kind: abi::KIND_NUMBER, number: n, ..HostVal::UNDEFINED };
    match t {
        Num::I32 => number(f64::from(r.get_i32())),
        Num::I64 => HostVal { kind: abi::KIND_BIGINT, flag: 1, r#ref: r.get_i64() as u64, ..HostVal::UNDEFINED },
        Num::F32 => number(f64::from(f32::from_bits(r.get_f32()))),
        Num::F64 => number(f64::from_bits(r.get_f64())),
    }
}

/// Calls `fast` with the wire arguments: Some(status), with `out` written, or None (nothing ran) when an argument is
/// not a primitive the fast path converts.
///
/// SAFETY: `argv` holds `argc` values (or is null with argc 0); `out` is writable.
unsafe fn call_fast(fast: &Fast, argc: i32, argv: *const HostVal, out: *mut HostVal) -> Option<i32> {
    let args = if argc > 0 && !argv.is_null() { unsafe { std::slice::from_raw_parts(argv, argc as usize) } } else { &[] };
    let mut raw = [ValRaw::i32(0); FAST_ARITY];
    for (i, t) in fast.params.iter().enumerate() {
        raw[i] = wire_raw(*t, args.get(i))?;
    }
    let n = fast.params.len().max(usize::from(fast.result.is_some()));
    let mut call = |ctx: &mut StoreContextMut<'_, ()>| {
        // SAFETY: the raw values match the function's signature (fast_sig read it, and the conversions above give
        // each parameter its type); the slice holds the parameters and room for the one result.
        let r = unsafe { fast.func.call_unchecked(&mut *ctx, &mut raw[..n] as *mut [ValRaw]) };
        sync_buffers(ctx);
        r
    };
    // with_ctx without its drain of the counts wasm's collector gave back: no reference crossed here, and the next
    // general operation drops them.
    let active = ACTIVE.get();
    let called: Result<wasmtime::Result<()>, String> = if active.is_null() {
        STORE.with(|s| match s.borrow_mut().as_mut() {
            Some(store) => Ok(call(&mut store.as_context_mut())),
            None => Err(type_error("a WebAssembly function without its store")),
        })
    } else {
        // SAFETY: as with_ctx's.
        let caller = unsafe { &mut *(active as *mut Caller<'static, ()>) };
        Ok(call(&mut caller.as_context_mut()))
    };
    match called {
        Ok(Ok(())) => {
            let v = match fast.result {
                Some(t) => wire_of(t, &raw[0]),
                None => HostVal::UNDEFINED,
            };
            unsafe { *out = v };
            Some(abi::OK)
        }
        // A trap, or the program's exception from an import: its error crosses as the general path's does (inside
        // an operation, which drops the fresh error's count once it is out).
        Ok(Err(e)) => {
            let _op = objects::Op::enter();
            Some(abi::fail(out, call_error(e)))
        }
        Err(msg) => Some(abi::fail(out, msg)),
    }
}

/// abi.rs op_call's fast path: a call of an exported function the fast path takes.
///
/// SAFETY: as [`call_fast`].
pub unsafe fn fast_call(f: u64, argc: i32, argv: *const HostVal, out: *mut HostVal) -> Option<i32> {
    let fast = FAST.with(|t| {
        let t = t.borrow();
        if t.funcs.is_empty() { None } else { t.funcs.get(&f).cloned() }
    })?;
    unsafe { call_fast(&fast, argc, argv, out) }
}

/// abi.rs op_call_method's fast path: `exports.name(...)` of an exports object, for a function the fast path takes.
///
/// SAFETY: as [`call_fast`].
pub unsafe fn fast_call_method(obj: u64, name: &str, argc: i32, argv: *const HostVal, out: *mut HostVal) -> Option<i32> {
    let fast = FAST.with(|t| {
        let t = t.borrow();
        if t.exports.is_empty() { None } else { t.exports.get(&obj)?.get(name)?.1.clone() }
    })?;
    unsafe { call_fast(&fast, argc, argv, out) }
}

/// abi.rs op_get_prop's fast path: a member of an exports object, by a hash lookup (an exports object of a large
/// module has hundreds), borrowed. None: not an exports object, or no such member (the general path answers).
pub fn fast_get(obj: u64, name: &str) -> Option<Value> {
    FAST.with(|t| {
        let t = t.borrow();
        if t.exports.is_empty() { None } else { t.exports.get(&obj)?.get(name).map(|(v, _)| v.clone()) }
    })
}

/// The process's engine, looking for precompiled modules beside the executable (and in SCRIPTW_WASM_DIR).
fn engine() -> Result<&'static scriptc_wasm::Engine, String> {
    static ENGINE: std::sync::OnceLock<Result<scriptc_wasm::Engine, String>> = std::sync::OnceLock::new();
    ENGINE
        .get_or_init(|| scriptc_wasm::Engine::new(scriptc_wasm::default_dirs(crate::exe_dir().as_deref())).map_err(|e| format!("the WebAssembly engine could not start: {e:#}")))
        .as_ref()
        .map_err(Clone::clone)
}

/// Runs `f` on this thread's store: the running import's caller when wasm called into the program, else the store.
fn with_ctx<R>(f: impl FnOnce(&mut StoreContextMut<'_, ()>) -> R) -> Result<R, String> {
    let active = ACTIVE.get();
    if !active.is_null() {
        // SAFETY: ACTIVE is the Caller of the import running on this thread, set for that import's extent only (the
        // import itself reaches the store only through it, never beside it).
        let caller = unsafe { &mut *(active as *mut Caller<'static, ()>) };
        return Ok(f(&mut caller.as_context_mut()));
    }
    let engine = engine()?;
    let r = STORE.with(|s| {
        let mut s = s.borrow_mut();
        let store = s.get_or_insert_with(|| Store::new(&engine.engine, ()));
        f(&mut store.as_context_mut())
    });
    drain_deferred();
    Ok(r)
}

/// Drops the counts wasm's collector gave back, once no wasm runs on this thread.
fn drain_deferred() {
    if !ACTIVE.get().is_null() {
        return;
    }
    let held = DEFERRED.with(|d| std::mem::take(&mut *d.borrow_mut()));
    for v in held {
        values::release_value(v);
    }
}

fn next_id() -> u32 {
    STATE.with(|s| {
        let mut s = s.borrow_mut();
        s.next += 1;
        s.next
    })
}

// ── errors ───────────────────────────────────────────────────────────────

fn error(name: &str, message: &str) -> String {
    abi::throw(values::new_error(name, message))
}

fn type_error(message: &str) -> String {
    error("TypeError", message)
}

/// A failed operation's error as a value (a rejected promise's reason): the value thrown, the program's pending
/// exception, or a TypeError of the message.
fn rejection(e: String) -> Value {
    if let Some(v) = abi::take_thrown() {
        return v;
    }
    if e.is_empty()
        && let Some(v) = abi::take_exception()
    {
        objects::release_value_after_return(v.clone());
        return v;
    }
    values::new_error("TypeError", &e)
}

/// A promise settled with an operation's outcome.
fn settled(r: Result<Value, String>) -> Value {
    let promise = values::new_promise();
    if let Value::Object(p) = promise {
        match r {
            Ok(v) => values::settle(p, false, &v),
            Err(e) => values::settle(p, true, &rejection(e)),
        }
    }
    promise
}

/// A wasm call's failure as the program's exception: an import's (unchanged), a trap's RuntimeError, or a
/// RuntimeError of wasmtime's message.
fn call_error(e: wasmtime::Error) -> String {
    if let Some(Threw(m)) = e.downcast_ref::<Threw>() {
        return m.clone();
    }
    match e.downcast_ref::<Trap>() {
        Some(Trap::StackOverflow) => error("RangeError", "Maximum call stack size exceeded"),
        Some(t) => error("RuntimeError", trap_message(*t)),
        None => error("RuntimeError", &format!("{e:#}")),
    }
}

/// V8's message for a trap (Electron's engine), where it has one.
fn trap_message(t: Trap) -> &'static str {
    match t {
        Trap::UnreachableCodeReached => "unreachable",
        Trap::IntegerDivisionByZero => "divide by zero",
        Trap::IntegerOverflow => "divide result unrepresentable",
        Trap::BadConversionToInteger => "float unrepresentable in integer range",
        Trap::MemoryOutOfBounds => "memory access out of bounds",
        Trap::HeapMisaligned => "operation does not support unaligned accesses",
        Trap::TableOutOfBounds => "table index is out of bounds",
        Trap::IndirectCallToNull | Trap::BadSignature => "function signature mismatch",
        Trap::NullReference => "dereferencing a null pointer",
        Trap::ArrayOutOfBounds => "array element access out of bounds",
        Trap::AllocationTooLarge => "requested new array is too large",
        Trap::CastFailure => "illegal cast",
        _ => "trap",
    }
}

// ── values ───────────────────────────────────────────────────────────────

/// ToInt32.
fn to_int32(n: f64) -> i32 {
    if !n.is_finite() {
        return 0;
    }
    let m = n.trunc().rem_euclid(4294967296.0);
    (if m >= 2147483648.0 { m - 4294967296.0 } else { m }) as i32
}

/// ToBigInt64: a BigInt modulo 2^64, a boolean, or a string StringToBigInt reads (decimal, or 0x/0o/0b; empty is 0n).
/// A number, undefined, null or an object is a TypeError, as V8 throws it; a string that is no integer a SyntaxError.
fn to_i64(v: &Value) -> Result<i64, String> {
    match v {
        Value::BigInt(b) => Ok(b.wrapping_i64()),
        Value::Bool(b) => Ok(i64::from(*b)),
        Value::Str(s) => {
            let t = s.trim();
            let radix = |p: &str| t.len() > 2 && t[..2].eq_ignore_ascii_case(p);
            let based = |digits: &str, base: u32| -> Option<i64> {
                if digits.is_empty() {
                    return None;
                }
                digits.chars().try_fold(0u64, |acc, c| Some(acc.wrapping_mul(u64::from(base)).wrapping_add(u64::from(c.to_digit(base)?)))).map(|n| n as i64)
            };
            let n = if t.is_empty() {
                Some(0)
            } else if radix("0x") {
                based(&t[2..], 16)
            } else if radix("0o") {
                based(&t[2..], 8)
            } else if radix("0b") {
                based(&t[2..], 2)
            } else {
                objects::BigInt::parse_decimal(t).map(|b| b.wrapping_i64())
            };
            n.ok_or_else(|| error("SyntaxError", &format!("Cannot convert {s} to a BigInt")))
        }
        Value::Object(_) | Value::Closure(_) | Value::Program(_) => Err(type_error(&format!("Cannot convert {} to a BigInt", objects::to_display(v)))),
        other => Err(type_error(&format!("Cannot convert {} to a BigInt", objects::to_display(other)))),
    }
}

fn is_func_heap(r: &RefType) -> bool {
    matches!(r.heap_type(), HeapType::Func | HeapType::ConcreteFunc(_) | HeapType::NoFunc)
}

fn is_extern_heap(r: &RefType) -> bool {
    matches!(r.heap_type(), HeapType::Extern | HeapType::NoExtern)
}

/// ToWebAssemblyValue.
fn to_val(ctx: &mut StoreContextMut<'_, ()>, v: &Value, ty: &ValType) -> Result<Val, String> {
    Ok(match ty {
        ValType::I32 => Val::I32(to_int32(to_number(v))),
        ValType::I64 => Val::I64(to_i64(v)?),
        ValType::F32 => Val::F32((to_number(v) as f32).to_bits()),
        ValType::F64 => Val::F64(to_number(v).to_bits()),
        ValType::V128 => return Err(type_error("type incompatibility when transforming from/to JS")),
        ValType::Ref(r) => match to_ref(ctx, v, r)? {
            Ref::Func(f) => Val::FuncRef(f),
            Ref::Extern(e) => Val::ExternRef(e),
            _ => return Err(type_error("type incompatibility when transforming from/to JS")),
        },
    })
}

fn to_ref(ctx: &mut StoreContextMut<'_, ()>, v: &Value, ty: &RefType) -> Result<Ref, String> {
    if is_func_heap(ty) {
        return match v {
            Value::Null => Ok(Ref::Func(None)),
            Value::Object(r) => match objects::wasm_of(*r) {
                Some(Obj::Func(id)) => Ok(Ref::Func(Some(func_of(id)?))),
                _ => Err(type_error("type incompatibility when transforming from/to JS")),
            },
            _ => Err(type_error("type incompatibility when transforming from/to JS")),
        };
    }
    if is_extern_heap(ty) {
        if matches!(v, Value::Null) {
            return Ok(Ref::Extern(None));
        }
        values::retain_value(v);
        return match ExternRef::new(&mut *ctx, Held(v.clone())) {
            Ok(r) => Ok(Ref::Extern(Some(r))),
            Err(e) => Err(type_error(&format!("{e:#}"))),
        };
    }
    Err(type_error("type incompatibility when transforming from/to JS"))
}

/// ToJSValue (a borrowed value: held by its object, the import table, or the externref it came from).
fn from_val(ctx: &mut StoreContextMut<'_, ()>, v: &Val) -> Result<Value, String> {
    Ok(match v {
        Val::I32(i) => Value::Number(f64::from(*i)),
        Val::I64(i) => Value::BigInt(objects::BigInt::Small(*i)),
        Val::F32(bits) => Value::Number(f64::from(f32::from_bits(*bits))),
        Val::F64(bits) => Value::Number(f64::from_bits(*bits)),
        Val::FuncRef(None) | Val::ExternRef(None) => Value::Null,
        Val::FuncRef(Some(f)) => func_value(ctx, *f, ""),
        Val::ExternRef(Some(r)) => match r.data(ctx.as_context()) {
            Ok(Some(data)) => match data.downcast_ref::<Held>() {
                Some(Held(v)) => v.clone(),
                None => Value::Undefined,
            },
            _ => Value::Null,
        },
        _ => return Err(type_error("type incompatibility when transforming from/to JS")),
    })
}

fn from_ref(ctx: &mut StoreContextMut<'_, ()>, r: Ref) -> Result<Value, String> {
    match r {
        Ref::Func(f) => from_val(ctx, &Val::FuncRef(f)),
        Ref::Extern(e) => from_val(ctx, &Val::ExternRef(e)),
        _ => Err(type_error("type incompatibility when transforming from/to JS")),
    }
}

/// A value type by its JavaScript name (a Global's or a Table's descriptor).
fn val_type(name: &str) -> Option<ValType> {
    Some(match name {
        "i32" => ValType::I32,
        "i64" => ValType::I64,
        "f32" => ValType::F32,
        "f64" => ValType::F64,
        "externref" => ValType::EXTERNREF,
        "anyfunc" | "funcref" => ValType::FUNCREF,
        _ => return None,
    })
}

/// A ref type's default value (an omitted Table or Global value): undefined for externref, null for funcref.
fn default_value(ty: &ValType) -> Value {
    match ty {
        ValType::Ref(r) if is_extern_heap(r) => Value::Undefined,
        ValType::Ref(_) => Value::Null,
        ValType::I64 => Value::BigInt(objects::BigInt::Small(0)),
        _ => Value::Number(0.0),
    }
}

// ── the objects ──────────────────────────────────────────────────────────

fn func_of(id: u32) -> Result<Func, String> {
    STATE.with(|s| s.borrow().funcs.get(&id).map(|(f, _)| *f)).ok_or_else(|| type_error("a released WebAssembly function"))
}

/// A memory: one of the store's, or a shared one (the threads proposal), which belongs to the engine.
#[derive(Clone)]
enum Mem {
    Own(Memory),
    Shared(SharedMemory),
}

impl Mem {
    fn data_ptr(&self, ctx: impl AsContext) -> *mut u8 {
        match self {
            Mem::Own(m) => m.data_ptr(ctx),
            Mem::Shared(m) => m.data().as_ptr() as *mut u8,
        }
    }

    fn data_size(&self, ctx: impl AsContext) -> usize {
        match self {
            Mem::Own(m) => m.data_size(ctx),
            Mem::Shared(m) => m.data_size(),
        }
    }

    fn grow(&self, ctx: impl AsContextMut, delta: u64) -> wasmtime::Result<u64> {
        match self {
            Mem::Own(m) => m.grow(ctx, delta),
            Mem::Shared(m) => m.grow(delta),
        }
    }

    fn is_shared(&self) -> bool {
        matches!(self, Mem::Shared(_))
    }

    fn to_extern(&self) -> Extern {
        match self {
            Mem::Own(m) => Extern::Memory(*m),
            Mem::Shared(m) => Extern::SharedMemory(m.clone()),
        }
    }
}

fn memory_of(id: u32) -> Result<Mem, String> {
    STATE.with(|s| s.borrow().memories.get(&id).cloned()).ok_or_else(|| type_error("a released WebAssembly.Memory"))
}

fn table_of(id: u32) -> Result<Table, String> {
    STATE.with(|s| s.borrow().tables.get(&id).copied()).ok_or_else(|| type_error("a released WebAssembly.Table"))
}

fn global_of(id: u32) -> Result<Global, String> {
    STATE.with(|s| s.borrow().globals.get(&id).copied()).ok_or_else(|| type_error("a released WebAssembly.Global"))
}

/// A function's host object (one per function while it lives), or the program's own function it imported.
fn func_value(ctx: &mut StoreContextMut<'_, ()>, f: Func, name: &str) -> Value {
    let raw = f.to_raw(&mut *ctx) as usize;
    if let Some(v) = STATE.with(|s| {
        let s = s.borrow();
        s.imported.get(&raw).cloned().or_else(|| s.func_refs.get(&raw).map(|r| Value::Object(*r)))
    }) {
        return v;
    }
    let id = next_id();
    let v = objects::wasm_object(Obj::Func(id));
    if let Value::Object(r) = v {
        STATE.with(|s| {
            let mut s = s.borrow_mut();
            s.funcs.insert(id, (f, name.to_string()));
            s.func_refs.insert(raw, r);
        });
        if let Some((params, result)) = fast_sig(&f.ty(&*ctx)) {
            FAST.with(|t| t.borrow_mut().funcs.insert(r, Rc::new(Fast { func: f, params, result })));
        }
    }
    v
}

/// A memory's host object (one per memory while it lives: an imported memory is its importer's object).
fn memory_value(ctx: &mut StoreContextMut<'_, ()>, m: Mem) -> Value {
    let base = m.data_ptr(&*ctx) as usize;
    if let Some(r) = STATE.with(|s| s.borrow().memory_refs.get(&base).copied()) {
        return Value::Object(r);
    }
    let id = next_id();
    let v = objects::wasm_object(Obj::Memory(id));
    if let Value::Object(r) = v {
        STATE.with(|s| {
            let mut s = s.borrow_mut();
            s.memories.insert(id, m);
            s.memory_refs.insert(base, r);
        });
    }
    v
}

fn table_value(t: Table) -> Value {
    let id = next_id();
    STATE.with(|s| s.borrow_mut().tables.insert(id, t));
    objects::wasm_object(Obj::Table(id))
}

fn global_value(g: Global) -> Value {
    let id = next_id();
    STATE.with(|s| s.borrow_mut().globals.insert(id, g));
    objects::wasm_object(Obj::Global(id))
}

fn extern_value(ctx: &mut StoreContextMut<'_, ()>, e: Extern, name: &str) -> Value {
    match e {
        Extern::Func(f) => func_value(ctx, f, name),
        Extern::Memory(m) => memory_value(ctx, Mem::Own(m)),
        Extern::SharedMemory(m) => memory_value(ctx, Mem::Shared(m)),
        Extern::Table(t) => table_value(t),
        Extern::Global(g) => global_value(g),
        _ => Value::Undefined,
    }
}

/// The host object for `r` is gone (objects.rs release): its entries go with it.
pub fn freed(r: u64, obj: Obj) {
    let exports = STATE.with(|s| {
        let mut s = s.borrow_mut();
        match obj {
            Obj::Module(id) => {
                s.modules.remove(&id);
            }
            Obj::Instance(id) => return s.instances.remove(&id).map(|(_, e)| e),
            Obj::Func(id) => {
                s.funcs.remove(&id);
                s.func_refs.retain(|_, v| *v != r);
                FAST.with(|t| t.borrow_mut().funcs.remove(&r));
            }
            Obj::Memory(id) => {
                s.memories.remove(&id);
                s.memory_refs.retain(|_, v| *v != r);
                if let Some((buffer, _)) = s.buffers.remove(&id) {
                    abi::closure_release(buffer);
                }
            }
            Obj::Table(id) => {
                s.tables.remove(&id);
            }
            Obj::Global(id) => {
                s.globals.remove(&id);
            }
        }
        None
    });
    if let Some(e) = exports {
        objects::release(e);
    }
}

/// The interface an object is (instanceof, and the call trace's label).
pub fn interface(obj: Obj) -> &'static str {
    match obj {
        Obj::Module(_) => "WebAssembly.Module",
        Obj::Instance(_) => "WebAssembly.Instance",
        Obj::Func(_) => "Function",
        Obj::Memory(_) => "WebAssembly.Memory",
        Obj::Table(_) => "WebAssembly.Table",
        Obj::Global(_) => "WebAssembly.Global",
    }
}

/// `obj instanceof WebAssembly.X`.
pub fn instance_of(obj: Obj, iface: &str) -> bool {
    interface(obj) == iface
}

/// `err instanceof WebAssembly.CompileError` (and LinkError, RuntimeError): the error's name.
pub fn error_name(iface: &str) -> Option<&'static str> {
    Some(match iface {
        "WebAssembly.CompileError" => "CompileError",
        "WebAssembly.LinkError" => "LinkError",
        "WebAssembly.RuntimeError" => "RuntimeError",
        _ => return None,
    })
}

// ── memory buffers ──────────────────────────────────────────────────────

/// Detaches the buffer of each memory that grew since it was made (at every crossing between wasm and the program,
/// and after memory.grow): its views read as empty, and the next `buffer` read makes the new one.
fn sync_buffers(ctx: &mut StoreContextMut<'_, ()>) {
    // Every crossing comes here (the fast path's calls too): no allocation unless a memory grew.
    let grown: Option<Vec<(u32, u64, bool)>> = STATE.with(|s| {
        let s = s.borrow();
        if s.buffers.is_empty() {
            return None;
        }
        let mut grown = None;
        for (id, (r, len)) in &s.buffers {
            if let Some(m) = s.memories.get(id)
                && m.data_size(&*ctx) != *len
            {
                grown.get_or_insert_with(Vec::new).push((*id, *r, m.is_shared()));
            }
        }
        grown
    });
    for (id, r, shared) in grown.into_iter().flatten() {
        retire(id, r, shared);
    }
}

/// The memory's buffer is no longer its current one: detached (an ordinary memory's), or left as it is, its old length
/// and views intact (a shared memory's, as on the web); the next `buffer` read makes the new one.
fn retire(id: u32, r: u64, shared: bool) {
    STATE.with(|s| s.borrow_mut().buffers.remove(&id));
    if !shared {
        unsafe { scr_host_alias_buffer_detach(r) };
    }
    abi::closure_release(r);
}

/// `memory.buffer`: the program's ArrayBuffer over the memory (the same one until the memory grows).
fn buffer(ctx: &mut StoreContextMut<'_, ()>, id: u32) -> Result<Value, String> {
    let m = memory_of(id)?;
    let size = m.data_size(&*ctx);
    if let Some((r, len)) = STATE.with(|s| s.borrow().buffers.get(&id).copied()) {
        if len == size {
            return Ok(Value::Program(r));
        }
        retire(id, r, m.is_shared());
    }
    let mut out = HostVal::UNDEFINED;
    // SAFETY: the memory stays mapped at its base for the store's life (scriptc-wasm's config: memories never move;
    // the store lives as long as the thread), and wasm memory never shrinks.
    unsafe { scr_host_alias_buffer(m.data_ptr(&*ctx), size, &mut out) };
    STATE.with(|s| s.borrow_mut().buffers.insert(id, (out.r#ref, size)));
    Ok(Value::Program(out.r#ref))
}

// ── bytes in ─────────────────────────────────────────────────────────────

/// A BufferSource's bytes (a typed array or ArrayBuffer of the host's, or a compiled ArrayBuffer the program handed
/// over), copied.
fn source_bytes(v: Option<&Value>, what: &str) -> Result<Vec<u8>, String> {
    v.and_then(values::source_bytes).ok_or_else(|| type_error(&format!("{what}: Argument 0 must be a buffer source")))
}

/// A module from bytes: precompiled, else compiled now (wasm-jit), else a CompileError.
fn new_module(bytes: Vec<u8>, what: &str) -> Result<Value, String> {
    let engine = engine()?;
    let module = engine.module(&bytes).map_err(|e| error("CompileError", &format!("{what}: {e}")))?;
    let id = next_id();
    STATE.with(|s| s.borrow_mut().modules.insert(id, ModuleEntry { module, bytes: bytes.into() }));
    Ok(objects::wasm_object(Obj::Module(id)))
}

fn module_of(v: Option<&Value>) -> Option<(Module, Rc<[u8]>)> {
    let Some(Value::Object(r)) = v else { return None };
    let Some(Obj::Module(id)) = objects::wasm_of(*r) else { return None };
    STATE.with(|s| s.borrow().modules.get(&id).map(|m| (m.module.clone(), m.bytes.clone())))
}

// ── instantiation ────────────────────────────────────────────────────────

/// The imports a module asks for, read off the imports object (before the store is borrowed: a read may run the
/// program).
fn read_imports(module: &Module, imports: Option<&Value>, what: &str) -> Result<Vec<(String, String, ExternType, Value)>, String> {
    let wanted: Vec<(String, String, ExternType)> = module.imports().map(|i| (i.module().to_string(), i.name().to_string(), i.ty())).collect();
    if wanted.is_empty() {
        return Ok(Vec::new());
    }
    let Some(Value::Object(obj)) = imports else {
        return Err(type_error(&format!("{what}: Imports argument must be present and must be an object")));
    };
    let mut out = Vec::with_capacity(wanted.len());
    for (i, (m, n, ty)) in wanted.into_iter().enumerate() {
        let ns = objects::get(*obj, &m)?;
        let v = match ns {
            Value::Object(r) => objects::get(r, &n)?,
            _ => return Err(type_error(&format!("{what}: Import #{i} \"{m}\": module is not an object or function"))),
        };
        out.push((m, n, ty, v));
    }
    Ok(out)
}

fn link_error(what: &str, i: usize, m: &str, n: &str, message: &str) -> String {
    error("LinkError", &format!("{what}: Import #{i} \"{m}\" \"{n}\": {message}"))
}

/// Puts back the import that was running (ACTIVE) when the one it called returns.
struct Restore(*mut ());

impl Drop for Restore {
    fn drop(&mut self) {
        ACTIVE.set(self.0);
    }
}

/// The program's function as a wasm function of type `ty`: wasm's arguments in, its result out.
fn import_func(ctx: &mut StoreContextMut<'_, ()>, ty: FuncType, callee: Value) -> Func {
    values::retain_value(&callee);
    let f = match (&callee, fast_sig(&ty)) {
        (Value::Closure(c), Some((params, result))) => import_fast(ctx, ty, *c, params, result),
        _ => import_general(ctx, ty, callee.clone()),
    };
    let raw = f.to_raw(&mut *ctx) as usize;
    STATE.with(|s| s.borrow_mut().imported.insert(raw, callee));
    f
}

/// An import of numbers that is the program's own function (a compiled closure): wasm's raw arguments go to it as
/// wire numbers, and its result comes back as a raw value, with no host `Value` between (the fast path's other half).
fn import_fast(ctx: &mut StoreContextMut<'_, ()>, ty: FuncType, closure: u64, params: Box<[Num]>, result: Option<Num>) -> Func {
    let f = move |mut caller: Caller<'_, ()>, raw: &mut [MaybeUninit<ValRaw>]| -> wasmtime::Result<()> {
        let _restore = Restore(ACTIVE.replace(&mut caller as *mut Caller<'_, ()> as *mut ()));
        sync_buffers(&mut caller.as_context_mut());
        let mut wire = [HostVal::UNDEFINED; FAST_ARITY];
        for (i, t) in params.iter().enumerate() {
            // SAFETY: wasmtime hands the parameters over initialized, in the signature's types.
            let r = unsafe { raw[i].assume_init() };
            wire[i] = wire_of(*t, &r);
        }
        let mut out = HostVal::UNDEFINED;
        if !abi::call_closure_wire(closure, &wire[..params.len()], &mut out) {
            // The program's exception stays pending; it comes out of the export call that started this.
            return Err(wasmtime::Error::new(Threw(String::new())));
        }
        if let Some(t) = result {
            let r = match wire_raw(t, Some(&out)) {
                Some(r) => r,
                // A result the fast conversion does not take (a string, an object; a number for an i64): ToNumber, or
                // ToBigInt64 and its TypeError.
                None => {
                    let v = unsafe { abi::value_from_wire(&out) };
                    match t {
                        Num::I64 => ValRaw::i64(to_i64(&v).map_err(|e| wasmtime::Error::new(Threw(e)))?),
                        Num::I32 => ValRaw::i32(to_int32(to_number(&v))),
                        Num::F32 => ValRaw::f32((to_number(&v) as f32).to_bits()),
                        Num::F64 => ValRaw::f64(to_number(&v).to_bits()),
                    }
                }
            };
            raw[0] = MaybeUninit::new(r);
        }
        Ok(())
    };
    // SAFETY: the closure reads each parameter and writes the one result as the type `ty` gives it (fast_sig).
    unsafe { Func::new_unchecked(&mut *ctx, ty, f) }
}

/// Any other import: a host function, or a signature with references, i64 or several results.
fn import_general(ctx: &mut StoreContextMut<'_, ()>, ty: FuncType, target: Value) -> Func {
    let results: Vec<ValType> = ty.results().collect();
    Func::new(&mut *ctx, ty, move |mut caller: Caller<'_, ()>, params: &[Val], out: &mut [Val]| -> wasmtime::Result<()> {
        let _restore = Restore(ACTIVE.replace(&mut caller as *mut Caller<'_, ()> as *mut ()));
        let threw = |e: String| wasmtime::Error::new(Threw(e));
        let args: Vec<Value> = with_ctx(|ctx| {
            sync_buffers(ctx);
            params.iter().map(|p| from_val(ctx, p)).collect::<Result<Vec<_>, _>>()
        })
        .and_then(|r| r)
        .map_err(threw)?;
        let result = values::call_value(&target, None, &args).map_err(threw)?;
        let wanted: Vec<Value> = match results.len() {
            0 => Vec::new(),
            1 => vec![result],
            n => match &result {
                Value::Object(r) if values::is_array(*r) => (0..n).map(|i| objects::get(*r, &i.to_string())).collect::<Result<_, _>>().map_err(threw)?,
                _ => return Err(threw(type_error("multi-return value must be iterable"))),
            },
        };
        with_ctx(|ctx| {
            for (i, (v, t)) in wanted.iter().zip(&results).enumerate() {
                out[i] = to_val(ctx, v, t)?;
            }
            Ok::<(), String>(())
        })
        .and_then(|r| r)
        .map_err(threw)
    })
}

/// Instantiates a module with its imports: the Instance object (its exports object made).
fn instantiate(module: &Module, imports: Option<&Value>, what: &str) -> Result<Value, String> {
    let wanted = read_imports(module, imports, what)?;
    let made = with_ctx(|ctx| -> Result<Value, String> {
        let mut externs = Vec::with_capacity(wanted.len());
        for (i, (m, n, ty, v)) in wanted.iter().enumerate() {
            let wasm = match v {
                Value::Object(r) => objects::wasm_of(*r),
                _ => None,
            };
            externs.push(match ty {
                ExternType::Func(ft) => match (wasm, v) {
                    (Some(Obj::Func(id)), _) => Extern::Func(func_of(id)?),
                    (_, Value::Closure(_)) => Extern::Func(import_func(ctx, ft.clone(), v.clone())),
                    (_, Value::Object(r)) if objects::is_callable(*r) => Extern::Func(import_func(ctx, ft.clone(), v.clone())),
                    _ => return Err(link_error(what, i, m, n, "function import requires a callable")),
                },
                ExternType::Memory(_) => match wasm {
                    Some(Obj::Memory(id)) => memory_of(id)?.to_extern(),
                    _ => return Err(link_error(what, i, m, n, "memory import must be a WebAssembly.Memory object")),
                },
                ExternType::Table(_) => match wasm {
                    Some(Obj::Table(id)) => Extern::Table(table_of(id)?),
                    _ => return Err(link_error(what, i, m, n, "table import requires a WebAssembly.Table")),
                },
                ExternType::Global(gt) => match (wasm, v) {
                    (Some(Obj::Global(id)), _) => Extern::Global(global_of(id)?),
                    // A number for a numeric global, a BigInt for an i64 one (the JS API's LinkError otherwise).
                    (None, Value::Number(_)) | (None, Value::BigInt(_))
                        if gt.mutability() == Mutability::Const && matches!(v, Value::BigInt(_)) == matches!(gt.content(), ValType::I64) =>
                    {
                        let val = to_val(ctx, v, gt.content())?;
                        Extern::Global(Global::new(&mut *ctx, gt.clone(), val).map_err(|e| link_error(what, i, m, n, &format!("{e:#}")))?)
                    }
                    _ => return Err(link_error(what, i, m, n, "global import must be a number, valid Wasm reference, or WebAssembly.Global object")),
                },
                _ => return Err(link_error(what, i, m, n, "this host does not link this kind of import")),
            });
        }
        let mut scope = RootScope::new(&mut *ctx);
        let instance = Instance::new(&mut scope, module, &externs);
        let mut ctx = scope.as_context_mut();
        sync_buffers(&mut ctx);
        let instance = instance.map_err(|e| match e.downcast_ref::<Trap>() {
            Some(_) => call_error(e),
            None if e.downcast_ref::<Threw>().is_some() => call_error(e),
            None => error("LinkError", &format!("{what}: {e:#}")),
        })?;
        let names: Vec<(String, Extern)> = instance.exports(&mut ctx).map(|e| (e.name().to_string(), e.into_extern())).collect();
        let exports = values::new_object();
        let Value::Object(o) = exports else { unreachable!() };
        let mut index: FxMap<Box<str>, (Value, Option<Rc<Fast>>)> = FxMap::default();
        for (name, e) in names {
            let v = extern_value(&mut ctx, e, &name);
            values::set(o, &name, v.clone())?;
            let fast = match &v {
                Value::Object(r) => FAST.with(|t| t.borrow().funcs.get(r).cloned()),
                _ => None,
            };
            index.insert(name.into_boxed_str(), (v, fast));
        }
        // The JavaScript API freezes the exports object; frozen, its members never change, so the fast path may look
        // them up in its own index. The index holds a count on it, so the reference never names another object.
        values::freeze(o);
        objects::retain(o);
        FAST.with(|t| t.borrow_mut().exports.insert(o, index));
        objects::retain(o);
        let id = next_id();
        STATE.with(|s| s.borrow_mut().instances.insert(id, (instance, o)));
        Ok(objects::wasm_object(Obj::Instance(id)))
    })?;
    made
}

// ── calls ────────────────────────────────────────────────────────────────

/// Calls an exported function: the program's arguments in (missing ones undefined), its results out (none:
/// undefined; several: an array).
pub fn call(id: u32, args: &[Value]) -> Result<Value, String> {
    let f = func_of(id)?;
    with_ctx(|ctx| -> Result<Value, String> {
        let mut scope = RootScope::new(&mut *ctx);
        let mut ctx = scope.as_context_mut();
        let ty = f.ty(&ctx);
        let mut params = Vec::with_capacity(ty.params().len());
        for (i, t) in ty.params().enumerate() {
            params.push(to_val(&mut ctx, args.get(i).unwrap_or(&Value::Undefined), &t)?);
        }
        let mut results = vec![Val::I32(0); ty.results().len()];
        let r = f.call(&mut ctx, &params, &mut results);
        sync_buffers(&mut ctx);
        r.map_err(call_error)?;
        match results.len() {
            0 => Ok(Value::Undefined),
            1 => from_val(&mut ctx, &results[0]),
            _ => {
                let items = results.iter().map(|v| from_val(&mut ctx, v)).collect::<Result<Vec<_>, _>>()?;
                Ok(values::new_array(&items))
            }
        }
    })?
}

// ── the namespace ────────────────────────────────────────────────────────

/// A member of `WebAssembly` that is a constructor: its builtin's name.
pub fn namespace_get(name: &str) -> Option<&'static str> {
    CONSTRUCTORS.iter().copied().find(|c| c.strip_prefix("WebAssembly.") == Some(name))
}

pub fn namespace_has_method(name: &str) -> bool {
    FUNCTIONS.contains(&name)
}

/// A static method of a builtin of the namespace: `WebAssembly.validate(...)`, `WebAssembly.Module.exports(m)`.
pub fn static_has_method(builtin: &str, name: &str) -> bool {
    match builtin {
        "WebAssembly" => namespace_has_method(name),
        "WebAssembly.Module" => matches!(name, "exports" | "imports" | "customSections"),
        _ => false,
    }
}

pub fn static_call(builtin: &str, name: &str, args: &[Value]) -> Result<Value, String> {
    match (builtin, name) {
        ("WebAssembly", "validate") => {
            let bytes = source_bytes(args.first(), "WebAssembly.validate()")?;
            Ok(Value::Bool(Module::validate(&engine()?.engine, &bytes).is_ok()))
        }
        ("WebAssembly", "compile") => Ok(settled(source_bytes(args.first(), "WebAssembly.compile()").and_then(|b| new_module(b, "WebAssembly.compile()")))),
        ("WebAssembly", "instantiate") => {
            let what = "WebAssembly.instantiate()";
            // A Module: a promise of its Instance. Bytes: a promise of { module, instance }.
            if let Some((module, _)) = module_of(args.first()) {
                return Ok(settled(instantiate(&module, args.get(1), what)));
            }
            let made = source_bytes(args.first(), what).and_then(|b| new_module(b, what)).and_then(|m| {
                let (module, _) = module_of(Some(&m)).expect("a module just made");
                let instance = instantiate(&module, args.get(1), what)?;
                let pair = values::new_object();
                if let Value::Object(o) = pair {
                    values::set(o, "module", m)?;
                    values::set(o, "instance", instance)?;
                }
                Ok(pair)
            });
            Ok(settled(made))
        }
        ("WebAssembly", "compileStreaming") => Ok(streaming(args, false)),
        ("WebAssembly", "instantiateStreaming") => Ok(streaming(args, true)),
        ("WebAssembly.Module", "exports" | "imports") => {
            let Some((module, _)) = module_of(args.first()) else {
                return Err(type_error(&format!("WebAssembly.Module.{name}(): Argument 0 must be a WebAssembly.Module")));
            };
            let entry = |pairs: &[(&str, Value)]| {
                let o = values::new_object();
                if let Value::Object(r) = o {
                    for (k, v) in pairs {
                        let _ = values::set(r, k, v.clone());
                    }
                }
                o
            };
            let items: Vec<Value> = if name == "exports" {
                module.exports().map(|e| entry(&[("name", Value::Str(e.name().into())), ("kind", Value::Str(kind_name(&e.ty()).into()))])).collect()
            } else {
                module
                    .imports()
                    .map(|i| entry(&[("module", Value::Str(i.module().into())), ("name", Value::Str(i.name().into())), ("kind", Value::Str(kind_name(&i.ty()).into()))]))
                    .collect()
            };
            Ok(values::new_array(&items))
        }
        ("WebAssembly.Module", "customSections") => {
            let Some((_, bytes)) = module_of(args.first()) else {
                return Err(type_error("WebAssembly.Module.customSections(): Argument 0 must be a WebAssembly.Module"));
            };
            let Some(want) = args.get(1).filter(|v| !matches!(v, Value::Undefined)) else {
                return Err(type_error("WebAssembly.Module.customSections(): Argument 1 is required"));
            };
            let want = objects::to_display(want);
            let items: Vec<Value> = custom_sections(&bytes, &want).into_iter().map(|d| values::new_bytes(values::U8, d)).collect();
            Ok(values::new_array(&items))
        }
        _ => Err(format!("{builtin}.{name} is not a function")),
    }
}

fn kind_name(ty: &ExternType) -> &'static str {
    match ty {
        ExternType::Func(_) => "function",
        ExternType::Memory(_) => "memory",
        ExternType::Table(_) => "table",
        ExternType::Global(_) => "global",
        _ => "tag",
    }
}

/// The contents of each custom section named `name`, in order (a module's bytes were validated when it was made).
fn custom_sections(bytes: &[u8], name: &str) -> Vec<Vec<u8>> {
    fn leb(b: &[u8], at: &mut usize) -> Option<usize> {
        let (mut out, mut shift) = (0usize, 0);
        loop {
            let byte = *b.get(*at)?;
            *at += 1;
            out |= usize::from(byte & 0x7f) << shift;
            if byte & 0x80 == 0 {
                return Some(out);
            }
            shift += 7;
            if shift > 35 {
                return None;
            }
        }
    }
    let mut out = Vec::new();
    let mut at = 8;
    while at < bytes.len() {
        let id = bytes[at];
        at += 1;
        let Some(size) = leb(bytes, &mut at) else { break };
        let end = at.saturating_add(size).min(bytes.len());
        if id == 0 {
            let mut p = at;
            if let Some(n) = leb(bytes, &mut p)
                && p + n <= end
                && &bytes[p..p + n] == name.as_bytes()
            {
                out.push(bytes[p + n..end].to_vec());
            }
        }
        at = end;
    }
    out
}

// ── streaming ────────────────────────────────────────────────────────────

/// Runs `k` with `v` once it settles (at once when it is no promise).
fn when_settled(v: Value, k: Box<dyn FnOnce(bool, Value)>) {
    let promise = match &v {
        Value::Object(r) if values::is_promise(*r) => Some(*r),
        _ => None,
    };
    let Some(p) = promise else { return k(false, v) };
    let id = NEXT_WAIT.get();
    NEXT_WAIT.set(id + 1);
    WAITING.with(|w| w.borrow_mut().insert(id, k));
    values::subscribe(p, on_settled, id);
}

unsafe extern "C" fn on_settled(ctx: *mut std::ffi::c_void, rejected: i32, value: *const HostVal) {
    let Some(k) = WAITING.with(|w| w.borrow_mut().remove(&(ctx as usize))) else { return };
    let _op = objects::Op::enter();
    let v = unsafe { abi::value_from_wire(&*value) };
    k(rejected != 0, v);
}

/// compileStreaming / instantiateStreaming: the source (a Response, or a promise of one) read whole, then compiled
/// (and instantiated). A Response whose Content-Type is not application/wasm is refused, as on the web; one with no
/// Content-Type (a file the host read) is taken.
fn streaming(args: &[Value], instantiate_too: bool) -> Value {
    let what = if instantiate_too { "WebAssembly.instantiateStreaming()" } else { "WebAssembly.compileStreaming()" };
    let promise = values::new_promise();
    let Value::Object(p) = promise else { unreachable!() };
    // The promise and the imports are held until it settles.
    objects::retain(p);
    let imports = args.get(1).cloned().unwrap_or(Value::Undefined);
    values::retain_value(&imports);
    let source = args.first().cloned().unwrap_or(Value::Undefined);
    when_settled(
        source,
        Box::new(move |rejected, response| {
            if rejected {
                return streamed(p, imports, Err(response));
            }
            let body = match response {
                Value::Object(r) if objects::is_response(r) => {
                    let content_type = objects::get(r, "headers").ok().and_then(|h| match h {
                        Value::Object(h) => objects::call_method(h, "get", &[Value::Str("content-type".into())]).ok(),
                        _ => None,
                    });
                    let ok = !matches!(objects::get(r, "ok"), Ok(Value::Bool(false)));
                    match content_type {
                        _ if !ok => Err(type_error(&format!("{what}: HTTP status code is not ok"))),
                        Some(Value::Str(ct)) if !ct.split(';').next().unwrap_or("").trim().eq_ignore_ascii_case("application/wasm") => {
                            Err(type_error(&format!("{what}: Incorrect response MIME type. Expected 'application/wasm'.")))
                        }
                        _ => objects::call_method(r, "arrayBuffer", &[]),
                    }
                }
                _ => Err(type_error(&format!("{what}: Argument 0 must be provided and must be a Response"))),
            };
            let body = match body {
                Ok(b) => b,
                Err(e) => return streamed(p, imports, Err(rejection(e))),
            };
            when_settled(
                body,
                Box::new(move |rejected, bytes| {
                    if rejected {
                        return streamed(p, imports, Err(bytes));
                    }
                    let made = source_bytes(Some(&bytes), what).and_then(|b| new_module(b, what)).and_then(|m| {
                        if !instantiate_too {
                            return Ok(m);
                        }
                        let (module, _) = module_of(Some(&m)).expect("a module just made");
                        let instance = instantiate(&module, Some(&imports), what)?;
                        let pair = values::new_object();
                        if let Value::Object(o) = pair {
                            values::set(o, "module", m)?;
                            values::set(o, "instance", instance)?;
                        }
                        Ok(pair)
                    });
                    let made = made.map_err(rejection);
                    streamed(p, imports, made)
                }),
            );
        }),
    );
    promise
}

/// Settles a streaming function's promise and lets go of what it held.
fn streamed(p: u64, imports: Value, outcome: Result<Value, Value>) {
    match &outcome {
        Ok(v) => values::settle(p, false, v),
        Err(e) => values::settle(p, true, e),
    }
    objects::release(p);
    values::release_value(imports);
}

// ── constructors ─────────────────────────────────────────────────────────

fn descriptor_field(desc: Option<&Value>, name: &str) -> Result<Value, String> {
    match desc {
        Some(Value::Object(r)) => objects::get(*r, name),
        _ => Ok(Value::Undefined),
    }
}

/// A descriptor's size field (`initial`, or `minimum`; `maximum`): a u32.
fn descriptor_u32(desc: Option<&Value>, names: &[&str], what: &str, required: bool) -> Result<Option<u32>, String> {
    for name in names {
        match descriptor_field(desc, name)? {
            Value::Undefined => continue,
            v => {
                let n = to_number(&v);
                if !n.is_finite() || n < 0.0 || n > f64::from(u32::MAX) {
                    return Err(type_error(&format!("{what}: Property '{name}': value {} is out of range", objects::to_display(&v))));
                }
                return Ok(Some(n.trunc() as u32));
            }
        }
    }
    if required {
        return Err(type_error(&format!("{what}: Property '{}' is required", names[0])));
    }
    Ok(None)
}

pub fn construct(name: &str, args: &[Value]) -> Result<Value, String> {
    if let Some(error) = error_name(name) {
        let message = args.first().filter(|v| !matches!(v, Value::Undefined)).map(objects::to_display).unwrap_or_default();
        return Ok(values::new_error(error, &message));
    }
    let desc = args.first();
    match name {
        "WebAssembly.Module" => new_module(source_bytes(desc, "WebAssembly.Module()")?, "WebAssembly.Module()"),
        "WebAssembly.Instance" => {
            let Some((module, _)) = module_of(desc) else {
                return Err(type_error("WebAssembly.Instance(): Argument 0 must be a WebAssembly.Module"));
            };
            instantiate(&module, args.get(1), "WebAssembly.Instance()")
        }
        "WebAssembly.Memory" => {
            let what = "WebAssembly.Memory()";
            if !matches!(desc, Some(Value::Object(_))) {
                return Err(type_error(&format!("{what}: Argument 0 must be a memory descriptor")));
            }
            let initial = descriptor_u32(desc, &["initial", "minimum"], what, true)?.unwrap_or(0);
            let maximum = descriptor_u32(desc, &["maximum"], what, false)?;
            if values::truthy(&descriptor_field(desc, "shared")?) {
                // As on the web: a shared memory states its maximum.
                let Some(maximum) = maximum else {
                    return Err(type_error(&format!("{what}: If shared is true, maximum property should be defined.")));
                };
                let ty = MemoryType::shared(initial, maximum).map_err(|e| error("RangeError", &format!("{what}: {e:#}")))?;
                let m = SharedMemory::new(&engine()?.engine, ty).map_err(|e| error("RangeError", &format!("{what}: could not allocate memory ({e:#})")))?;
                return with_ctx(|ctx| memory_value(ctx, Mem::Shared(m)));
            }
            let ty = MemoryType::new(initial, maximum).map_err(|e| error("RangeError", &format!("{what}: {e:#}")))?;
            with_ctx(|ctx| -> Result<Value, String> {
                let m = Memory::new(&mut *ctx, ty).map_err(|e| error("RangeError", &format!("{what}: could not allocate memory ({e:#})")))?;
                Ok(memory_value(ctx, Mem::Own(m)))
            })?
        }
        "WebAssembly.Table" => {
            let what = "WebAssembly.Table()";
            let element = objects::to_display(&descriptor_field(desc, "element")?);
            let Some(ValType::Ref(rt)) = val_type(&element) else {
                return Err(type_error(&format!("{what}: Descriptor property 'element' must be a WebAssembly reference type")));
            };
            let initial = descriptor_u32(desc, &["initial", "minimum"], what, true)?.unwrap_or(0);
            let maximum = descriptor_u32(desc, &["maximum"], what, false)?;
            let ty = TableType::new(rt.clone(), initial, maximum).map_err(|e| error("RangeError", &format!("{what}: {e:#}")))?;
            let init = args.get(1).cloned().unwrap_or_else(|| default_value(&ValType::Ref(rt.clone())));
            with_ctx(|ctx| -> Result<Value, String> {
                let mut scope = RootScope::new(&mut *ctx);
                let mut ctx = scope.as_context_mut();
                let init = to_ref(&mut ctx, &init, &rt)?;
                let t = Table::new(&mut ctx, ty, init).map_err(|e| error("RangeError", &format!("{what}: {e:#}")))?;
                Ok(table_value(t))
            })?
        }
        "WebAssembly.Global" => {
            let what = "WebAssembly.Global()";
            let value = objects::to_display(&descriptor_field(desc, "value")?);
            let Some(ty) = val_type(&value) else {
                return Err(type_error(&format!("{what}: Descriptor property 'value' must be a WebAssembly type")));
            };
            let mutable = matches!(descriptor_field(desc, "mutable")?, Value::Bool(true));
            let init = match args.get(1) {
                None | Some(Value::Undefined) => default_value(&ty),
                Some(v) => v.clone(),
            };
            let gt = GlobalType::new(ty.clone(), if mutable { Mutability::Var } else { Mutability::Const });
            with_ctx(|ctx| -> Result<Value, String> {
                let mut scope = RootScope::new(&mut *ctx);
                let mut ctx = scope.as_context_mut();
                let v = to_val(&mut ctx, &init, &ty)?;
                let g = Global::new(&mut ctx, gt, v).map_err(|e| type_error(&format!("{what}: {e:#}")))?;
                Ok(global_value(g))
            })?
        }
        _ => Err("not a constructor".into()),
    }
}

// ── members ──────────────────────────────────────────────────────────────

/// A property of a WebAssembly object (None: none such, or a method).
pub fn get(obj: Obj, name: &str) -> Result<Option<Value>, String> {
    Ok(match (obj, name) {
        (Obj::Instance(id), "exports") => STATE.with(|s| s.borrow().instances.get(&id).map(|(_, e)| Value::Object(*e))),
        (Obj::Memory(id), "buffer") => Some(with_ctx(|ctx| buffer(ctx, id))??),
        (Obj::Table(id), "length") => {
            let t = table_of(id)?;
            Some(Value::Number(with_ctx(|ctx| t.size(&*ctx))? as f64))
        }
        (Obj::Global(id), "value") => {
            let g = global_of(id)?;
            Some(with_ctx(|ctx| {
                let mut scope = RootScope::new(&mut *ctx);
                let mut ctx = scope.as_context_mut();
                let v = g.get(&mut ctx);
                from_val(&mut ctx, &v)
            })??)
        }
        (Obj::Func(id), "length") => {
            let f = func_of(id)?;
            Some(Value::Number(with_ctx(|ctx| f.ty(&*ctx).params().len())? as f64))
        }
        (Obj::Func(id), "name") => STATE.with(|s| s.borrow().funcs.get(&id).map(|(_, n)| Value::Str(n.clone()))),
        _ => None,
    })
}

pub fn set(obj: Obj, name: &str, value: &Value) -> Result<(), String> {
    match (obj, name) {
        (Obj::Global(id), "value") => {
            let g = global_of(id)?;
            with_ctx(|ctx| -> Result<(), String> {
                let ty = g.ty(&*ctx);
                if ty.mutability() == Mutability::Const {
                    return Err(type_error("WebAssembly.Global.value: Can't set the value of an immutable global."));
                }
                let mut scope = RootScope::new(&mut *ctx);
                let mut ctx = scope.as_context_mut();
                let v = to_val(&mut ctx, value, ty.content())?;
                g.set(&mut ctx, v).map_err(|e| type_error(&format!("{e:#}")))
            })?
        }
        _ => Err(format!("cannot set '{name}' on this WebAssembly object")),
    }
}

pub fn has_method(obj: Obj, name: &str) -> bool {
    match obj {
        Obj::Memory(_) => name == "grow",
        Obj::Table(_) => matches!(name, "get" | "set" | "grow"),
        Obj::Global(_) => name == "valueOf",
        Obj::Func(_) => matches!(name, "call" | "apply"),
        _ => false,
    }
}

/// An index argument (ToIndex: a non-negative integer below 2^32).
fn index_arg(v: Option<&Value>, what: &str) -> Result<u64, String> {
    let n = v.map(to_number).unwrap_or(f64::NAN);
    let n = if n.is_nan() { 0.0 } else { n.trunc() };
    if !(0.0..4294967296.0).contains(&n) {
        return Err(type_error(&format!("{what}: Argument 0 must be convertible to a valid number")));
    }
    Ok(n as u64)
}

pub fn call_method(obj_ref: u64, obj: Obj, name: &str, args: &[Value]) -> Result<Value, String> {
    match (obj, name) {
        (Obj::Memory(id), "grow") => {
            let what = "WebAssembly.Memory.grow()";
            let delta = index_arg(args.first(), what)?;
            let m = memory_of(id)?;
            with_ctx(|ctx| -> Result<Value, String> {
                let r = m.grow(&mut *ctx, delta);
                // A grow detaches the buffer, even a grow by 0 (as on the web); a shared memory's keeps its length.
                if let Some((buffer, _)) = STATE.with(|s| s.borrow().buffers.get(&id).copied()) {
                    retire(id, buffer, m.is_shared());
                }
                r.map(|old| Value::Number(old as f64)).map_err(|_| error("RangeError", &format!("{what}: Maximum memory size exceeded")))
            })?
        }
        (Obj::Table(id), "get") => {
            let what = "WebAssembly.Table.get()";
            let i = index_arg(args.first(), what)?;
            let t = table_of(id)?;
            with_ctx(|ctx| {
                let mut scope = RootScope::new(&mut *ctx);
                let mut ctx = scope.as_context_mut();
                match t.get(&mut ctx, i) {
                    Some(r) => from_ref(&mut ctx, r),
                    None => Err(error("RangeError", &format!("{what}: invalid address {i} in {} table of size {}", table_kind(&t, &ctx), t.size(&ctx)))),
                }
            })?
        }
        (Obj::Table(id), "set") => {
            let what = "WebAssembly.Table.set()";
            let i = index_arg(args.first(), what)?;
            let t = table_of(id)?;
            with_ctx(|ctx| {
                let mut scope = RootScope::new(&mut *ctx);
                let mut ctx = scope.as_context_mut();
                let ty = t.ty(&ctx);
                let elem = ty.element().clone();
                let v = args.get(1).cloned().unwrap_or_else(|| default_value(&ValType::Ref(elem.clone())));
                let r = to_ref(&mut ctx, &v, &elem)?;
                if i >= t.size(&ctx) {
                    return Err(error("RangeError", &format!("{what}: invalid address {i} in {} table of size {}", table_kind(&t, &ctx), t.size(&ctx))));
                }
                t.set(&mut ctx, i, r).map(|()| Value::Undefined).map_err(|e| type_error(&format!("{what}: {e:#}")))
            })?
        }
        (Obj::Table(id), "grow") => {
            let what = "WebAssembly.Table.grow()";
            let delta = index_arg(args.first(), what)?;
            let t = table_of(id)?;
            with_ctx(|ctx| {
                let mut scope = RootScope::new(&mut *ctx);
                let mut ctx = scope.as_context_mut();
                let elem = t.ty(&ctx).element().clone();
                let v = args.get(1).cloned().unwrap_or_else(|| default_value(&ValType::Ref(elem.clone())));
                let init = to_ref(&mut ctx, &v, &elem)?;
                t.grow(&mut ctx, delta, init).map(|old| Value::Number(old as f64)).map_err(|_| error("RangeError", &format!("{what}: failed to grow table by {delta}")))
            })?
        }
        (Obj::Global(_), "valueOf") => Ok(get(obj, "value")?.unwrap_or(Value::Undefined)),
        (Obj::Func(id), "call") => call(id, args.get(1..).unwrap_or(&[])),
        (Obj::Func(id), "apply") => {
            let list = match args.get(1) {
                Some(Value::Object(a)) if values::is_array(*a) => {
                    let n = match values::get(*a, "length")? {
                        Some(Value::Number(n)) => n as usize,
                        _ => 0,
                    };
                    (0..n).map(|i| objects::get(*a, &i.to_string())).collect::<Result<Vec<_>, _>>()?
                }
                _ => Vec::new(),
            };
            call(id, &list)
        }
        _ => {
            let _ = obj_ref;
            Err(format!("{name} is not a function"))
        }
    }
}

fn table_kind(t: &Table, ctx: &StoreContextMut<'_, ()>) -> &'static str {
    if is_extern_heap(t.ty(ctx).element()) { "externref" } else { "funcref" }
}
