/* Number shadows: an unboxed f64 alongside a dynamic local that mostly holds
 * numbers it gets from untyped arithmetic or element reads, and gives to
 * arithmetic and number stores (native dyn, every function that is neither
 * async nor a generator). The int shadows' design (int-shadow.ts) with an f64:
 *
 *   const a11 = ae[ 0 ], b11 = be[ 0 ];    // number-keyed element reads
 *   te[ 0 ] = a11 * b11 + a12 * b21;        // an arithmetic tree into an element
 *
 * Untyped JavaScript gives such locals no type, so every definition boxes its
 * number and every arithmetic operand unboxes it again. A shadowed local L
 * keeps, next to its dyn wasm local d, an f64 n and two flags:
 *
 *   k   1 when n holds L's value (a number);
 *   ds  1 when d is stale (L was last defined from a number with no box); then k is 1.
 *
 * A definition that can come out as a number (an arithmetic tree of + - * /,
 * a number-keyed element read, a number, another shadowed local) stores n and
 * sets k (and ds when no box exists); any other definition stores d and clears
 * both. A use that consumes a number (an arithmetic operand, the value of a
 * number-keyed element write; a number check reads it too, though it does not
 * count for choosing the local) reads n while k is 1 and d otherwise;
 * any other use reads d, boxing n first (and keeping the box) while ds is 1.
 * Every write keeps the triple consistent, so the shadow is exact whatever the
 * control flow.
 *
 * Shadowed: plain dyn locals (not parameters, not boxed, not captured: the
 * scope environments' cells are their own representation) that the body names
 * only by reading, declaring or assigning them, with at least one number use,
 * no more other uses than number uses, and a number definition. */
import type { IrExpr, IrFunction } from "../../ir/ir.js";

const ARITH = new Set(["+", "-", "*", "/"]);
/** An untyped + - * / node (the emitter's arithmetic trees). */
export const arithmeticNode = (e: IrExpr | undefined): e is IrExpr & { kind: "libCall" } =>
  !!e && e.kind === "libCall" && (e.fn === "dyn.add" && e.args.length === 2 ||
    e.fn === "dyn.arithmetic" && e.args.length === 3 && e.args[2]!.kind === "strLit" && ARITH.has(e.args[2]!.value));
/** A number-keyed element read of an untyped value. */
export const numberKeyedRead = (e: IrExpr | undefined): boolean =>
  !!e && e.kind === "call" && (e.callee === "%dyn.class.index.get" || e.callee === "%dyn.class.index.getOptional") && e.args.length === 2 && e.args[1]!.type.kind === "f64";

export function computeNumShadows(f: IrFunction, exclude: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  if (f.async || f.generator) return out;
  const params = new Set(f.params.map(p => p.localId));
  const captures = new Set((f.captures ?? []).map(c => c.localId));
  const candidates = new Set(f.locals.filter(l => l.type.kind === "dyn" && !l.boxed && !captures.has(l.id) && !params.has(l.id) && !exclude.has(l.id)).map(l => l.id));
  if (!candidates.size) return out;
  const isRef = (e: IrExpr | undefined): e is IrExpr & { kind: "varRef" } => e?.kind === "varRef" && candidates.has(e.localId);

  // One pass, by position (a lowering may share one varRef node between two places, so node identity cannot classify a
  // use): definitions, copies, number uses (arithmetic operands, the value of a number-keyed element write) and every
  // other use. A statement-position seqExpr's result is not read (the emitter drops it unevaluated).
  const excluded = new Set<string>();
  const defs: { id: string; value: IrExpr }[] = [];
  const copies: { from: string; to: string }[] = [];
  const numberUses = new Map<string, number>(), dynUses = new Map<string, number>();
  const bump = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);
  const visit = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { for (const x of n) visit(x); return; }
    const o = n as Record<string, unknown> & { kind?: string; localId?: string };
    const e = o as unknown as IrExpr;
    if (o.kind === "varRef") { if (isRef(e)) bump(dynUses, e.localId); return; }
    if (typeof o.catchLocalId === "string") excluded.add(o.catchLocalId);
    if (typeof o.localId === "string" && candidates.has(o.localId)) {
      if (o.kind === "varDecl" || o.kind === "assign") {
        const value = (o.kind === "varDecl" ? o.init : o.value) as IrExpr | null | undefined;
        if (value) {
          defs.push({ id: o.localId, value });
          if (isRef(value)) { copies.push({ from: value.localId, to: o.localId }); return; }
          visit(value);
        }
        return;
      }
      excluded.add(o.localId);
    }
    if (o.kind === "exprStmt") { const x = o["expr"] as IrExpr; if (x.kind === "seqExpr" && x.result.kind === "varRef") { visit(x.stmts); return; } }
    if (arithmeticNode(e)) { for (const a of e.args.slice(0, 2)) { if (isRef(a)) bump(numberUses, a.localId); else visit(a); } return; }
    if (e.kind === "call" && e.callee === "%dyn.class.index.set" && e.args.length === 3 && e.args[1]!.type.kind === "f64" && isRef(e.args[2])) {
      visit(e.args[0]); visit(e.args[1]); bump(numberUses, (e.args[2] as IrExpr & { kind: "varRef" }).localId); return;
    }
    for (const k in o) if (k !== "loc" && k !== "type") { const v = o[k]; if (v && typeof v === "object") visit(v); }
  };
  visit(f.body);
  for (const id of excluded) candidates.delete(id);
  const numberDef = (value: IrExpr, shadowed: Set<string>): boolean => arithmeticNode(value) || numberKeyedRead(value) ||
    value.kind === "dynFrom" && value.value.type.kind === "f64" || value.kind === "varRef" && shadowed.has(value.localId);
  // Fixpoint over copies, from every candidate shadowed (as the int shadows' rounds): a copy is a number use of its
  // source when its target is shadowed, and a number definition of its target when its source is.
  let shadowed = new Set(candidates);
  for (let round = 0; round < 8; round++) {
    const next = new Set<string>();
    for (const id of candidates) {
      let nums = numberUses.get(id) ?? 0, others = dynUses.get(id) ?? 0;
      for (const c of copies) if (c.from === id) { if (shadowed.has(c.to)) nums++; else others++; }
      if (!nums || others > nums) continue;
      if (defs.some(d => d.id === id && numberDef(d.value, shadowed))) next.add(id);
    }
    const same = next.size === shadowed.size && [...next].every(x => shadowed.has(x));
    shadowed = next;
    if (same) break;
  }
  for (const id of shadowed) out.add(id);
  return out;
}
