import { F64, type IrExpr, type IrFunction, type IrLocal, type IrModule, type IrStmt } from "./ir.js";
import { runsNoUserCode } from "./integer-limit-loops-wasmgc.js";
import { everyExpr, everyStmtList, transformStmt } from "./traverse.js";

/** Loop-invariant Math calls (WasmGC backend only; the native backend does not run this pass).
 *
 * A `Math.sin(z * k - t)` inside `for (let x = 0; ...)` that reads nothing the loop writes has the same value on
 * every iteration, yet each iteration calls the routine again. This pass computes such an expression once, into a new
 * local declared just before the loop, and the loop reads the local. Math's functions (all but Math.random) are pure
 * and never throw, and the expression is the same operations on the same values, so the loop sees the very doubles it
 * computed before (an expression in a branch the loop may never take costs one evaluation at most, and changes
 * nothing). Inner loops go first, so an expression invariant in an outer loop as well moves out of that one too.
 *
 * An expression qualifies when it calls a Math function (cheaper ones are left to the engine), is built only from
 * numbers, locals, arithmetic and Math calls, and every local it reads is one the loop never writes (a parameter or a
 * local the loop does not assign or declare). A boxed local (a closure's captured binding) qualifies only when,
 * besides, the loop runs no code of the program's own (runsNoUserCode), so nothing in it can write the binding.
 * Identical expressions in one loop share one local. SCRIPTC_WASMGC_NO_INVARIANT_MATH=1 turns it off. */

type Loop = IrStmt & { kind: "for" | "while" };

export function hoistInvariantMath(mod: IrModule): IrModule {
  if (typeof process !== "undefined" && process.env?.["SCRIPTC_WASMGC_NO_INVARIANT_MATH"] === "1") return mod;
  let changed = false;
  const functions = mod.functions.map((fn) => {
    const next = rewriteFunction(fn);
    if (next !== fn) changed = true;
    return next;
  });
  return changed ? { ...mod, functions } : mod;
}

/** A pure Math function: Math.random is the one that is not. */
const pureMath = (e: IrExpr): boolean => e.kind === "libCall" && e.fn.startsWith("math.") && e.fn !== "math.random";

/** The locals a loop writes: assignments, increments, declarations (its own counter and body locals). */
function writtenIn(stmts: readonly IrStmt[]): Set<string> {
  const out = new Set<string>();
  everyStmtList([...stmts], {
    expr: (e) => { if (e.kind === "assignExpr" || e.kind === "incDec") out.add(e.localId); return true; },
    stmt: (s) => { const id = (s as { localId?: unknown }).localId; if (typeof id === "string" && s.kind !== "exprStmt") out.add(id); return true; },
  });
  return out;
}

/** A canonical text of an expression without its source locations, to find identical ones. */
function keyOf(e: IrExpr): string {
  return JSON.stringify(e, (k, v) => (k === "loc" ? undefined : typeof v === "number" && !Number.isFinite(v) ? String(v) : Object.is(v, -0) ? "-0" : v));
}

function rewriteFunction(fn: IrFunction): IrFunction {
  if (fn.async || fn.generator || fn.paramModes?.includes("arguments")) return fn;
  const locals = new Map(fn.locals.map((l) => [l.id, l]));
  const used = new Set(fn.locals.map((l) => l.id));
  const added: IrLocal[] = [];
  let changed = false;

  /** Hoists out of `loop` (whose own lists are already rewritten): the declarations to put before it, and the loop. */
  const hoist = (loop: Loop): { decls: IrStmt[]; loop: IrStmt } => {
    const region = [loop];
    let hasCall = false;
    everyStmtList(region, { expr: (e) => { if (pureMath(e)) hasCall = true; return !hasCall; }, stmt: () => !hasCall });
    if (!hasCall) return { decls: [], loop };
    const written = writtenIn(region);
    let pure: boolean | null = null;
    const invariantLocal = (id: string): boolean => {
      const l = locals.get(id);
      if (l === undefined || l.tdz || written.has(id)) return false;
      return !l.boxed || (pure ??= runsNoUserCode(region));
    };
    /** Whether `e` is built only from numbers, invariant locals, arithmetic and pure Math calls. */
    const invariant = (e: IrExpr): boolean => everyExpr(e, {
      expr: (x) => {
        switch (x.kind) {
          case "numLit": return true;
          case "varRef": return x.type.kind === "f64" && invariantLocal(x.localId);
          case "bin": return x.type.kind === "f64";
          case "unary": return x.op === "-" && x.type.kind === "f64";
          case "libCall": return pureMath(x) && x.type.kind === "f64";
          default: return false;
        }
      },
      stmt: () => false,
    });
    const containsCall = (e: IrExpr): boolean => !everyExpr(e, { expr: (x) => !pureMath(x), stmt: () => true });
    const decls: IrStmt[] = [];
    const byKey = new Map<string, string>();
    const rewritten = transformStmt(loop, {
      expr: (e) => {
        if (e.type.kind !== "f64" || !containsCall(e) || !invariant(e)) return e;
        const key = keyOf(e);
        let id = byKey.get(key);
        if (id === undefined) {
          let fresh = `%invariant.${used.size}`;
          while (used.has(fresh)) fresh = `${fresh}_`;
          used.add(fresh);
          id = fresh;
          byKey.set(key, id);
          added.push({ id, name: "invariant", type: F64, mutable: false });
          decls.push({ kind: "varDecl", localId: id, init: e, loc: e.loc });
        }
        return { kind: "varRef", localId: id, type: F64, loc: e.loc };
      },
      stmt: (s) => s,
    });
    if (decls.length === 0) return { decls: [], loop };
    changed = true;
    return { decls, loop: rewritten };
  };

  const list = (stmts: IrStmt[]): IrStmt[] => {
    let out: IrStmt[] | null = null;
    stmts.forEach((s, k) => {
      const inner = descend(s);
      const result = inner.kind === "for" || inner.kind === "while" ? hoist(inner as Loop) : { decls: [], loop: inner };
      if (result.loop !== s || result.decls.length) { out ??= stmts.slice(0, k); }
      out?.push(...result.decls, result.loop);
    });
    return out ?? stmts;
  };
  const descend = (s: IrStmt): IrStmt => {
    switch (s.kind) {
      case "if": { const then = list(s.then), else_ = s.else_ === null ? null : list(s.else_); return then === s.then && else_ === s.else_ ? s : { ...s, then, else_ }; }
      case "block": { const body = list(s.body); return body === s.body ? s : { ...s, body }; }
      case "for": case "while": case "doWhile": case "forOf": { const body = list(s.body); return body === s.body ? s : ({ ...s, body } as IrStmt); }
      default: return s;
    }
  };
  const body = list(fn.body);
  if (!changed) return fn;
  return { ...fn, body, locals: [...fn.locals, ...added] };
}
