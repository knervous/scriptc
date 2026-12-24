/* The functions a signature adapter is likely to adapt (native dyn).
 *
 * `const update = () => { ... }` in a slot typed `(context: Context) => void` becomes a closure that holds the function and calls it without the
 * argument: a second closure and environment to load, and a second indirect call, each time the slot is called. JavaScript has none of that. Where
 * the adapter only leaves parameters (and perhaps a result) out, and the function is one the program makes in sight of the conversion, the
 * emitter makes a closure of the function's own environment instead, whose code is an entry of the slot's type that ignores the rest
 * (emitter.ts, `adaptedInPlace`).
 *
 * This module finds the candidates: it follows the adapter's argument back through locals, captures, conditionals, unions and the helpers
 * the front end puts in between, to closure expressions. It may miss one or name one that never arrives; the emitted code compares the function's
 * code slot, and anything else takes the adapter as before.
 *
 * Pure function of the IR: only type imports. */
import type { IrExpr, IrFunction, IrModule, IrStmt, IrType } from "../../ir/ir.js";
import { everyStmtList } from "../../ir/traverse.js";

type FuncType = IrType & { kind: "func" };

/** An adapter that calls the function it holds with its own first parameters and nothing else. */
export interface DroppingAdapter { helper: string; from: FuncType; to: FuncType }

/** Whether `impl`, the body of an adapter closure over `captured`, only leaves trailing parameters (and a result) out. */
export function dropsParameters(impl: IrFunction, captured: string, to: FuncType, same: (a: IrType, b: IrType) => boolean): FuncType | null {
  const held = impl.captures?.find((c) => c.localId === captured)?.type;
  if (held?.kind !== "func" || impl.captures!.length !== 1 || impl.async || impl.generator || held.params.length > to.params.length || held.params.length > impl.params.length) return null;
  const last = impl.body[impl.body.length - 1], first = impl.body[0];
  const call = first?.kind === "return" && impl.body.length === 1 ? first.value : first?.kind === "exprStmt" && (impl.body.length === 1 || (impl.body.length === 2 && last?.kind === "return" && last.value === null)) ? first.expr : null;
  if (call?.kind !== "callValue" || call.callee.kind !== "varRef" || call.callee.localId !== captured || call.args.length !== held.params.length) return null;
  if (call.receiver !== undefined && !(call.receiver.kind === "libCall" && call.receiver.fn === "dyn.this")) return null;
  if (!call.args.every((a, i) => a.kind === "varRef" && a.localId === impl.params[i]!.localId && same(held.params[i]!, to.params[i]!))) return null;
  return first?.kind === "return" ? (same(held.ret, to.ret) ? held : null) : to.ret.kind === "void" ? held : null;
}

/** Per adapter helper (`%fn.adapt.N`), the functions that may reach it, at most `most` each. */
export function adapterOrigins(mod: IrModule, helpers: ReadonlySet<string>, most: number): Map<string, string[]> {
  const functions = new Map(mod.functions.map((f) => [f.name, f]));
  /** By function and local, what is written into it; by helper, its calls; by closure code, the functions that make it. */
  const writes = new Map<string, Map<string, IrExpr[]>>(), calls = new Map<string, { fn: string; args: readonly IrExpr[] }[]>(), makers = new Map<string, Set<string>>();
  const helperLike = (name: string): boolean => name.startsWith("%union.") || name.startsWith("%fn.");
  for (const f of mod.functions) {
    const own = new Map<string, IrExpr[]>();
    writes.set(f.name, own);
    const write = (id: string, value: IrExpr | null | undefined): void => {
      if (!value || (value.type.kind !== "func" && value.type.kind !== "union")) return;
      const list = own.get(id);
      if (list) list.push(value); else own.set(id, [value]);
    };
    everyStmtList(f.body, {
      expr: (e) => {
        if (e.kind === "closure") { let m = makers.get(e.fnName); if (!m) makers.set(e.fnName, m = new Set()); m.add(f.name); }
        else if (e.kind === "assignExpr") write(e.localId, e.value);
        else if (e.kind === "call" && helperLike(e.callee)) { let l = calls.get(e.callee); if (!l) calls.set(e.callee, l = []); l.push({ fn: f.name, args: e.args }); }
        return true;
      },
      stmt: (s: IrStmt) => { if (s.kind === "varDecl") write(s.localId, s.init); else if (s.kind === "assign") write(s.localId, s.value); return true; },
    });
  }
  const out = new Map<string, string[]>();
  for (const helper of helpers) {
    const found = new Set<string>(), seen = new Set<string>();
    const local = (fn: string, id: string, depth: number): void => {
      const key = `${fn} ${id}`;
      if (seen.has(key) || depth > 12) return;
      seen.add(key);
      for (const value of writes.get(fn)?.get(id) ?? []) trace(value, fn, depth + 1);
      const f = functions.get(fn);
      if (f?.captures?.some((c) => c.localId === id)) for (const maker of makers.get(fn) ?? []) local(maker, id, depth + 1);
      const at = f?.params.findIndex((p) => p.localId === id) ?? -1;
      if (at >= 0 && helperLike(fn)) for (const call of calls.get(fn) ?? []) if (call.args[at]) trace(call.args[at]!, call.fn, depth + 1);
    };
    const trace = (e: IrExpr, fn: string, depth: number): void => {
      if (depth > 12 || found.size >= most) return;
      switch (e.kind) {
        case "closure": if (e.adapts !== true) found.add(e.fnName); return;
        case "varRef": local(fn, e.localId, depth); return;
        case "ternary": trace(e.then, fn, depth + 1); trace(e.else_, fn, depth + 1); return;
        case "nullish": case "logical": trace(e.left, fn, depth + 1); trace(e.right, fn, depth + 1); return;
        case "unionWrap": case "unionNarrow": trace(e.value, fn, depth + 1); return;
        case "seqExpr": trace(e.result, fn, depth + 1); return;
        case "call": if (e.callee.startsWith("%union.") && e.args.length === 1) trace(e.args[0]!, fn, depth + 1); return;
        default: return;
      }
    };
    for (const call of calls.get(helper) ?? []) if (call.args[0]) trace(call.args[0], call.fn, 0);
    if (found.size > 0) out.set(helper, [...found]);
  }
  return out;
}
