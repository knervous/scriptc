/* Exact store pairs (WasmGC). Two consecutive element stores to one Float32Array or Float64Array at indexes `X + k`
 * and `X + k + 1`, both proven in range (a bounds version's copy, ir/typed-array-bounds.ts, or an int32 loop copy,
 * loop-i32.ts), whose values are expressions of one shape over locals and literals:
 *   dst[d + c]     = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
 *   dst[d + c + 1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
 * are computed in the two lanes of one f64x2 and stored together. Lane 0 computes the first store's value and lane 1
 * the second's, each the IEEE double operations the scalar code performs, in its order (no fusion, no reassociation:
 * f64x2.add, sub, mul, div, neg and the UNARY Math functions are the scalar instruction in each lane), and a
 * Float32Array store rounds each lane once (f32x4.demote_f64x2_zero), as a scalar store rounds; the elements stored
 * are the scalar code's, bit for bit, NaN payloads and -0 included.
 *
 * The order is the scalar code's too. The values read only locals and literals: no element, no call, nothing a store
 * can change. Whatever they read was read, into a local, by an earlier statement, before either store ran, so
 * computing the second value before the first store lands changes nothing even where `dst` is an input at an
 * overlapping offset (a 4x4 product's `dst` may be `a` or `b`). The two stores then write two adjacent elements at once
 * (store64_lane for f32, v128.store for f64) where the scalar code writes one and then the other with nothing between.
 * A store whose value reads an element is never paired.
 *
 * Leaves: a literal or a local in both lanes is a splat; two different locals (or a local and a literal) are one vector
 * built with replace_lane. A leaf whose locals a loop does not write is built once before that loop (invariantLeaves;
 * the emitter keeps it in a local the pair reads), else at the store. A 4x4 product's four rows then take half its
 * multiplies, adds and roundings. Not paired: stores whose NaNs the backend canonicalizes (math=strict, the math
 * library), or a pair with no arithmetic (two plain copies gain nothing). SCRIPTC_WASMGC_NO_STORE_PAIRS=1 turns the
 * pairs off. */
import binaryen from "binaryen";
import type { IrExpr, IrStmt } from "../../ir/ir.js";
import { everyStmtList } from "../../ir/traverse.js";
import { UNARY } from "./loop-lanes.js";

type BytesSet = IrStmt & { kind: "bytesSet" };
type Leaf = (IrExpr & { kind: "varRef" }) | (IrExpr & { kind: "numLit" });

export interface StorePairsContext {
  m: binaryen.Module;
  /** Whether the store is proven in range (stored with no compare). */
  proven(s: BytesSet): boolean;
  /** Whether a number local can be a leaf: a local or parameter only the function's own statements write (not boxed,
   * captured or TDZ-checked), read as a plain value. */
  laneLocal(id: string): boolean;
  /** A local's number (f64) value. */
  number(e: IrExpr & { kind: "varRef" }): number;
  /** The first store's element address less its constant offset, and that offset in elements (the store's split
   * index, provenIndex in the emitter). */
  address(s: BytesSet): { address: () => number; offset: number };
  /** A leaf vector built before an enclosing loop (invariantLeaves), by its key, or null. */
  hoisted(key: string): number | null;
}

/** A pair of stores the backend writes as one, with its element kind and its leaves (lane 0, lane 1) in order. */
export interface StorePair { first: BytesSet; second: BytesSet; elem: "f32" | "f64"; leaves: [Leaf, Leaf][] }

const ARITH = new Set(["+", "-", "*", "/"]);
const PURE_INDEX_OPS = new Set(["+", "-", "*", "|", "&", "^", "<<", ">>", ">>>"]);

/** An index sum's literal part and its other terms, as provenIndex splits it (`(j + c) + 1`: [j, c] and 1). */
function split(e: IrExpr): { terms: IrExpr[]; k: number } {
  const terms: IrExpr[] = [];
  let k = 0;
  const walk = (x: IrExpr): void => {
    if (x.kind === "bin" && x.op === "+" && x.type.kind === "f64") { walk(x.left); walk(x.right); }
    else if (x.kind === "numLit" && Number.isSafeInteger(x.value) && !Object.is(x.value, -0)) k += x.value;
    else terms.push(x);
  };
  walk(e);
  return { terms, k };
}

