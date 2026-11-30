import { keyedHelperName } from "./stable-names.js";
import { BOOL, DYN, F64, STRING, VOID, canDynCheckTo, isUnitType, shapeHasAccessorSlots, typeKey, type IrExpr, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import { countedFor, numLit, varRef } from "../../ir/build.js";
import type { Lowerer } from "./lowerer.js";
import { dynUndefinedExpr } from "./lowerer.js";
import { nativeDyn } from "../browser-target.js";

/** structuredClone of a statically typed value: a fresh deep copy built from
 * the type itself — scalars and unit arms by value, arrays element by element,
 * fixed records field by field, unions by arm. One interned helper per type
 * (recursive types call their own helper), so the copy shares nothing with
 * the original. Null when some part of the type has no structured-clone copy
 * here (class instances, functions, maps, index-signature records, ...). */
const helpersByLowerer = new WeakMap<Lowerer, Map<string, string>>();

function isScalar(t: IrType): boolean {
  return t.kind === "f64" || t.kind === "string" || t.kind === "bool" || isUnitType(t);
}

function cloneable(lowerer: Lowerer, t: IrType, seen: Set<string>): boolean {
  if (isScalar(t)) return true;
  const key = typeKey(t);
  if (seen.has(key)) return true;
  seen.add(key);
  switch (t.kind) {
    case "array": return cloneable(lowerer, t.elem, seen);
    case "record": {
      const shape = lowerer.shapes.get(t.shapeId);
      if (!shape || shapeHasAccessorSlots(shape)) return false;
      // A pure index-signature record (`Record<string, T>`): its keys in insertion order, each value cloned at T.
      if (shape.indexValue !== undefined) return shape.fields.length === 0 && !shape.tuple && cloneable(lowerer, shape.indexValue, seen);
      return shape.fields.every((f) => cloneable(lowerer, f.type, seen));
    }
    // A Map or Set is cloned only as the value itself (deepCloneValue): a collection reached through another value could
    // be reached twice, and the clone has no identity memo for collections.
    case "map": case "set": return false;
    case "union": {
      const def = lowerer.unions.get(t.unionId);
      // A class-instance arm (interface class arms) clones by the structured clone algorithm itself (a plain object of
      // its own data properties), checked back into the union: see helperFor.
      return !!def && def.arms.every((a) => cloneable(lowerer, a, seen) || classArmByDyn(lowerer, t, a));
    }
    default: return false;
  }
}

/** One clone root's memo: the reference types (arrays and records) its copy can reach, in a fixed order, each with an
 * identity map from a source value to its copy. The structured clone algorithm copies each object once: a value
 * reached again (a shared reference, a cycle) is its first copy. Every helper of a root takes the root's maps after
 * its argument, so helpers are interned per root and type. */
interface CloneRoot { key: string; memoTypes: IrType[]; index: Map<string, number> }

function memoTypesOf(lowerer: Lowerer, t: IrType, out: IrType[], seen: Set<string>): void {
  if (isScalar(t)) return;
  const key = typeKey(t);
  if (seen.has(key)) return;
  seen.add(key);
  switch (t.kind) {
    case "array": out.push(t); memoTypesOf(lowerer, t.elem, out, seen); return;
    case "record": {
      out.push(t);
      const shape = lowerer.shapes.get(t.shapeId)!;
      if (shape.indexValue !== undefined) memoTypesOf(lowerer, shape.indexValue, out, seen);
      for (const f of shape.fields) memoTypesOf(lowerer, f.type, out, seen);
      return;
    }
    case "union": for (const a of lowerer.unions.get(t.unionId)?.arms ?? []) if (a.kind !== "object") memoTypesOf(lowerer, a, out, seen); return;
    case "map": memoTypesOf(lowerer, t.value, out, seen); return;
    default: return;
  }
}

const memoMapType = (t: IrType): IrType => ({ kind: "map", key: t, value: t });
const memoParam = (i: number): string => `m.${i}`;

/** The IR expression for the clone of `value`, or null when not cloneable. */
export function deepCloneValue(lowerer: Lowerer, value: IrExpr, loc: SrcLoc): IrExpr | null {
  if (isScalar(value.type)) return value;
  // The value itself a Map with scalar keys (they are their own copies) and cloneable values, or a Set of scalars.
  const rootCollection = value.type.kind === "map" ? isScalar(value.type.key) && (isScalar(value.type.value) || cloneable(lowerer, value.type.value, new Set()))
    : value.type.kind === "set" ? isScalar(value.type.elem) : false;
  if (!rootCollection && !cloneable(lowerer, value.type, new Set())) return null;
  const memoTypes: IrType[] = [];
  memoTypesOf(lowerer, value.type, memoTypes, new Set());
  const root: CloneRoot = { key: typeKey(value.type), memoTypes, index: new Map(memoTypes.map((m, i) => [typeKey(m), i])) };
  return { kind: "call", callee: rootFor(lowerer, root, value.type, loc), args: [value], type: value.type, loc };
}

/** `%clone.root:<type>(a)`: the root's maps, then its helper. */
function rootFor(lowerer: Lowerer, root: CloneRoot, t: IrType, loc: SrcLoc): string {
  let cache = helpersByLowerer.get(lowerer);
  if (!cache) helpersByLowerer.set(lowerer, cache = new Map());
  const key = `root\0${root.key}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const name = keyedHelperName(lowerer, "%clone.root", root.key);
  cache.set(key, name);
  const locals = [{ id: "a.0", name: "a", type: t, mutable: false }, ...root.memoTypes.map((m, i) => ({ id: memoParam(i), name: `memo${i}`, type: memoMapType(m), mutable: false }))];
  const body: IrStmt[] = [
    ...root.memoTypes.map((m, i): IrStmt => ({ kind: "varDecl", localId: memoParam(i), init: { kind: "mapNew", type: memoMapType(m), loc }, loc })),
    { kind: "return", value: { kind: "call", callee: helperFor(lowerer, root, t, loc), args: [varRef("a.0", t, loc), ...memoArgs(root, loc)], type: t, loc }, loc },
  ];
  lowerer.liftedFns.push({ name, params: [{ localId: "a.0", name: "a", type: t }], returnType: t, locals, body, loc });
  return name;
}

const memoArgs = (root: CloneRoot, loc: SrcLoc): IrExpr[] => root.memoTypes.map((m, i) => varRef(memoParam(i), memoMapType(m), loc));

function cloneInner(lowerer: Lowerer, root: CloneRoot, value: IrExpr, loc: SrcLoc): IrExpr {
  if (isScalar(value.type)) return value;
  return { kind: "call", callee: helperFor(lowerer, root, value.type, loc), args: [value, ...memoArgs(root, loc)], type: value.type, loc };
}

function helperFor(lowerer: Lowerer, root: CloneRoot, t: IrType, loc: SrcLoc): string {
  let cache = helpersByLowerer.get(lowerer);
  if (!cache) helpersByLowerer.set(lowerer, cache = new Map());
  const key = `${root.key}\0${typeKey(t)}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const name = keyedHelperName(lowerer, "%clone.deep", key);
  cache.set(key, name);
  const arg = (): IrExpr => varRef("a.0", t, loc);
  const locals: { id: string; name: string; type: IrType; mutable: boolean }[] = [{ id: "a.0", name: "a", type: t, mutable: true },
    ...root.memoTypes.map((m, i) => ({ id: memoParam(i), name: `memo${i}`, type: memoMapType(m), mutable: false }))];
  const params = [{ localId: "a.0", name: "a", type: t }, ...root.memoTypes.map((m, i) => ({ localId: memoParam(i), name: `memo${i}`, type: memoMapType(m) }))];
  // A reference type: a value already copied (shared, or a cycle back to an ancestor) is its copy; a new copy is recorded
  // before its contents are cloned.
  const slot = root.index.get(typeKey(t));
  const memo = (): IrExpr => varRef(memoParam(slot!), memoMapType(t), loc);
  const seenFirst: IrStmt[] = slot === undefined ? [] : (() => {
    const opt = lowerer.withUndefinedArm(t) as Extract<IrType, { kind: "union" }>;
    const hit: IrExpr = { kind: "unionNarrow", unionId: opt.unionId, tag: lowerer.armTag(opt.unionId, t), type: t, loc,
      value: { kind: "mapIntrinsic", method: "get", receiver: memo(), args: [arg()], type: opt, loc } };
    return [{ kind: "if", cond: { kind: "mapIntrinsic", method: "has", receiver: memo(), args: [arg()], type: BOOL, loc }, then: [{ kind: "return", value: hit, loc }], else_: null, loc }];
  })();
  const record = (out: IrExpr): IrStmt[] => slot === undefined ? [] : [{ kind: "exprStmt", expr: { kind: "mapIntrinsic", method: "set", receiver: memo(), args: [arg(), out], type: VOID, loc }, loc }];
  let body: IrStmt[];
  if (t.kind === "array") {
    const outT = t;
    locals.push({ id: "out.0", name: "out", type: outT, mutable: false }, { id: "n.0", name: "n", type: F64, mutable: false }, { id: "i.0", name: "i", type: F64, mutable: true });
    body = [
      ...seenFirst,
      { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: outT, loc }, loc },
      ...record(varRef("out.0", outT, loc)),
      { kind: "varDecl", localId: "n.0", init: { kind: "arrIntrinsic", method: "length", receiver: arg(), args: [], type: F64, loc }, loc },
      {
        kind: "for",
        init: { kind: "varDecl", localId: "i.0", init: numLit(0, loc), loc },
        cond: { kind: "bin", op: "<", left: varRef("i.0", F64, loc), right: varRef("n.0", F64, loc), type: BOOL, loc },
        update: { kind: "assign", localId: "i.0", value: { kind: "bin", op: "+", left: varRef("i.0", F64, loc), right: numLit(1, loc), type: F64, loc }, loc },
        body: [{
          kind: "exprStmt",
          expr: {
            kind: "arrIntrinsic", method: "push", receiver: varRef("out.0", outT, loc),
            args: [cloneInner(lowerer, root, { kind: "arrayGet", arr: arg(), index: varRef("i.0", F64, loc), type: t.elem, loc }, loc)],
            type: F64, loc,
          },
          loc,
        }],
        loc,
      },
      { kind: "return", value: varRef("out.0", outT, loc), loc },
    ];
  } else if (t.kind === "record" && lowerer.shapes.get(t.shapeId)!.indexValue !== undefined) {
    // Record<string, T>: a fresh empty record, then every own key (insertion order) set to the clone of its value.
    const indexValue = lowerer.shapes.get(t.shapeId)!.indexValue!;
    const ksT: IrType = { kind: "array", elem: STRING };
    locals.push({ id: "out.0", name: "out", type: t, mutable: false }, { id: "ks.0", name: "ks", type: ksT, mutable: false },
      { id: "n.0", name: "n", type: F64, mutable: false }, { id: "i.0", name: "i", type: F64, mutable: true }, { id: "k.0", name: "k", type: STRING, mutable: true });
    const ks = varRef("ks.0", ksT, loc), k = varRef("k.0", STRING, loc);
    body = [
      ...seenFirst,
      { kind: "varDecl", localId: "out.0", init: { kind: "recordLit", fields: [], type: t, loc }, loc },
      ...record(varRef("out.0", t, loc)),
      { kind: "varDecl", localId: "ks.0", init: { kind: "recordOvfKeys", obj: arg(), shapeId: t.shapeId, type: ksT, loc }, loc },
      { kind: "varDecl", localId: "n.0", init: { kind: "arrIntrinsic", method: "length", receiver: ks, args: [], type: F64, loc }, loc },
      {
        kind: "for",
        init: { kind: "varDecl", localId: "i.0", init: numLit(0, loc), loc },
        cond: { kind: "bin", op: "<", left: varRef("i.0", F64, loc), right: varRef("n.0", F64, loc), type: BOOL, loc },
        update: { kind: "assign", localId: "i.0", value: { kind: "bin", op: "+", left: varRef("i.0", F64, loc), right: numLit(1, loc), type: F64, loc }, loc },
        body: [
          { kind: "assign", localId: "k.0", value: { kind: "arrayGet", arr: ks, index: varRef("i.0", F64, loc), type: STRING, loc }, loc },
          { kind: "recordKeySet", obj: varRef("out.0", t, loc), shapeId: t.shapeId, key: k,
            value: cloneInner(lowerer, root, { kind: "recordKeyGet", obj: arg(), shapeId: t.shapeId, key: k, overflowOnly: true, type: indexValue, loc }, loc), loc },
        ],
        loc,
      },
      { kind: "return", value: varRef("out.0", t, loc), loc },
    ];
  } else if (t.kind === "record") {
    const shape = lowerer.shapes.get(t.shapeId)!;
    // A record built from untyped data keeps the source's undeclared keys: those clone through the dyn algorithm (every own key), checked back into the type.
    const viaDyn: IrStmt[] = nativeDyn() && !shape.tuple && !shape.indexValue && canDynCheckTo(t, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
      ? [{
        kind: "if", loc, else_: null,
        cond: { kind: "libCall", fn: "record.hasSrc", args: [arg()], type: BOOL, loc },
        then: [{ kind: "return", loc, value: { kind: "dynCheck", type: t, loc,
          value: { kind: "libCall", fn: "dyn.structuredClone", args: [{ kind: "dynFrom", value: arg(), type: DYN, loc }, dynUndefinedExpr(loc)], type: DYN, loc } } }],
      }] : [];
    // The copy starts as a shallow one (each field already of its type, a cycle's target included), is recorded, then
    // each field that is not a scalar takes its clone.
    const read = (f: { name: string; type: IrType }): IrExpr => ({ kind: "recordGet", obj: arg(), shapeId: t.shapeId, field: f.name, type: f.type, loc });
    locals.push({ id: "out.0", name: "out", type: t, mutable: false });
    const out = (): IrExpr => varRef("out.0", t, loc);
    body = [...viaDyn, ...seenFirst,
      { kind: "varDecl", localId: "out.0", init: { kind: "recordLit", fields: shape.fields.map((f) => ({ name: f.name, value: read(f) })), type: t, loc }, loc },
      ...record(out()),
      ...shape.fields.filter((f) => !isScalar(f.type)).map((f): IrStmt => ({ kind: "recordSet", obj: out(), shapeId: t.shapeId, field: f.name, value: cloneInner(lowerer, root, read(f), loc), loc })),
      { kind: "return", value: out(), loc }];
  } else if (t.kind === "map" || t.kind === "set") {
    // A fresh collection with the same entries in insertion order (the shallow copy), recorded; then, for a Map whose
    // values are not scalars, each live entry's value replaced by its clone.
    const out = (): IrExpr => varRef("out.0", t, loc);
    locals.push({ id: "out.0", name: "out", type: t, mutable: false }, { id: "i.0", name: "i", type: F64, mutable: true });
    const copy: IrExpr = t.kind === "map"
      ? { kind: "mapIntrinsic", method: "clone", receiver: arg(), args: [], type: t, loc }
      : { kind: "setIntrinsic", method: "clone", receiver: arg(), args: [], type: t, loc };
    const values: IrStmt[] = t.kind === "map" && !isScalar(t.value) ? [countedFor(loc, { kind: "mapIntrinsic", method: "iterCount", receiver: arg(), args: [], type: F64, loc }, (i) => [{
      kind: "if", loc, else_: null,
      cond: { kind: "mapIntrinsic", method: "iterLive", receiver: arg(), args: [i], type: BOOL, loc },
      then: [{ kind: "exprStmt", loc, expr: { kind: "mapIntrinsic", method: "set", receiver: out(), type: VOID, loc, args: [
        { kind: "mapIntrinsic", method: "iterKey", receiver: arg(), args: [i], type: t.key, loc },
        cloneInner(lowerer, root, { kind: "mapIntrinsic", method: "iterValue", receiver: arg(), args: [i], type: t.value, loc }, loc)] } }],
    }])] : [];
    body = [...seenFirst, { kind: "varDecl", localId: "out.0", init: copy, loc }, ...record(out()), ...values, { kind: "return", value: out(), loc }];
  } else if (t.kind === "union") {
    const def = lowerer.unions.get(t.unionId)!;
    // Unit arms are the shared interned values: the argument itself is their copy.
    let result: IrExpr = arg();
    def.arms.forEach((armT, tag) => {
      if (isUnitType(armT)) return;
      const narrowed: IrExpr = { kind: "unionNarrow", value: arg(), unionId: t.unionId, tag, type: armT, loc };
      const wrapped: IrExpr = armT.kind === "object"
        ? { kind: "dynCheck", type: t, loc, value: { kind: "libCall", fn: "dyn.structuredClone", args: [{ kind: "dynFrom", value: narrowed, type: DYN, loc }, dynUndefinedExpr(loc)], type: DYN, loc } }
        : { kind: "unionWrap", value: cloneInner(lowerer, root, narrowed, loc), unionId: t.unionId, tag, type: t, loc };
      result = { kind: "ternary", cond: { kind: "unionIsTag", value: arg(), unionId: t.unionId, tag, negated: false, type: BOOL, loc }, then: wrapped, else_: result, type: t, loc };
    });
    body = [{ kind: "return", value: result, loc }];
  } else {
    body = [{ kind: "return", value: arg(), loc }];
  }
  lowerer.liftedFns.push({ name, params, returnType: t, locals, body, loc });
  return name;
}

/** A class arm of a union clones through the dyn algorithm (native dyn only): the copy is a plain object, which the
 * union must be able to hold and check back (a record arm of the same data). */
function classArmByDyn(lowerer: Lowerer, union: IrType, arm: IrType): boolean {
  return arm.kind === "object" && nativeDyn() &&
    canDynCheckTo(union, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id));
}
