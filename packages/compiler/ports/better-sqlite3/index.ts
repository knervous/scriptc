// better-sqlite3's API on node:sqlite: a typed port scriptw builds in place of the npm package, whose engine is a C++
// addon a native build can't load (src/frontend/typed-ports.ts). The common surface is served: `new Database(file,
// options)`, `prepare`, `exec`, `pragma`, `transaction` (its function, without the deferred, immediate and exclusive forms), `close`,
// and a statement's `run`, `get`, `all`, `iterate`, `pluck`, `raw`, `expand`, `columns` and `bind`. User functions,
// aggregates, virtual tables, `backup`, `serialize` and `loadExtension` throw, naming the method.
//
// Values bind as better-sqlite3 binds them: an integral number as INTEGER, any other number as REAL, a BigInt as
// INTEGER, a string as TEXT, a Uint8Array as BLOB, null as NULL; a first plain object binds named parameters by their
// bare names.
import { DatabaseSync, type StatementSync } from "node:sqlite";

type Bound = null | number | bigint | string | Uint8Array;
type Row = Record<string, unknown>;

export interface Options {
  readonly?: boolean;
  fileMustExist?: boolean;
  timeout?: number;
  verbose?: (sql: string) => void;
  nativeBinding?: string;
}

export interface RunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}

class SqliteError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = "SqliteError";
    this.code = code;
  }
}

/** node:sqlite's error as better-sqlite3 reports it (`code` is SQLite's, as `SQLITE_CONSTRAINT_UNIQUE`). */
function rethrow(e: unknown): never {
  if (e instanceof Error) {
    const errstr = (e as Error & { errstr?: unknown }).errstr;
    const code = typeof errstr === "string" && errstr !== "" ? `SQLITE_${errstr.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}` : "SQLITE_ERROR";
    if ((e as Error & { code?: unknown }).code === "ERR_SQLITE_ERROR") throw new SqliteError(e.message, code);
  }
  throw e;
}

/** A parameter as better-sqlite3 binds it: integral numbers as INTEGER (node:sqlite binds every number as REAL). */
function bound(v: unknown): Bound {
  if (typeof v === "number" && Number.isInteger(v) && Number.isSafeInteger(v)) return BigInt(v);
  if (typeof v === "boolean") throw new TypeError("SQLite3 can only bind numbers, strings, bigints, buffers, and null");
  return v as Bound;
}

function boundAll(params: readonly unknown[]): unknown[] {
  const out: unknown[] = [];
  for (const p of params) {
    if (p !== null && typeof p === "object" && !Array.isArray(p) && !(p instanceof Uint8Array)) {
      const named: Record<string, Bound> = {};
      for (const [k, v] of Object.entries(p as Record<string, unknown>)) named[k] = bound(v);
      out.push(named);
    } else if (Array.isArray(p)) {
      for (const v of p) out.push(bound(v));
    } else {
      out.push(bound(p));
    }
  }
  return out;
}

export class Statement {
  readonly database: Database;
  readonly source: string;
  readonly reader: boolean;
  private readonly stmt: StatementSync;
  private plucked = false;
  private rawRows = false;
  private expanded = false;
  private bindings: unknown[] | null = null;

  constructor(database: Database, stmt: StatementSync, source: string) {
    this.database = database;
    this.stmt = stmt;
    this.source = source;
    this.reader = stmt.columns().length > 0;
  }

  private params(args: readonly unknown[]): unknown[] {
    if (this.bindings !== null) {
      if (args.length > 0) throw new TypeError("This statement already has bound parameters");
      return this.bindings;
    }
    return boundAll(args);
  }

  private shape(row: unknown): unknown {
    if (row === undefined) return undefined;
    if (this.plucked) return Array.isArray(row) ? row[0] : Object.values(row as Row)[0];
    if (this.expanded && !this.rawRows) {
      const out: Record<string, Row> = {};
      const cols = this.stmt.columns();
      const values = Object.values(row as Row);
      cols.forEach((c, i) => {
        const table = c.table ?? "$";
        (out[table] ??= {})[c.name] = values[i];
      });
      return out;
    }
    return row;
  }

  run(...args: unknown[]): RunResult {
    this.database.trace(this.source);
    try {
      const r = this.stmt.run(...(this.params(args) as Bound[]));
      return { changes: Number(r.changes), lastInsertRowid: typeof r.lastInsertRowid === "bigint" && r.lastInsertRowid <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(r.lastInsertRowid) : r.lastInsertRowid };
    } catch (e) {
      rethrow(e);
    }
  }

  get(...args: unknown[]): unknown {
    if (!this.reader) throw new TypeError("This statement does not return data. Use run() instead");
    this.database.trace(this.source);
    try {
      return this.shape(this.stmt.get(...(this.params(args) as Bound[])));
    } catch (e) {
      rethrow(e);
    }
  }

  all(...args: unknown[]): unknown[] {
    if (!this.reader) throw new TypeError("This statement does not return data. Use run() instead");
    this.database.trace(this.source);
    try {
      return this.stmt.all(...(this.params(args) as Bound[])).map((r) => this.shape(r));
    } catch (e) {
      rethrow(e);
    }
  }

  *iterate(...args: unknown[]): IterableIterator<unknown> {
    for (const row of this.all(...args)) yield row;
  }

  pluck(toggle = true): this {
    this.plucked = toggle;
    if (toggle) this.rawRows = false;
    return this;
  }

