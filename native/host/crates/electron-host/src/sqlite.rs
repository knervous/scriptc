//! Node's `node:sqlite` (`DatabaseSync`, `StatementSync`) on the native host, over the SQLite library the system
//! already has: `/usr/lib/libsqlite3.dylib` on macOS, `winsqlite3.dll` on Windows, `libsqlite3.so.0` on Linux. The
//! library is opened when the app opens its first database, so an app that never does loads nothing, and the
//! executable links no SQLite of its own.
//!
//! Served as Node 24 has it:
//! - `new DatabaseSync(path, options)`: `open`, `readOnly`, `enableForeignKeyConstraints`,
//!   `enableDoubleQuotedStringLiterals`, `timeout`, `readBigInts`, `returnArrays`, `allowBareNamedParameters`,
//!   `allowUnknownNamedParameters`; `open()`, `close()`, `exec(sql)`, `prepare(sql)`, `isOpen`, `isTransaction`,
//!   `location(name)`.
//! - A statement's `run`, `get`, `all`, `iterate` (a snapshot of the rows), `columns()`, `sourceSQL`, `expandedSQL`,
//!   `setReadBigInts`, `setReturnArrays`, `setAllowBareNamedParameters`, `setAllowUnknownNamedParameters`.
//! - Parameters: a first plain object binds named ones (`$x`, `:x`, `@x`, or bare `x`), the rest the anonymous `?`s;
//!   numbers bind as REAL, BigInts as INTEGER, strings as TEXT, typed arrays as BLOB, null as NULL. Columns read back
//!   as numbers (BigInts with readBigInts; an integer past 2^53 throws), strings, Uint8Arrays and null.
//! - Errors are Node's: `ERR_SQLITE_ERROR` with `errcode` and `errstr`, `ERR_INVALID_STATE` for a closed database.
//!
//! Not served (a note, or an error naming it): `function`, `aggregate`, `createSession`, `applyChangeset`,
//! `loadExtension`, `backup`, and `columns()`' table and database names.

use super::*;
use std::ffi::{CStr, CString, c_char, c_int, c_void};

type Db = *mut c_void;
type Stmt = *mut c_void;

const SQLITE_OK: c_int = 0;
const SQLITE_ROW: c_int = 100;
const SQLITE_DONE: c_int = 101;
const OPEN_READONLY: c_int = 0x1;
const OPEN_READWRITE: c_int = 0x2;
const OPEN_CREATE: c_int = 0x4;
const OPEN_URI: c_int = 0x40;
const DBCONFIG_DQS_DML: c_int = 1013;
const DBCONFIG_DQS_DDL: c_int = 1014;
/// SQLITE_TRANSIENT: SQLite copies the bound text or blob.
const TRANSIENT: isize = -1;

