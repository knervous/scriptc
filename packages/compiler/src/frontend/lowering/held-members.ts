// Members of a JavaScript class that are what the class declares, on WasmGC (native dyn): the tests that let a typed read
// take a field's slot, and a typed call the compiled method, without searching the instance's property bag.
//
// Fields. An untyped delete can remove such a field from an instance, so a typed read asks the instance's property bag whether
// the field is still there (Lowerer.ownFieldBagReadable). A field every instance has from its construction
// (class-dynamic-dispatch.ts rootDefinedField) can only be missing once some delete has run, which is one flag
// (dyn.bagDeleted) instead of a search of the bag at every read: the test the class arms of untyped reads already make.
// Whether construction defines a field is known only when every class is (a subclass found later may take the name with
// an accessor), so the read asks a helper that answers no until class dispatch settles it.
//
// Methods. A JavaScript class's method may be replaced by a property of the instance or by a change of a prototype object
// on its chain. The bag finds both, but it also finds the declared method, on the prototype object that reflection made,
// as an untyped function value. The prototype objects of a method's class family are marked (redefined-members.ts), and the
// runtime keeps a flag per method name that any change of the name on a marked object sets, by whatever route (a program
// may well set other members of its prototypes at start). While the flag is clear, only an own property of the instance
// can take the method's place.
import { BOOL, DYN, STRING, type IrExpr, type IrFunction, type IrType, type SrcLoc } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { nativeDyn, wasmGcLaneTarget, llvmLaneTarget } from "../browser-target.js";
import { methodsIntactMember } from "./class-callbacks.js";
import type { ClassInfo } from "./lower-classes.js";
import { heldMethodName, METHOD_HELD_PREFIX } from "./held-method-name.js";
import { keepsEpoch, markView } from "./redefined-members.js";
import type { Lowerer } from "./lowerer.js";

/** `%class.fieldHeld:<class>.<field>()`: whether every instance of the class has the field from its construction. */
const FIELD_HELD_PREFIX = "%class.fieldHeld:";
/** `%class.fieldLookup:<class>.<field>(instance)`: the field read through the property bag. */
const FIELD_LOOKUP_PREFIX = "%class.fieldLookup:";
/** `%class.fieldAbsent:<class>(instance, key)`: what a read of field `key` finds on an instance that lost it. */
const FIELD_ABSENT_PREFIX = "%class.fieldAbsent:";

/** SCRIPTC_NO_WASMGC_HELD_FIELDS=1 tests the bag at every read, with the lookup at the site (an A/B switch). */
const heldFieldsOn = (): boolean => nativeDyn() && wasmGcLaneTarget() && !llvmLaneTarget() &&
  process.env["SCRIPTC_NO_WASMGC_HELD_FIELDS"] !== "1";

interface HeldField { fn: IrFunction; className: string; field: string; settled: boolean }
const asked = new WeakMap<Lowerer, Map<string, HeldField>>();

/** The test under which a typed read takes the field's slot: no delete has run, for a field construction defines, and
 * `unopened` (the instance has no bag yet) for any other. Null where reads keep testing the bag. */
export function heldFieldTest(lowerer: Lowerer, info: ClassInfo, field: string, unopened: IrExpr, loc: SrcLoc): IrExpr | null {
  if (!heldFieldsOn()) return null;
  const name = `${FIELD_HELD_PREFIX}${info.def.name}.${field}`;
  let fields = asked.get(lowerer);
  if (!fields) asked.set(lowerer, fields = new Map());
  if (!fields.has(name)) {
    const fn: IrFunction = { name, params: [], returnType: BOOL, locals: [], loc,
      body: [{ kind: "return", value: { kind: "boolLit", value: false, type: BOOL, loc }, loc }] };
    lowerer.shareHelper(name);
    lowerer.liftedFns.push(fn);
    fields.set(name, { fn, className: info.def.name, field, settled: false });
  }
  return { kind: "ternary", cond: { kind: "call", callee: name, args: [], type: BOOL, loc },
    then: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.bagDeleted", args: [], type: BOOL, loc }, type: BOOL, loc },
    else_: unopened, type: BOOL, loc };
}