/** An index term both stores may evaluate once: no write, no call, no element read (its value is the same twice). */
function pureTerm(e: IrExpr): boolean {
  if (e.kind === "numLit" || e.kind === "varRef") return true;
  if (e.kind === "bin") return PURE_INDEX_OPS.has(e.op) && pureTerm(e.left) && pureTerm(e.right);
  if (e.kind === "unary") return e.op === "-" && pureTerm(e.operand);
  return false;
}

/** A canonical text of an expression without its source locations. */
function keyOf(e: IrExpr): string {
  return JSON.stringify(e, (k, v) => (k === "loc" ? undefined : typeof v === "number" && !Number.isFinite(v) ? String(v) : Object.is(v, -0) ? "-0" : v));
}

const leafText = (e: Leaf): string => e.kind === "varRef" ? `v:${e.localId}` : `n:${Object.is(e.value, -0) ? "-0" : String(e.value)}`;
/** The key of a leaf vector (lane 0, lane 1). */
export const leafKey = (x: Leaf, y: Leaf): string => `${leafText(x)}|${leafText(y)}`;

/** Whether `a` then `b` (consecutive statements) are a store pair, with its leaves; null when not. */
export function storePair(a: IrStmt, b: IrStmt, ctx: StorePairsContext): StorePair | null {
  if (a.kind !== "bytesSet" || b.kind !== "bytesSet") return null;
  if (a.arr.kind !== "varRef" || b.arr.kind !== "varRef" || a.arr.localId !== b.arr.localId || a.arr.type.kind !== "bytes") return null;
  const elem = (a.arr.type as { elem?: string }).elem;
  if (elem !== "f32" && elem !== "f64") return null;
  if (a.index.type.kind !== "f64" || b.index.type.kind !== "f64" || a.value.type.kind !== "f64" || b.value.type.kind !== "f64") return null;
  if (!ctx.proven(a) || !ctx.proven(b)) return null;
  // Adjacent elements: the same terms, literal parts k and k + 1.
  const ia = split(a.index), ib = split(b.index);
  if (ib.k !== ia.k + 1 || ia.terms.length !== ib.terms.length || !ia.terms.every(pureTerm)) return null;
  if (!ia.terms.every((t, n) => keyOf(t) === keyOf(ib.terms[n]!))) return null;
  // Values of one shape over leaves, with some arithmetic.
  const leaves: [Leaf, Leaf][] = [];
  let ops = 0;
  const leaf = (e: IrExpr): e is Leaf => e.kind === "numLit" || (e.kind === "varRef" && e.type.kind === "f64" && ctx.laneLocal(e.localId));
  const shape = (x: IrExpr, y: IrExpr): boolean => {
    if (x.type.kind !== "f64" || y.type.kind !== "f64") return false;
    if (leaf(x) && leaf(y)) { leaves.push([x, y]); return true; }
    if (x.kind === "bin" && y.kind === "bin") return x.op === y.op && ARITH.has(x.op) && (ops++, shape(x.left, y.left) && shape(x.right, y.right));
    if (x.kind === "unary" && y.kind === "unary") return x.op === "-" && y.op === "-" && (ops++, shape(x.operand, y.operand));
    if (x.kind === "libCall" && y.kind === "libCall") {
      return x.fn === y.fn && UNARY[x.fn] !== undefined && x.args.length === 1 && y.args.length === 1 && (ops++, shape(x.args[0]!, y.args[0]!));
    }
    return false;
  };
  if (!shape(a.value, b.value) || ops === 0) return null;
  return { first: a, second: b, elem, leaves };
}

/** A leaf vector: a splat when both lanes are one local or one literal, else lane 0's value with lane 1's replaced. */
export function leafVector(x: Leaf, y: Leaf, ctx: StorePairsContext): number {
  const { m } = ctx;
  const scalar = (e: Leaf): number => e.kind === "numLit" ? m.f64.const(e.value) : ctx.number(e);
  const same = x.kind === "varRef" ? y.kind === "varRef" && x.localId === y.localId : y.kind === "numLit" && Object.is(x.value, y.value);
  return same ? m.f64x2.splat(scalar(x)) : m.f64x2.replace_lane(m.f64x2.splat(scalar(x)), 1, scalar(y));
}

