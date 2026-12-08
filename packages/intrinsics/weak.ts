/* @scriptc-intrinsics weak/1 */
/* Objects by number, weakly: the table a binding to an engine in C (or another
 * wasm module) keeps when the engine knows its objects by handle. The table
 * finds the live wrapper of a handle without keeping it alive, and reports
 * the handle of each wrapper that is gone, so the engine's object can be
 * released. A callback that captures the wrapper it is set on is then
 * ordinary garbage once nothing else reaches the two.
 *
 * Deaths are reported only inside `set` and `flush`, on the caller's stack:
 * never from a collection, a finalizer or a release. A program that makes
 * objects and drops them in one long loop stays level because of `set`; one
 * that stops making them calls `flush` at a point of its own (once a frame).
 *
 * When an object dies is the target's: natively with its last reference, or
 * at a pass of the cycle collector when it is part of a cycle (a turn of the
 * event loop runs one); on WasmGC and in JavaScript when the engine's
 * collector finds it.
 *
 * The bodies below keep their objects (a plain Map) and stand for the real
 * ones in the compiler's analyses: every call to them is lowered, natively to
 * the runtime's table (scr_weak_ids.c) and on WasmGC to the host's
 * (WeakRef and FinalizationRegistry), or refused. The plain-JavaScript entry
 * is weak.engine.mjs. */

function weakOpen(): number { return 0; }
function weakHold<T extends object>(held: Map<number, T>, table: number, id: number, target: T): void { held.set(id, target); }
function weakHas(table: number, id: number): boolean { return table !== table && id !== id; }
function weakFind<T extends object>(held: Map<number, T>, table: number, id: number): T { return held.get(id)!; }
/** The next id whose object is gone, or NaN. */
function weakDead(table: number): number { return table - table + NaN; }
function weakSize(table: number): number { return table; }

/** A weak table from numbers to instances of a class. It lives as long as the program: make one per engine, not one
 * per object. */
export class WeakIds<T extends object> {
  private readonly held = new Map<number, T>();
  private readonly table: number = weakOpen();
  private readonly dead: (id: number) => void;
  /** `dead` is called with the number of each object that is gone, once, from `set` or `flush`. */
  constructor(dead: (id: number) => void) { this.dead = dead; }
  /** Entries whose object has not been found dead. */
  get size(): number { return weakSize(this.table); }
  /** Enters `target` under `id` (any number but NaN), replacing an entry of that number, whose object is then not
   * reported, even when it is already gone. */
  set(id: number, target: T): void {
    if (id !== id) throw new RangeError("WeakIds: NaN is not an id");
    weakHold(this.held, this.table, id, target);
    this.flush();
  }
  /** The live object under `id`. */
  get(id: number): T | undefined { return weakHas(this.table, id) ? weakFind(this.held, this.table, id) : undefined; }
  /** Reports the objects that are gone since the last `set` or `flush`. */
  flush(): void {
    const dead = this.dead;
    for (let id = weakDead(this.table); id === id; id = weakDead(this.table)) if (!weakHas(this.table, id)) dead(id);
  }
}