/** `node` with every read of local `id` made of local `to` instead; null when it names any other local. */
function rebased(node: IrExpr, id: string, to: string, loc: SrcLoc): IrExpr | null {
  let other = false;
  const over = (at: unknown): unknown => {
    if (Array.isArray(at)) return at.map(over);
    if (at === null || typeof at !== "object") return at;
    const e = at as Record<string, unknown>;
    if (e["kind"] === "varRef") {
      if (e["localId"] === id) return varRef(to, e["type"] as IrType, loc);
      if (!String(e["localId"]).startsWith("%g.")) other = true;
    }
    return Object.fromEntries(Object.entries(e).map(([k, v]) => [k, k === "type" || k === "loc" ? v : over(v)]));
  };
  const out = over(node) as IrExpr;
  return other ? null : out;
}

/** The read of `field` on `receiver` through its bag, in helpers the field's read sites share: `has ? <slot> : <absent>`,
 * where `absent(key)` is what a read finds without the property (the class's prototype objects), one helper for every
 * field of the class. Null where the read stays at the site: it is no untyped value, or its parts name another local
 * than a receiver of exactly the field's class. */
export function outlinedFieldLookup(lowerer: Lowerer, info: ClassInfo, field: string, receiver: IrExpr,
  parts: { has: IrExpr; slot: IrExpr; absent: (key: IrExpr) => IrExpr; type: IrType }, loc: SrcLoc): IrExpr | null {
  if (!heldFieldsOn() || receiver.kind !== "varRef" || receiver.type.kind !== "object" || receiver.type.className !== info.def.name || parts.type.kind !== "dyn") return null;
  const self = "self", key = "key", type = receiver.type, me = varRef(self, type, loc);
  const helper = (name: string, keyed: boolean, value: () => IrExpr | null): boolean => {
    if (lowerer.liftedFnNamed(name) !== undefined) return true;
    const body = value();
    if (body === null) return false;
    const params = [{ localId: self, name: self, type: type as IrType }, ...(keyed ? [{ localId: key, name: key, type: STRING }] : [])];
    lowerer.shareHelper(name);
    lowerer.liftedFns.push({ name, params, returnType: DYN, loc, locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
      body: [{ kind: "return", value: body, loc }] });
    return true;
  };
  const has = rebased(parts.has, receiver.localId, self, loc), slot = rebased(parts.slot, receiver.localId, self, loc);
  if (!has || !slot) return null;
  const absent = `${FIELD_ABSENT_PREFIX}${info.def.name}`;
  if (!helper(absent, true, () => {
    // (The key's own local is the helper's parameter, which `rebased` must not take for another local of the site.)
    const marker = `%g.${absent}.key`, value = rebased(parts.absent(varRef(marker, STRING, loc)), receiver.localId, self, loc);
    return value && rebasedKey(value, marker, key, loc);
  })) return null;
  const name = `${FIELD_LOOKUP_PREFIX}${info.def.name}.${field}`;
  helper(name, false, () => ({ kind: "ternary", cond: has, then: slot,
    else_: { kind: "call", callee: absent, args: [me, { kind: "strLit", value: field, type: STRING, loc }], type: DYN, loc }, type: DYN, loc }));
  return { kind: "call", callee: name, args: [receiver], type: DYN, loc };
}

/** `node` with the placeholder `marker` read as local `to`. */
function rebasedKey(node: IrExpr, marker: string, to: string, loc: SrcLoc): IrExpr {
  const over = (at: unknown): unknown => {
    if (Array.isArray(at)) return at.map(over);
    if (at === null || typeof at !== "object") return at;
    const e = at as Record<string, unknown>;
    if (e["kind"] === "varRef" && e["localId"] === marker) return varRef(to, STRING, loc);
    return Object.fromEntries(Object.entries(e).map(([k, v]) => [k, k === "type" || k === "loc" ? v : over(v)]));
  };
  return over(node) as IrExpr;
}