/// The library's functions this module calls.
struct Lib {
    open_v2: unsafe extern "C" fn(*const c_char, *mut Db, c_int, *const c_char) -> c_int,
    close_v2: unsafe extern "C" fn(Db) -> c_int,
    errmsg: unsafe extern "C" fn(Db) -> *const c_char,
    errstr: unsafe extern "C" fn(c_int) -> *const c_char,
    extended_errcode: unsafe extern "C" fn(Db) -> c_int,
    exec: unsafe extern "C" fn(Db, *const c_char, *const c_void, *mut c_void, *mut *mut c_char) -> c_int,
    free: unsafe extern "C" fn(*mut c_void),
    db_config: unsafe extern "C" fn(Db, c_int, ...) -> c_int,
    busy_timeout: unsafe extern "C" fn(Db, c_int) -> c_int,
    get_autocommit: unsafe extern "C" fn(Db) -> c_int,
    db_filename: unsafe extern "C" fn(Db, *const c_char) -> *const c_char,
    changes64: unsafe extern "C" fn(Db) -> i64,
    last_insert_rowid: unsafe extern "C" fn(Db) -> i64,
    prepare_v2: unsafe extern "C" fn(Db, *const c_char, c_int, *mut Stmt, *mut *const c_char) -> c_int,
    finalize: unsafe extern "C" fn(Stmt) -> c_int,
    reset: unsafe extern "C" fn(Stmt) -> c_int,
    clear_bindings: unsafe extern "C" fn(Stmt) -> c_int,
    step: unsafe extern "C" fn(Stmt) -> c_int,
    sql: unsafe extern "C" fn(Stmt) -> *const c_char,
    expanded_sql: unsafe extern "C" fn(Stmt) -> *mut c_char,
    bind_parameter_count: unsafe extern "C" fn(Stmt) -> c_int,
    bind_parameter_name: unsafe extern "C" fn(Stmt, c_int) -> *const c_char,
    bind_parameter_index: unsafe extern "C" fn(Stmt, *const c_char) -> c_int,
    bind_null: unsafe extern "C" fn(Stmt, c_int) -> c_int,
    bind_int64: unsafe extern "C" fn(Stmt, c_int, i64) -> c_int,
    bind_double: unsafe extern "C" fn(Stmt, c_int, f64) -> c_int,
    bind_text: unsafe extern "C" fn(Stmt, c_int, *const c_char, c_int, isize) -> c_int,
    bind_blob: unsafe extern "C" fn(Stmt, c_int, *const c_void, c_int, isize) -> c_int,
    column_count: unsafe extern "C" fn(Stmt) -> c_int,
    column_name: unsafe extern "C" fn(Stmt, c_int) -> *const c_char,
    column_decltype: unsafe extern "C" fn(Stmt, c_int) -> *const c_char,
    column_type: unsafe extern "C" fn(Stmt, c_int) -> c_int,
    column_int64: unsafe extern "C" fn(Stmt, c_int) -> i64,
    column_double: unsafe extern "C" fn(Stmt, c_int) -> f64,
    column_text: unsafe extern "C" fn(Stmt, c_int) -> *const u8,
    column_blob: unsafe extern "C" fn(Stmt, c_int) -> *const c_void,
    column_bytes: unsafe extern "C" fn(Stmt, c_int) -> c_int,
}

/// The system's SQLite, opened on first use (None, with the reason, when it has none).
fn lib() -> Result<&'static Lib, String> {
    static LIB: std::sync::OnceLock<Result<Lib, String>> = std::sync::OnceLock::new();
    LIB.get_or_init(load).as_ref().map_err(Clone::clone)
}

fn load() -> Result<Lib, String> {
    let names: &[&str] = if cfg!(target_os = "macos") {
        &["/usr/lib/libsqlite3.dylib", "libsqlite3.dylib"]
    } else if cfg!(windows) {
        &["winsqlite3.dll", "sqlite3.dll"]
    } else {
        &["libsqlite3.so.0", "libsqlite3.so"]
    };
    let handle = names.iter().find_map(|n| dl::open(n)).ok_or_else(|| format!("node:sqlite needs the system's SQLite library ({}), and this system has none", names[0]))?;
    macro_rules! sym {
        ($name:literal) => {{
            let p = dl::sym(handle, concat!($name, "\0"));
            if p.is_null() {
                return Err(format!("the system's SQLite library has no {}", $name));
            }
            // SAFETY: the symbol is SQLite's function of that name, whose C signature the field's type spells.
            unsafe { std::mem::transmute::<*mut c_void, _>(p) }
        }};
    }
    Ok(Lib {
        open_v2: sym!("sqlite3_open_v2"),
        close_v2: sym!("sqlite3_close_v2"),
        errmsg: sym!("sqlite3_errmsg"),
        errstr: sym!("sqlite3_errstr"),
        extended_errcode: sym!("sqlite3_extended_errcode"),
        exec: sym!("sqlite3_exec"),
        free: sym!("sqlite3_free"),
        db_config: sym!("sqlite3_db_config"),
        busy_timeout: sym!("sqlite3_busy_timeout"),
        get_autocommit: sym!("sqlite3_get_autocommit"),
        db_filename: sym!("sqlite3_db_filename"),
        changes64: sym!("sqlite3_changes64"),
        last_insert_rowid: sym!("sqlite3_last_insert_rowid"),
        prepare_v2: sym!("sqlite3_prepare_v2"),
        finalize: sym!("sqlite3_finalize"),
        reset: sym!("sqlite3_reset"),
        clear_bindings: sym!("sqlite3_clear_bindings"),
        step: sym!("sqlite3_step"),
        sql: sym!("sqlite3_sql"),
        expanded_sql: sym!("sqlite3_expanded_sql"),
        bind_parameter_count: sym!("sqlite3_bind_parameter_count"),
        bind_parameter_name: sym!("sqlite3_bind_parameter_name"),
        bind_parameter_index: sym!("sqlite3_bind_parameter_index"),
        bind_null: sym!("sqlite3_bind_null"),
        bind_int64: sym!("sqlite3_bind_int64"),
        bind_double: sym!("sqlite3_bind_double"),
        bind_text: sym!("sqlite3_bind_text"),
        bind_blob: sym!("sqlite3_bind_blob"),
        column_count: sym!("sqlite3_column_count"),
        column_name: sym!("sqlite3_column_name"),
        column_decltype: sym!("sqlite3_column_decltype"),
        column_type: sym!("sqlite3_column_type"),
        column_int64: sym!("sqlite3_column_int64"),
        column_double: sym!("sqlite3_column_double"),
        column_text: sym!("sqlite3_column_text"),
        column_blob: sym!("sqlite3_column_blob"),
        column_bytes: sym!("sqlite3_column_bytes"),
    })
}