/** The pair's two stores as one: both values in lanes (each lane its store's scalar operations), then both elements. */
export function emitStorePair(pair: StorePair, ctx: StorePairsContext): number {
  const { m } = ctx;
  const lane = (x: IrExpr, y: IrExpr): number => {
    if ((x.kind === "numLit" || x.kind === "varRef") && (y.kind === "numLit" || y.kind === "varRef")) {
      return ctx.hoisted(leafKey(x as Leaf, y as Leaf)) ?? leafVector(x as Leaf, y as Leaf, ctx);
    }
    if (x.kind === "bin" && y.kind === "bin") {
      const l = lane(x.left, y.left), r = lane(x.right, y.right);
      return x.op === "+" ? m.f64x2.add(l, r) : x.op === "-" ? m.f64x2.sub(l, r) : x.op === "*" ? m.f64x2.mul(l, r) : m.f64x2.div(l, r);
    }
    if (x.kind === "unary" && y.kind === "unary") return m.f64x2.neg(lane(x.operand, y.operand));
    const cx = x as IrExpr & { kind: "libCall" }, cy = y as IrExpr & { kind: "libCall" };
    return UNARY[cx.fn]!(m, lane(cx.args[0]!, cy.args[0]!));
  };
  const value = lane(pair.first.value, pair.second.value);
  const at = ctx.address(pair.first);
  return pair.elem === "f32"
    ? m.v128.store64_lane(at.offset * 4, 4, 0, at.address(), m.f32x4.demote_f64x2_zero(value))
    : m.v128.store(at.offset * 8, 8, at.address(), value);
}

/** The statement lists under `stmts`, `stmts` first (the lists a pair can sit in). */
function listsOf(stmts: IrStmt[], out: IrStmt[][] = []): IrStmt[][] {
  out.push(stmts);
  for (const s of stmts) {
    switch (s.kind) {
      case "block": listsOf(s.body, out); break;
      case "if": listsOf(s.then, out); if (s.else_) listsOf(s.else_, out); break;
      case "for": case "while": case "doWhile": listsOf(s.body, out); break;
      default: break;
    }
  }
  return out;
}

/** The locals a statement writes anywhere in it: assignments, declarations, increments. */
export function writtenIn(s: IrStmt): Set<string> {
  const out = new Set<string>();
  everyStmtList([s], {
    expr: (e) => { if (e.kind === "assignExpr" || e.kind === "incDec") out.add(e.localId); return true; },
    stmt: (st) => {
      if (st.kind === "varDecl" || st.kind === "assign" || st.kind === "forOf") out.add(st.localId);
      else if (st.kind === "tryCatch" && st.catchLocalId) out.add(st.catchLocalId);
      return true;
    },
  });
  return out;
}

/** The leaf vectors of the store pairs inside `loop`, at any depth, whose locals the loop does not write and that are
 * not plain literals: each is the same vector at every store, so it is built once before the loop. */
export function invariantLeaves(loop: IrStmt & { body: IrStmt[] }, ctx: StorePairsContext): { key: string; x: Leaf; y: Leaf }[] {
  const written = writtenIn(loop), out = new Map<string, { key: string; x: Leaf; y: Leaf }>();
  for (const list of listsOf(loop.body)) {
    for (let i = 0; i + 1 < list.length; i++) {
      const pair = storePair(list[i]!, list[i + 1]!, ctx);
      if (!pair) continue;
      i++;
      for (const [x, y] of pair.leaves) {
        if (x.kind === "numLit" && y.kind === "numLit") continue;
        if ((x.kind === "varRef" && written.has(x.localId)) || (y.kind === "varRef" && written.has(y.localId))) continue;
        const key = leafKey(x, y);
        if (!out.has(key)) out.set(key, { key, x, y });
      }
    }
  }
  return [...out.values()];
}