/** Writes the answer of each `%class.fieldHeld:` helper once the program's classes are complete. */
export function settleHeldFields(lowerer: Lowerer, fromConstruction: (className: string, field: string) => boolean): void {
  for (const held of asked.get(lowerer)?.values() ?? []) {
    if (held.settled) continue;
    held.settled = true;
    const loc = held.fn.loc;
    if (fromConstruction(held.className, held.field))
      held.fn.body = [{ kind: "return", value: { kind: "boolLit", value: true, type: BOOL, loc }, loc }];
  }
}

const heldFamilies = new WeakMap<Lowerer, Map<string, { fn: IrFunction; root: string; settled: boolean }>>();

/** The test under which a typed call of `info`'s method `method` runs the compiled method: no prototype object of the class's
 * family has changed the name, and the instance (its bag is `bag`) has no property of the name. Null where the call keeps reading
 * the property (SCRIPTC_NO_WASMGC_HELD_METHODS=1, an A/B switch; no prototype epoch; a class above without a compiled
 * prototype object). */
export function heldMethodTest(lowerer: Lowerer, info: ClassInfo, method: string, bag: IrExpr, key: IrExpr, loc: SrcLoc): IrExpr | null {
  if (!nativeDyn() || !wasmGcLaneTarget() || llvmLaneTarget() || !keepsEpoch() || process.env["SCRIPTC_NO_WASMGC_HELD_METHODS"] === "1") return null;
  let root = info;
  for (let c: ClassInfo | null = info; c; c = c.base) {
    if (!methodsIntactMember(c)) return null;
    root = c;
  }
  const name = `${METHOD_HELD_PREFIX}${root.def.name}/${method}`;
  let families = heldFamilies.get(lowerer);
  if (!families) heldFamilies.set(lowerer, families = new Map());
  if (!families.has(name)) {
    const fn: IrFunction = { name, params: [], returnType: BOOL, locals: [], loc,
      body: [{ kind: "return", value: { kind: "boolLit", value: false, type: BOOL, loc }, loc }] };
    lowerer.shareHelper(name);
    lowerer.liftedFns.push(fn);
    families.set(name, { fn, root: root.def.name, settled: false });
  }
  const unopened: IrExpr = { kind: "dynTest", test: "undefined", value: bag, type: BOOL, loc };
  const owned: IrExpr = { kind: "libCall", fn: "dyn.hasOwn", args: [bag, key], type: BOOL, loc };
  return { kind: "logical", op: "&&", left: { kind: "call", callee: name, args: [], type: BOOL, loc },
    right: { kind: "logical", op: "||", left: unopened, right: { kind: "unary", op: "!", operand: owned, type: BOOL, loc }, type: BOOL, loc },
    type: BOOL, loc };
}

/** Writes the answer of each `%class.methodHeld:` helper once the family is complete, and marks the family's prototype
 * objects. A family with a member whose prototype object cannot be marked keeps the answer no. `ensureBag` gives a class
 * family the hidden bag field the call's test reads. */
export function settleHeldMethods(lowerer: Lowerer, ensureBag: (root: ClassInfo) => void): void {
  for (const held of heldFamilies.get(lowerer)?.values() ?? []) {
    if (held.settled) continue;
    held.settled = true;
    const root = lowerer.classes.get(held.root);
    if (!root) continue;
    ensureBag(root);
    const family: ClassInfo[] = [];
    const collect = (info: ClassInfo): void => { family.push(info); info.subclasses.forEach(collect); };
    collect(root);
    if (!family.every(methodsIntactMember)) continue;
    const views = family.flatMap((info) => info.def.prototypeDataHelper ? [info.def.prototypeDataHelper] : []);
    if (!views.map((view) => markView(lowerer, view)).every(Boolean)) continue;
    const loc = held.fn.loc;
    held.fn.body = [{ kind: "return", value: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.prototypeMemberChanged",
      args: [{ kind: "strLit", value: heldMethodName(held.fn)!, type: STRING, loc }], type: BOOL, loc }, type: BOOL, loc }, loc }];
  }
}