#[cfg(unix)]
mod dl {
    use std::ffi::{CString, c_char, c_int, c_void};
    unsafe extern "C" {
        fn dlopen(path: *const c_char, mode: c_int) -> *mut c_void;
        fn dlsym(handle: *mut c_void, name: *const c_char) -> *mut c_void;
    }
    const RTLD_NOW: c_int = 2;
    pub fn open(name: &str) -> Option<*mut c_void> {
        let c = CString::new(name).ok()?;
        // SAFETY: a library name, loaded with its initializers run.
        let h = unsafe { dlopen(c.as_ptr(), RTLD_NOW) };
        (!h.is_null()).then_some(h)
    }
    pub fn sym(handle: *mut c_void, name: &str) -> *mut c_void {
        // SAFETY: `name` ends in NUL.
        unsafe { dlsym(handle, name.as_ptr().cast()) }
    }
}

#[cfg(windows)]
mod dl {
    use std::ffi::{CString, c_char, c_void};
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LoadLibraryA(name: *const c_char) -> *mut c_void;
        fn GetProcAddress(module: *mut c_void, name: *const c_char) -> *mut c_void;
    }
    pub fn open(name: &str) -> Option<*mut c_void> {
        let c = CString::new(name).ok()?;
        // SAFETY: a system library's name.
        let h = unsafe { LoadLibraryA(c.as_ptr()) };
        (!h.is_null()).then_some(h)
    }
    pub fn sym(handle: *mut c_void, name: &str) -> *mut c_void {
        // SAFETY: `name` ends in NUL.
        unsafe { GetProcAddress(handle, name.as_ptr().cast()) }
    }
}

// ---- state ---------------------------------------------------------------------------------------------------------

#[derive(Clone, Copy)]
struct Flags {
    read_big_ints: bool,
    return_arrays: bool,
    bare_named: bool,
    unknown_named: bool,
}

struct Database {
    handle: Db,
    path: String,
    read_only: bool,
    foreign_keys: bool,
    dqs: bool,
    timeout: c_int,
    flags: Flags,
}

struct Statement {
    db: u32,
    handle: Stmt,
    flags: Flags,
}

thread_local! {
    static DBS: RefCell<HashMap<u32, Database>> = RefCell::new(HashMap::new());
    static STMTS: RefCell<HashMap<u32, Statement>> = RefCell::new(HashMap::new());
    static NEXT: Cell<u32> = const { Cell::new(1) };
}

fn next() -> u32 {
    NEXT.with(|c| {
        let n = c.get();
        c.set(n + 1);
        n
    })
}

/// An Error with Node's `code`, and SQLite's `errcode` and `errstr` when given.
fn node_error(code: &str, message: &str, sqlite: Option<(c_int, String)>) -> String {
    let e = values::new_error("Error", message);
    if let Value::Object(r) = e {
        let _ = objects::set(r, "code", str_value(code));
        if let Some((errcode, errstr)) = sqlite {
            let _ = objects::set(r, "errcode", Value::Number(f64::from(errcode)));
            let _ = objects::set(r, "errstr", str_value(errstr));
        }
    }
    abi::throw(e)
}

fn sqlite_error(l: &Lib, db: Db) -> String {
    // SAFETY: an open connection; the strings are SQLite's own, read before the next call.
    let (message, errcode) = unsafe { (cstr((l.errmsg)(db)), (l.extended_errcode)(db)) };
    let errstr = unsafe { cstr((l.errstr)(errcode)) };
    node_error("ERR_SQLITE_ERROR", &message, Some((errcode, errstr)))
}