  raw(toggle = true): this {
    this.rawRows = toggle;
    this.stmt.setReturnArrays(toggle);
    if (toggle) this.plucked = false;
    return this;
  }

  expand(toggle = true): this {
    this.expanded = toggle;
    return this;
  }

  safeIntegers(toggle = true): this {
    this.stmt.setReadBigInts(toggle);
    return this;
  }

  columns(): { name: string; column: string | null; table: string | null; database: string | null; type: string | null }[] {
    return this.stmt.columns().map((c) => ({ name: c.name, column: c.column, table: c.table, database: c.database, type: c.type }));
  }

  bind(...args: unknown[]): this {
    if (this.bindings !== null) throw new TypeError("The bind() method can only be invoked once per statement object");
    this.bindings = boundAll(args);
    return this;
  }
}


export default class Database {
  readonly name: string;
  readonly memory: boolean;
  readonly readonly: boolean;
  private db: DatabaseSync;
  private depth = 0;
  private readonly verbose: ((sql: string) => void) | undefined;

  constructor(filename: string | Uint8Array = "", options: Options = {}) {
    const name = typeof filename === "string" ? filename : new TextDecoder().decode(filename);
    this.name = name;
    this.memory = name === "" || name === ":memory:";
    this.readonly = options.readonly === true;
    this.verbose = options.verbose;
    if (options.fileMustExist && !this.memory) {
      // node:sqlite has no "must exist" flag: a read-only open fails for a missing file without creating it.
      try {
        new DatabaseSync(name, { readOnly: true }).close();
      } catch (e) {
        rethrow(e);
      }
    }
    // better-sqlite3 enforces foreign keys by default (its SQLite is built with SQLITE_DEFAULT_FOREIGN_KEYS=1), as
    // node:sqlite does.
    try {
      this.db = new DatabaseSync(this.memory ? ":memory:" : name, { readOnly: this.readonly, timeout: options.timeout ?? 5000, enableForeignKeyConstraints: true });
    } catch (e) {
      rethrow(e);
    }
  }

  get open(): boolean {
    return this.db.isOpen;
  }

  get inTransaction(): boolean {
    return this.db.isOpen && this.db.isTransaction;
  }

  /** `verbose`'s hook, called with each statement's text as it runs. */
  trace(sql: string): void {
    if (this.verbose) this.verbose(sql);
  }

  prepare(source: string): Statement {
    try {
      return new Statement(this, this.db.prepare(source), source);
    } catch (e) {
      rethrow(e);
    }
  }

  exec(source: string): this {
    this.trace(source);
    try {
      this.db.exec(source);
    } catch (e) {
      rethrow(e);
    }
    return this;
  }

  pragma(source: string, options: { simple?: boolean } = {}): unknown {
    const rows = this.prepare(`PRAGMA ${source}`);
    if (!rows.reader) {
      rows.run();
      return options.simple ? undefined : [];
    }
    return options.simple ? rows.pluck().get() : rows.all();
  }

  /** The function, run in a transaction (a savepoint when nested). better-sqlite3's function also carries `deferred`,
   * `immediate`, `exclusive` and `database`, which this one does not: a compiled function holds no properties. */
  transaction<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
    if (typeof fn !== "function") throw new TypeError("Expected first argument to be a function");
    const run = (begin: string) => (...args: A): R => {
      const nested = this.depth > 0;
      const savepoint = `\`_bs3.${this.depth}\``;
      this.exec(nested ? `SAVEPOINT ${savepoint}` : begin);
      this.depth++;
      try {
        const result = fn(...args);
        if (result !== null && typeof result === "object" && typeof (result as { then?: unknown }).then === "function") {
          throw new TypeError("Transaction function cannot return a promise");
        }
        this.depth--;
        this.exec(nested ? `RELEASE ${savepoint}` : "COMMIT");
        return result;
      } catch (e) {
        this.depth--;
        if (this.inTransaction) {
          if (nested) {
            this.exec(`ROLLBACK TO ${savepoint}`);
            this.exec(`RELEASE ${savepoint}`);
          } else {
            this.exec("ROLLBACK");
          }
        }
        throw e;
      }
    };
    return run("BEGIN");
  }

  close(): this {
    if (this.db.isOpen) this.db.close();
    return this;
  }

  defaultSafeIntegers(): this {
    throw new TypeError("better-sqlite3 on node:sqlite: defaultSafeIntegers() is not served; use statement.safeIntegers()");
  }

  function(name: string): this {
    throw new TypeError(`better-sqlite3 on node:sqlite: function('${name}') is not served`);
  }

  aggregate(name: string): this {
    throw new TypeError(`better-sqlite3 on node:sqlite: aggregate('${name}') is not served`);
  }

  table(name: string): this {
    throw new TypeError(`better-sqlite3 on node:sqlite: table('${name}') is not served`);
  }

  loadExtension(): this {
    throw new TypeError("better-sqlite3 on node:sqlite: loadExtension() is not served");
  }

  serialize(): Uint8Array {
    throw new TypeError("better-sqlite3 on node:sqlite: serialize() is not served");
  }

  backup(): Promise<never> {
    return Promise.reject(new TypeError("better-sqlite3 on node:sqlite: backup() is not served; use VACUUM INTO"));
  }

  unsafeMode(): this {
    return this;
  }
}

export { Database, SqliteError };