fn not_open() -> String {
    node_error("ERR_INVALID_STATE", "database is not open", None)
}

/// SAFETY: `p` is null or a NUL-terminated string.
unsafe fn cstr(p: *const c_char) -> String {
    if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() }
}

fn c_text(s: &str) -> Result<CString, String> {
    CString::new(s).map_err(|_| node_error("ERR_INVALID_ARG_VALUE", "The SQL text must not contain NUL characters", None))
}

// ---- DatabaseSync --------------------------------------------------------------------------------------------------

pub(crate) fn module_export(name: &str) -> Value {
    match name {
        "DatabaseSync" => named("DatabaseSync", || Kind::SqliteDatabaseCtor),
        "StatementSync" => named("StatementSync", || Kind::SqliteStatementCtor),
        "constants" => plain(&[("SQLITE_CHANGESET_OMIT", Value::Number(0.0)), ("SQLITE_CHANGESET_REPLACE", Value::Number(1.0)), ("SQLITE_CHANGESET_ABORT", Value::Number(2.0))]),
        "default" | "*" => named("sqlite", || Kind::Namespace("sqlite")),
        other => {
            note(&format!("sqlite.{other}"));
            Value::Undefined
        }
    }
}

pub(crate) fn construct_database(args: &[Value]) -> Result<Value, String> {
    let path = match arg(args, 0) {
        Value::Str(s) => s,
        Value::Object(r) if values::bytes_of(r).is_some() => values::bytes_of(r).map(|(_, b)| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default(),
        Value::Object(_) => {
            let href = field(&arg(args, 0), "href");
            match href.strip_prefix("file://") {
                Some(p) => p.to_string(),
                None => return Err(node_error("ERR_INVALID_ARG_TYPE", "The \"path\" argument must be a string, Uint8Array, or URL without null bytes.", None)),
            }
        }
        _ => return Err(node_error("ERR_INVALID_ARG_TYPE", "The \"path\" argument must be a string, Uint8Array, or URL without null bytes.", None)),
    };
    let options = arg(args, 1);
    let opt = |name: &str, default: bool| match member(&options, name) {
        Value::Bool(b) => b,
        _ => default,
    };
    let db = Database {
        handle: std::ptr::null_mut(),
        path,
        read_only: opt("readOnly", false),
        foreign_keys: opt("enableForeignKeyConstraints", true),
        dqs: opt("enableDoubleQuotedStringLiterals", false),
        timeout: number_or(&member(&options, "timeout"), 0.0).clamp(0.0, f64::from(c_int::MAX)) as c_int,
        flags: Flags { read_big_ints: opt("readBigInts", false), return_arrays: opt("returnArrays", false), bare_named: opt("allowBareNamedParameters", true), unknown_named: opt("allowUnknownNamedParameters", false) },
    };
    let n = next();
    DBS.with(|m| m.borrow_mut().insert(n, db));
    if opt("open", true) {
        open(n)?;
    }
    Ok(make(Kind::SqliteDatabase(n), false))
}

fn open(n: u32) -> Result<(), String> {
    let l = lib().map_err(|e| node_error("ERR_SQLITE_ERROR", &e, None))?;
    DBS.with(|m| {
        let mut m = m.borrow_mut();
        let Some(db) = m.get_mut(&n) else { return Err(not_open()) };
        if !db.handle.is_null() {
            return Err(node_error("ERR_INVALID_STATE", "database is already open", None));
        }
        let path = c_text(&db.path)?;
        let flags = if db.read_only { OPEN_READONLY } else { OPEN_READWRITE | OPEN_CREATE } | OPEN_URI;
        let mut handle: Db = std::ptr::null_mut();
        // SAFETY: SQLite's open; on failure the handle (when set) is closed below.
        let rc = unsafe { (l.open_v2)(path.as_ptr(), &mut handle, flags, std::ptr::null()) };
        if rc != SQLITE_OK {
            let e = if handle.is_null() { node_error("ERR_SQLITE_ERROR", &unsafe { cstr((l.errstr)(rc)) }, Some((rc, unsafe { cstr((l.errstr)(rc)) }))) } else { sqlite_error(l, handle) };
            if !handle.is_null() {
                unsafe { (l.close_v2)(handle) };
            }
            return Err(e);
        }
        // SAFETY: an open connection; db_config takes (op, int, int*).
        unsafe {
            let dqs = c_int::from(db.dqs);
            (l.db_config)(handle, DBCONFIG_DQS_DML, dqs, std::ptr::null_mut::<c_int>());
            (l.db_config)(handle, DBCONFIG_DQS_DDL, dqs, std::ptr::null_mut::<c_int>());
            if db.timeout > 0 {
                (l.busy_timeout)(handle, db.timeout);
            }
            let pragma = if db.foreign_keys { c"PRAGMA foreign_keys = ON" } else { c"PRAGMA foreign_keys = OFF" };
            (l.exec)(handle, pragma.as_ptr(), std::ptr::null(), std::ptr::null_mut(), std::ptr::null_mut());
        }
        db.handle = handle;
        Ok(())
    })
}

fn close(n: u32) -> Result<(), String> {
    let handle = DBS.with(|m| m.borrow_mut().get_mut(&n).map(|db| std::mem::replace(&mut db.handle, std::ptr::null_mut()))).unwrap_or(std::ptr::null_mut());
    if handle.is_null() {
        return Err(not_open());
    }
    let l = lib().map_err(|e| node_error("ERR_SQLITE_ERROR", &e, None))?;
    // Its statements are finalized first: a statement of a closed database throws.
    let stmts: Vec<Stmt> = STMTS.with(|m| {
        let mut m = m.borrow_mut();
        let mut out = Vec::new();
        for s in m.values_mut().filter(|s| s.db == n) {
            out.push(std::mem::replace(&mut s.handle, std::ptr::null_mut()));
        }
        out
    });
    // SAFETY: the connection's own statements, then the connection.
    unsafe {
        for s in stmts.into_iter().filter(|s| !s.is_null()) {
            (l.finalize)(s);
        }
        (l.close_v2)(handle);
    }
    Ok(())
}

fn handle_of(n: u32) -> Result<(Db, &'static Lib), String> {
    let handle = DBS.with(|m| m.borrow().get(&n).map(|db| db.handle)).unwrap_or(std::ptr::null_mut());
    if handle.is_null() {
        return Err(not_open());
    }
    Ok((handle, lib().map_err(|e| node_error("ERR_SQLITE_ERROR", &e, None))?))
}

pub(crate) fn database_get(n: u32, name: &str) -> Value {
    match name {
        "isOpen" => Value::Bool(DBS.with(|m| m.borrow().get(&n).is_some_and(|db| !db.handle.is_null()))),
        "isTransaction" => match handle_of(n) {
            // SAFETY: an open connection.
            Ok((h, l)) => Value::Bool(unsafe { (l.get_autocommit)(h) } == 0),
            Err(_) => Value::Bool(false),
        },
        _ => Value::Undefined,
    }
}

/// The names `database_call` answers (with EventEmitter's, which it falls back to).
pub(crate) const DATABASE_METHODS: &[&str] = &[
    "aggregate", "applyChangeset", "close", "createSession", "createTagStore", "enableLoadExtension", "exec", "function",
    "loadExtension", "location", "open", "prepare",
];

pub(crate) fn database_call(o: &Obj, n: u32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    Some(match name {
        "open" => open(n).map(|()| Value::Undefined),
        "close" => close(n).map(|()| Value::Undefined),
        "exec" => (|| {
            let (h, l) = handle_of(n)?;
            let sql = c_text(&text(args, 0))?;
            let mut err: *mut c_char = std::ptr::null_mut();
            // SAFETY: an open connection; SQLite's error text is freed with sqlite3_free.
            let rc = unsafe { (l.exec)(h, sql.as_ptr(), std::ptr::null(), std::ptr::null_mut(), &mut err) };
            if !err.is_null() {
                unsafe { (l.free)(err.cast()) };
            }
            if rc != SQLITE_OK {
                return Err(sqlite_error(l, h));
            }
            Ok(Value::Undefined)
        })(),
        "prepare" => (|| {
            let (h, l) = handle_of(n)?;
            let sql = c_text(&text(args, 0))?;
            let mut stmt: Stmt = std::ptr::null_mut();
            // SAFETY: an open connection; the statement is finalized with its database or when replaced.
            let rc = unsafe { (l.prepare_v2)(h, sql.as_ptr(), -1, &mut stmt, std::ptr::null_mut()) };
            if rc != SQLITE_OK {
                return Err(sqlite_error(l, h));
            }
            let flags = DBS.with(|m| m.borrow().get(&n).map(|db| db.flags)).unwrap_or(Flags { read_big_ints: false, return_arrays: false, bare_named: true, unknown_named: false });
            let s = next();
            STMTS.with(|m| m.borrow_mut().insert(s, Statement { db: n, handle: stmt, flags }));
            Ok(make(Kind::SqliteStatement(s), false))
        })(),
        "location" => (|| {
            let (h, l) = handle_of(n)?;
            let db_name = c_text(&match arg(args, 0) {
                Value::Str(s) => s,
                _ => "main".into(),
            })?;
            // SAFETY: an open connection.
            let p = unsafe { (l.db_filename)(h, db_name.as_ptr()) };
            let s = unsafe { cstr(p) };
            Ok(if s.is_empty() { Value::Null } else { str_value(s) })
        })(),
        "function" | "aggregate" | "createSession" | "applyChangeset" | "enableLoadExtension" | "loadExtension" | "createTagStore" => {
            Err(node_error("ERR_METHOD_NOT_IMPLEMENTED", &format!("DatabaseSync.prototype.{name}() is not served by the native host"), None))
        }
        _ => return emitter_call(o, name, args),
    })
}

// ---- StatementSync -------------------------------------------------------------------------------------------------

fn statement(s: u32) -> Result<(Stmt, Db, Flags, &'static Lib), String> {
    let (handle, db, flags) = STMTS.with(|m| m.borrow().get(&s).map(|st| (st.handle, st.db, st.flags))).unwrap_or((std::ptr::null_mut(), 0, Flags { read_big_ints: false, return_arrays: false, bare_named: true, unknown_named: false }));
    if handle.is_null() {
        return Err(node_error("ERR_INVALID_STATE", "statement has been finalized", None));
    }
    let (h, l) = handle_of(db)?;
    Ok((handle, h, flags, l))
}

/// Binds the call's parameters: a first plain object's named ones, the rest the anonymous ones in order.
fn bind(l: &Lib, stmt: Stmt, flags: Flags, args: &[Value]) -> Result<(), String> {
    // SAFETY: a prepared statement, reset before binding.
    unsafe {
        (l.reset)(stmt);
        (l.clear_bindings)(stmt);
    }
    let named = match args.first() {
        Some(v @ Value::Object(r)) if !values::is_array(*r) && values::bytes_of(*r).is_none() => Some(v.clone()),
        _ => None,
    };
    let anonymous = if named.is_some() { &args[1..] } else { args };
    if let Some(Value::Object(r)) = &named {
        for key in scriptc_host::core::objects::own_keys(*r) {
            let v = member(named.as_ref().unwrap_or(&Value::Undefined), &key);
            let index = |k: &str| -> c_int {
                let Ok(c) = CString::new(k) else { return 0 };
                // SAFETY: a prepared statement.
                unsafe { (l.bind_parameter_index)(stmt, c.as_ptr()) }
            };
            let mut i = index(&key);
            if i == 0 && flags.bare_named && !key.starts_with([':', '$', '@']) {
                i = [":", "$", "@"].iter().map(|p| index(&format!("{p}{key}"))).find(|&i| i != 0).unwrap_or(0);
            }
            if i == 0 {
                if flags.unknown_named {
                    continue;
                }
                return Err(node_error("ERR_INVALID_STATE", &format!("Unknown named parameter '{key}'"), None));
            }
            bind_value(l, stmt, i, &v)?;
        }
    }
    // SAFETY: a prepared statement.
    let count = unsafe { (l.bind_parameter_count)(stmt) };
    let mut i: c_int = 1;
    for v in anonymous {
        // The next anonymous parameter (`?`, or `?NNN`): named ones are bound above.
        while i <= count {
            // SAFETY: a parameter index in range.
            let name = unsafe { cstr((l.bind_parameter_name)(stmt, i)) };
            if name.is_empty() || name.starts_with('?') {
                break;
            }
            i += 1;
        }
        if i > count {
            return Err(node_error("ERR_SQLITE_ERROR", "column index out of range", Some((25, "column index out of range".into()))));
        }
        bind_value(l, stmt, i, v)?;
        i += 1;
    }
    Ok(())
}

fn bind_value(l: &Lib, stmt: Stmt, i: c_int, v: &Value) -> Result<(), String> {
    // SAFETY: a prepared statement and an index SQLite answered; text and blobs are copied (SQLITE_TRANSIENT).
    let rc = unsafe {
        match v {
            Value::Null => (l.bind_null)(stmt, i),
            Value::Number(n) => (l.bind_double)(stmt, i, *n),
            Value::BigInt(objects::BigInt::Small(n)) => (l.bind_int64)(stmt, i, *n),
            Value::BigInt(objects::BigInt::Big(_)) => return Err(node_error("ERR_INVALID_ARG_VALUE", &format!("BigInt value is too large to bind to parameter {i}"), None)),
            Value::Str(s) => (l.bind_text)(stmt, i, s.as_ptr().cast(), c_int::try_from(s.len()).unwrap_or(c_int::MAX), TRANSIENT),
            Value::Object(r) if values::bytes_of(*r).is_some() => {
                let (_, data) = values::bytes_of(*r).unwrap_or((0, Vec::new()));
                (l.bind_blob)(stmt, i, data.as_ptr().cast(), c_int::try_from(data.len()).unwrap_or(c_int::MAX), TRANSIENT)
            }
            _ => return Err(node_error("ERR_INVALID_ARG_TYPE", &format!("Provided value cannot be bound to SQLite parameter {i}."), None)),
        }
    };
    if rc != SQLITE_OK {
        return Err(node_error("ERR_SQLITE_ERROR", "the value could not be bound", Some((rc, String::new()))));
    }
    Ok(())
}

fn column(l: &Lib, stmt: Stmt, i: c_int, flags: Flags) -> Result<Value, String> {
    // SAFETY: a statement on a row, and a column index below its count; the text and blob are copied at once.
    unsafe {
        Ok(match (l.column_type)(stmt, i) {
            1 => {
                let n = (l.column_int64)(stmt, i);
                if flags.read_big_ints {
                    Value::BigInt(objects::BigInt::Small(n))
                } else if n.unsigned_abs() > (1u64 << 53) - 1 {
                    return Err(node_error("ERR_OUT_OF_RANGE", &format!("Value is too large to be represented as a JavaScript number: {n}"), None));
                } else {
                    Value::Number(n as f64)
                }
            }
            2 => Value::Number((l.column_double)(stmt, i)),
            3 => {
                let p = (l.column_text)(stmt, i);
                let len = usize::try_from((l.column_bytes)(stmt, i)).unwrap_or(0);
                str_value(if p.is_null() { String::new() } else { String::from_utf8_lossy(std::slice::from_raw_parts(p, len)).into_owned() })
            }
            4 => {
                let p = (l.column_blob)(stmt, i);
                let len = usize::try_from((l.column_bytes)(stmt, i)).unwrap_or(0);
                values::new_bytes(values::U8, if p.is_null() { Vec::new() } else { std::slice::from_raw_parts(p.cast::<u8>(), len).to_vec() })
            }
            _ => Value::Null,
        })
    }
}

/// The statement's current row: an object by column name, or an array with returnArrays.
fn row(l: &Lib, stmt: Stmt, flags: Flags) -> Result<Value, String> {
    // SAFETY: a statement on a row.
    let count = unsafe { (l.column_count)(stmt) };
    let mut cells = Vec::with_capacity(usize::try_from(count).unwrap_or(0));
    for i in 0..count {
        cells.push(column(l, stmt, i, flags)?);
    }
    if flags.return_arrays {
        return Ok(array(&cells));
    }
    let names: Vec<String> = (0..count).map(|i| unsafe { cstr((l.column_name)(stmt, i)) }).collect();
    let props: Vec<(&str, Value)> = names.iter().map(String::as_str).zip(cells).collect();
    Ok(plain(&props))
}

/// Runs the statement to its end, keeping up to `limit` rows.
fn rows(s: u32, args: &[Value], limit: usize) -> Result<Vec<Value>, String> {
    let (stmt, db, flags, l) = statement(s)?;
    bind(l, stmt, flags, args)?;
    let mut out = Vec::new();
    loop {
        // SAFETY: a bound statement.
        match unsafe { (l.step)(stmt) } {
            SQLITE_ROW => {
                if out.len() < limit {
                    out.push(row(l, stmt, flags)?);
                } else {
                    break;
                }
            }
            SQLITE_DONE => break,
            _ => {
                let e = sqlite_error(l, db);
                unsafe { (l.reset)(stmt) };
                return Err(e);
            }
        }
    }
    // SAFETY: the statement, done with.
    unsafe { (l.reset)(stmt) };
    Ok(out)
}

pub(crate) fn statement_get(s: u32, name: &str) -> Value {
    let Ok((stmt, _, _, l)) = statement(s) else { return Value::Undefined };
    match name {
        // SAFETY: a prepared statement; the expanded text is freed with sqlite3_free.
        "sourceSQL" => str_value(unsafe { cstr((l.sql)(stmt)) }),
        "expandedSQL" => unsafe {
            let p = (l.expanded_sql)(stmt);
            let s = cstr(p);
            if !p.is_null() {
                (l.free)(p.cast());
            }
            str_value(s)
        },
        _ => Value::Undefined,
    }
}

/// The names `statement_call` answers (with EventEmitter's, which it falls back to).
pub(crate) const STATEMENT_METHODS: &[&str] = &[
    "all", "columns", "get", "iterate", "run", "setAllowBareNamedParameters", "setAllowUnknownNamedParameters",
    "setReadBigInts", "setReturnArrays",
];

pub(crate) fn statement_call(o: &Obj, s: u32, name: &str, args: &[Value]) -> Option<Result<Value, String>> {
    let set = |f: fn(&mut Flags, bool)| -> Result<Value, String> {
        let on = matches!(arg(args, 0), Value::Bool(true));
        STMTS.with(|m| m.borrow_mut().get_mut(&s).map(|st| f(&mut st.flags, on)));
        Ok(Value::Undefined)
    };
    Some(match name {
        "run" => (|| {
            let (stmt, db, flags, l) = statement(s)?;
            bind(l, stmt, flags, args)?;
            // SAFETY: a bound statement, stepped to its end.
            loop {
                match unsafe { (l.step)(stmt) } {
                    SQLITE_ROW => continue,
                    SQLITE_DONE => break,
                    _ => {
                        let e = sqlite_error(l, db);
                        unsafe { (l.reset)(stmt) };
                        return Err(e);
                    }
                }
            }
            let (changes, rowid) = unsafe { ((l.changes64)(db), (l.last_insert_rowid)(db)) };
            unsafe { (l.reset)(stmt) };
            let num = |n: i64| if flags.read_big_ints { Value::BigInt(objects::BigInt::Small(n)) } else { Value::Number(n as f64) };
            Ok(plain(&[("changes", num(changes)), ("lastInsertRowid", num(rowid))]))
        })(),
        "get" => rows(s, args, 1).map(|mut r| r.pop().unwrap_or(Value::Undefined)),
        "all" => rows(s, args, usize::MAX).map(|r| array(&r)),
        "iterate" => rows(s, args, usize::MAX).map(values::new_snapshot_iterator),
        "columns" => (|| {
            let (stmt, _, _, l) = statement(s)?;
            // SAFETY: a prepared statement.
            let count = unsafe { (l.column_count)(stmt) };
            let cols: Vec<Value> = (0..count)
                .map(|i| {
                    let (name, decl) = unsafe { (cstr((l.column_name)(stmt, i)), (l.column_decltype)(stmt, i)) };
                    let decl = if decl.is_null() { Value::Null } else { str_value(unsafe { cstr(decl) }) };
                    plain(&[("column", Value::Null), ("database", Value::Null), ("name", str_value(name)), ("table", Value::Null), ("type", decl)])
                })
                .collect();
            Ok(array(&cols))
        })(),
        "setReadBigInts" => set(|f, on| f.read_big_ints = on),
        "setReturnArrays" => set(|f, on| f.return_arrays = on),
        "setAllowBareNamedParameters" => set(|f, on| f.bare_named = on),
        "setAllowUnknownNamedParameters" => set(|f, on| f.unknown_named = on),
        _ => return emitter_call(o, name, args),
    })
}

pub(crate) fn new_statement_refused() -> Result<Value, String> {
    Err(node_error("ERR_ILLEGAL_CONSTRUCTOR", "Illegal constructor", None))
}
