// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { constructedValue } from "./constructor-returns.js";
import { keyedHelperName } from "./stable-names.js";
import { freshDeclareField } from "./lower-exprs.js";
import { InternalCompilerError } from "../../errors.js";
import { BOOL, DYN, F64, DYN_CLASS_PROPERTIES as PROPERTY_BAG, STRING, VOID, isClassOwnEnumerableFieldName, isDynTypedRefType, isUnitType, typeEquals, typeKey, type IrExpr, type IrFunction, type IrStmt, type IrType, type IrUnionDef, type SrcLoc } from "../../ir/ir.js";
import { streamTypedRefEligible } from "../../ir/analysis.js";
import { varRef } from "../../ir/build.js";
import { alwaysReturns } from "../../ir/control-flow.js";
import { everyStmtList, transformExpr, transformStmtList } from "../../ir/traverse.js";
import { dynUndefinedExpr, PoisonError, type Lowerer } from "./lowerer.js";
import { erasedGenericInstance, implicitDefaultInstance, type ParamShape } from "./lower-calls.js";
import { classExtraFieldsOf } from "./lower-classes.js";
import { accessorCall, classValueRef, findGenericMethodOn, findGenericStaticOn, findMethodOn, findStaticOn, genericOverrideBelow, upcastTo, type ClassInfo } from "./lower-classes.js";
import { classPrototypeData, hasClassPrototypeData, reflectClassPrototype } from "./class-prototypes.js";
import { errorPropertyRead, errorPropertyWrite, errorToStringCall, errorToStringMethod, refreshErrorPropertyDispatch, refreshErrorMethodDispatch } from "./error-methods.js";
import { GeneratorDynamicDispatch, numberKey } from "./generator-dynamic-dispatch.js";
import { BAG_LOCAL, FIELD_LOCAL, getterAlone, keyArgument, methodAssignment, plainField, probeKeyTable, readKeyTable, slotProbeTable, slotReadTable, slotWriteTable, STORED_LOCAL, storesRecordedByTable, writeKeyTable } from "./class-key-tables.js";
import { boxedAsItsClass, classMethodValue, erasableGenericMethod, reflectedClassStaticMethodValue, refreshClassMethodValueSelections, untypedStaticValue } from "./class-method-values.js";
import { classStaticData } from "./class-static-data.js";
import { isJsSourceFile, locOf } from "../program.js";
import * as ts from "../ts7/adapter.js";
import { SYMBOL_T } from "../../ir/ir.js";
import { isClassCallback } from "./class-callbacks.js";
import { refreshDescriptorGuards } from "./class-descriptors.js";
import { ClassConstructionDispatch } from "./class-construction.js";
import { emitterRooted } from "./lower-event-emitter.js";
import { ARRAY_PROTOTYPE_MEMBER_NAMES, INHERITED_MEMBER_NAMES, primitiveMethodRead } from "../../ir/runtime-features.js";
import { browserTarget, classKeyedInstances, exactClassCapsules, hostHandlesEnabled, keyFieldTables, llvmLaneTarget, nativeDyn, tsUntyped, wasmGcLaneTarget } from "../browser-target.js";
import { DEFINED_FIELD_PREFIX, definedFieldsOn, definitionNames } from "./class-defined-fields.js";
import { guardRedefinedMembers } from "./redefined-members.js";

/** Whether a boxed class answers a call of `name` from its declared static methods (with experimentalTsUntyped its getters
 * and generic methods too, untypedStaticValue). */
function declaresStaticCallable(lowerer: Lowerer, info: ClassInfo, name: string): boolean {
  return !!findStaticOn(lowerer, info, name)?.method ||
    tsUntyped() && (!!findStaticOn(lowerer, info, `get:${name}`) || !!findGenericStaticOn(lowerer, info, name));
}

const STREAM_METHODS = new Set(["on", "addListener", "once", "prependListener", "prependOnceListener", "off", "removeListener", "read", "pause", "resume", "isPaused", "destroy"]);
const EMITTER_METHODS = new Set(["emit", "on", "addListener", "once", "prependListener", "prependOnceListener", "off", "removeListener"]);
const STREAM_BOOL_PROPERTIES = new Set(["readable", "readableEnded", "writable", "writableEnded", "writableFinished", "writableNeedDrain", "destroyed", "closed", "readableObjectMode", "writableObjectMode", "allowHalfOpen"]);
const STREAM_NUM_PROPERTIES = new Set(["readableLength", "readableHighWaterMark", "writableLength", "writableHighWaterMark", "writableCorked"]);
const streamProperty = (name: string): boolean => STREAM_BOOL_PROPERTIES.has(name) || STREAM_NUM_PROPERTIES.has(name);

/** The accessor members a checked view of `info` answers, nearest declaration first: the names some `get` accessor at or
 * above the class declares, with the type its getter answers. A name whose nearest declaration is a setter alone has no
 * getter to run (a read of it answers undefined, exactly as on the instance), and symbol-keyed and #private members never
 * cross a conversion, so both are left out. (Upstream c17131d8a6's lowering half, which the port of its backend, IR and
 * runtime halves left behind: nothing set viewAccessors, so a conversion of an instance to an interface read a field behind
 * a getter as undefined, or ran the prototype's getter on the view.) */
function viewAccessorsOf(lowerer: Lowerer, info: ClassInfo): { member: string; ret: IrType }[] {
  const out: { member: string; ret: IrType }[] = [];
  const declared = new Set<string>();
  for (let current: ClassInfo | null = info; current; current = current.base) {
    // A `get`/`set` pair is one accessor: within a class the getter decides.
    const getters = new Set<string>(), setters = new Set<string>();
    for (const member of current.methods.keys()) {
      if (member.startsWith("get:")) getters.add(member.slice("get:".length));
      else if (member.startsWith("set:")) setters.add(member.slice("set:".length));
    }
    for (const name of [...getters, ...setters]) {
      if (declared.has(name)) continue;
      declared.add(name);
      if (name.startsWith("sym:") || name.startsWith("#") || !getters.has(name)) continue;
      const member = `get:${name}`;
      // The abstract direct-call fence, as accessorCall applies it: a getter with no implementation at or below the
      // receiver has no value.
      const found = findMethodOn(lowerer, info, member);
      if (!found || found.sig.abstract === true && !lowerer.overrideBelow(info, member)) continue;
      out.push({ member, ret: found.sig.ret });
    }
  }
  return out;
}

/** `(instance) => dyn`, the value one of an instance's accessor-backed members answers. A checked view holds an
 * instance's own data fields, so a field that exists only behind a getter is not there; the materializer installs this
 * helper as the member's getter and a read of the copied field runs it on the native instance. */
function viewAccessorHelper(lowerer: Lowerer, info: ClassInfo, member: string, ret: IrType, loc: SrcLoc): IrFunction {
  const type: IrType = { kind: "object", className: info.def.name };
  return {
    name: `%class.view:${info.def.name}:${member}`,
    params: [{ localId: "this", name: "this", type }],
    locals: [{ id: "this", name: "this", type, mutable: false }],
    returnType: DYN,
    body: [{ kind: "return", value: lowerer.coerceToExpected(accessorCall(lowerer, info.def.name, member, varRef("this", type, loc), [], ret, loc), DYN), loc }],
    loc,
  };
}

function symbolMemberKey(lowerer: Lowerer, info: ClassInfo, name: string, loc: SrcLoc): IrExpr | null {
  if (name.startsWith("sym:")) return lowerer.coerceToExpected({ kind: "libCall", fn: "sym.wellKnown",
    args: [{ kind: "strLit", value: name.slice(4), type: STRING, loc }], type: SYMBOL_T, loc }, DYN);
  if (info.symbolFields !== undefined) {
    for (const [symbol, member] of info.symbolFields) {
      if (member !== name) continue;
      const global = lowerer.globalsBySymbol.get(symbol);
      if (global) return lowerer.coerceToExpected(varRef(global.id, global.type, loc), DYN);
    }
  }
  if (info.symbolMethods !== undefined) {
    for (const [symbol, member] of info.symbolMethods) {
      if (member !== name) continue;
      const global = lowerer.globalsBySymbol.get(symbol);
      if (global) return lowerer.coerceToExpected(varRef(global.id, global.type, loc), DYN);
    }
  }
  return null;
}

type Invoke = Extract<IrExpr, { kind: "dynInvoke" }>;
/** Object.prototype's own-key questions, which every instance inherits: the probe that answers one, or null. */
const inheritedOwnKeyProbe = (method: string): "dyn.hasOwnComputed" | "dyn.propertyIsEnumerableComputed" | null =>
  method === "hasOwnProperty" ? "dyn.hasOwnComputed" : method === "propertyIsEnumerable" ? "dyn.propertyIsEnumerableComputed" : null;
interface Dispatch {
  source: Invoke;
  fn: IrFunction;
  callback: IrFunction;
  classes: Set<string>;
}

interface PropertyReceiver {
  info: ClassInfo;
  capsule: ClassInfo;
  key: string;
  /** Canonical arms: the boxed ancestors whose key a value of this class may carry (it was boxed at that static
   * type: a base-class-typed parameter holding a subclass), and the nearest planned subclasses, whose own arms answer
   * their instances whatever key they were boxed under. */
  ancestors?: ClassInfo[];
  descendants?: ClassInfo[];
}

interface PropertyDispatch {
  name: string;
  write: boolean;
  fn: IrFunction;
  classes: Set<string>;
  reflect?: boolean;
  /** A constant-key read's two possible tails: the bag-normalizing fallback
   * and the plain read of the receiver (sound only while both bag
   * normalizers are the identity; see settleBagReads). */
  tails?: { fallback: IrExpr; direct: IrExpr };
  /** The access on the receiver itself (a read, or the write of p.1): what the tail amounts to for a typed record,
   * which has no class bag and no constructor bag. */
  recordAccess?: IrExpr;
}

/** Class accessor reads test the instance's own property bag directly (ownNonFieldProperty);
 * SCRIPTC_NO_OWN_BAG_READS=1 turns it off (A/B). */
const OWN_BAG_READS = process.env["SCRIPTC_NO_OWN_BAG_READS"] !== "1";

/** Whether a class instance has an own property `key` that is no field of its class (a method's or an accessor's name):
 * such a property can only live in the instance's property bag (%dynProperties), so with no bag there is none and
 * with one the bag answers. The generic own-key test (`fallback`) tried every other kind of value first and then each
 * class of the program in turn. `receiver` is the typed instance; classes without a bag field keep `fallback`. */
function ownNonFieldProperty(lowerer: Lowerer, receiver: IrExpr, key: string, fallback: IrExpr, loc: SrcLoc): IrExpr {
  const className = receiver.type.kind === "object" ? receiver.type.className : null;
  const def = className === null ? undefined : lowerer.classes.get(className)?.def;
  if (!OWN_BAG_READS || !def?.fields.some((f) => f.name === PROPERTY_BAG)) return fallback;
  const bag = (): IrExpr => ({ kind: "fieldGet", obj: receiver, className: def.name, field: PROPERTY_BAG, type: DYN, loc });
  return { kind: "ternary", cond: { kind: "dynTest", test: "undefined", value: bag(), type: BOOL, loc }, then: { kind: "boolLit", value: false, type: BOOL, loc },
    else_: { kind: "libCall", fn: "dyn.hasOwn", args: [bag(), { kind: "strLit", value: key, type: STRING, loc }], type: BOOL, loc }, type: BOOL, loc };
}

export function classInstanceOf(lowerer: Lowerer, value: IrExpr, info: ClassInfo, loc: SrcLoc, classValue?: IrExpr): IrExpr {
  const name = `%dyn.class.${classValue ? "valueInstanceof" : "instanceof"}:${info.def.name}`;
  lowerer.shareHelper(name);
  const params = [{ localId: "value", name: "value", type: DYN },
    ...(classValue ? [{ localId: "class", name: "class", type: classValue.type }] : [])];
  if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
    const candidate = varRef("candidate", DYN, loc);
    const prototype = classPrototypeData(lowerer, info, loc, classValue ? varRef("class", classValue.type, loc) : undefined);
    const body: IrStmt[] = prototype ? [
      { kind: "varDecl", localId: "candidate", init: varRef("value", DYN, loc), loc },
      { kind: "while", cond: { kind: "ternary", cond: { kind: "dynTest", test: "nullish", value: candidate, type: BOOL, loc },
        then: { kind: "boolLit", value: false, type: BOOL, loc }, else_: { kind: "dynTest", test: "object", value: candidate, type: BOOL, loc }, type: BOOL, loc }, body: [
        { kind: "assign", localId: "candidate", value: llvmLaneTarget()
          ? { kind: "libCall", fn: "dyn.classTestPrototype", args: [candidate], type: DYN, loc }
          : { kind: "libCall", fn: "dyn.getPrototype", args: [candidate], type: DYN, loc, prototypeIdentityOnly: true }, loc },
        { kind: "if", cond: { kind: "dynScalarEq", left: candidate, right: prototype, type: BOOL, loc }, then: [
          { kind: "return", value: { kind: "boolLit", value: true, type: BOOL, loc }, loc },
        ], else_: null, loc },
      ], loc },
    ] : [];
    body.push({ kind: "return", value: { kind: "boolLit", value: false, type: BOOL, loc }, loc });
    // Lowering the prototype's values can itself test for this class and leave the helper made.
    if (!lowerer.liftedFns.some((fn) => fn.name === name)) lowerer.liftedFns.push({
    name, params, returnType: BOOL,
    locals: [...params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
      ...(prototype ? [{ id: "candidate", name: "candidate", type: DYN, mutable: true }] : [])], body, loc,
    });
  }
  return { kind: "call", callee: name, args: [value, ...(classValue ? [classValue] : [])], type: BOOL, loc };
}

/** An Error's `stack` read through an untyped value: the bag's own entry once assigned, else the layout slot. */
function errorStackRead(lowerer: Lowerer, propertyBag: IrFunction, receiver: IrExpr, loc: SrcLoc): IrStmt[] {
  const bag: IrExpr = { kind: "call", callee: propertyBag.name, args: [lowerer.coerceToExpected(receiver, DYN)], type: DYN, loc };
  const key: IrExpr = { kind: "strLit", value: "stack", type: STRING, loc };
  return [
    { kind: "if", cond: { kind: "libCall", fn: "dyn.hasOwn", args: [bag, key], type: BOOL, loc },
      then: [{ kind: "return", value: { kind: "dynKeyGet", value: bag, key, type: DYN, loc }, loc }], else_: null, loc },
    { kind: "return", value: lowerer.coerceToExpected({ kind: "fieldGet", obj: lowerer.upcastTo(receiver, "%Error"), className: "%Error", field: "%stack", type: STRING, loc }, DYN), loc },
  ];
}

/** Native dyn: `if (!isClassInstance(value)) return value;`, the first statement of a class chain whose miss answers
 * the value unchanged. One ref.test replaces a miss through every class arm (records, page values, host handles). */
const classChainGuards = new WeakSet<IrStmt>();
function classChainGuard(localId: string, loc: SrcLoc): IrStmt {
  const value = varRef(localId, DYN, loc);
  const guard: IrStmt = { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.isClassInstance", args: [value], type: BOOL, loc }, type: BOOL, loc },
    then: [{ kind: "return", value, loc }], else_: null, loc };
  classChainGuards.add(guard);
  return guard;
}
/** Where a class arm goes in a chain body: after its guard, if it has one. */
const firstArmIndex = (body: IrStmt[]): number => body.length > 0 && classChainGuards.has(body[0]!) ? 1 : 0;

/** Re-adds the entries of `set` after the first `from` sorted (upstream scriptc 3b5e23361). */
function sortAdded(set: Set<string>, from: number): void {
  const added = [...set].slice(from).sort();
  for (const name of added) set.delete(name);
  for (const name of added) set.add(name);
}

/** `C.prototype` read off a class value that untyped code holds (`target.prototype` in a decorator helper), in a program
 * that reads descriptors or own names off untyped values: the class's complete prototype view, as a bare `C.prototype` in
 * the source is (reflectClassPrototype), so its methods and accessors answer Object.getOwnPropertyDescriptor there too.
 * A class whose prototype cannot be reflected keeps its data view (the data the program adds, and the methods it reads off
 * a prototype by name). */
function boxedClassPrototype(lowerer: Lowerer, info: ClassInfo, loc: SrcLoc): IrExpr | null {
  // A function-local class: the prototype of this evaluation's class object.
  const receiver: IrExpr | undefined = info.localClass
    ? { kind: "dynCheck", value: varRef("p.0", DYN, loc), type: { kind: "classval", className: info.def.name }, loc } : undefined;
  if (!info.decl) return classPrototypeData(lowerer, info, loc, receiver);
  let reflected: IrExpr | null = null;
  try {
    reflected = reflectClassPrototype(lowerer, info, loc, receiver ?? classValueRef(lowerer, info, info.decl));
  } catch (error) {
    if (!(error instanceof PoisonError)) throw error;
  }
  const refused = reflected?.kind === "call" && reflected.callee === info.prototypeReflectionRefusal;
  return reflected && !refused ? reflected : classPrototypeData(lowerer, info, loc, receiver);
}

export function classPropertiesHelper(lowerer: Lowerer, loc: SrcLoc): IrFunction {
  const name = "%dyn.class.properties";
  lowerer.shareHelper(name);
  const existing = lowerer.liftedFns.find((fn) => fn.name === name);
  if (existing) return existing;
  const helper: IrFunction = {
    name, params: [{ localId: "p.0", name: "value", type: DYN }], returnType: DYN,
    locals: [{ id: "p.0", name: "value", type: DYN, mutable: false }],
    body: [...(nativeDyn() ? [classChainGuard("p.0", loc)] : []), { kind: "return", value: varRef("p.0", DYN, loc), loc }], loc,
  };
  lowerer.liftedFns.push(helper);
  return helper;
}

/** A for-in presence recheck needs only the live property table, avoiding
 * value conversion or a dispatch branch for every possible member name. */
export function classForInHasKey(lowerer: Lowerer, value: IrExpr, key: IrExpr, loc: SrcLoc): IrExpr {
  const name = "%dyn.class.forInHasKey";
  lowerer.shareHelper(name);
  lowerer.shareHelper("%dyn.class.forInBagHas");
  if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
    lowerer.liftedFns.push({ name, params: [{ localId: "p.0", name: "value", type: DYN }, { localId: "key", name: "key", type: STRING }], returnType: BOOL,
      locals: [{ id: "p.0", name: "value", type: DYN, mutable: false }, { id: "key", name: "key", type: STRING, mutable: false }],
      body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.hasKey", args: [
        { kind: "call", callee: classPropertiesHelper(lowerer, loc).name, args: [varRef("p.0", DYN, loc)], type: DYN, loc },
        varRef("key", STRING, loc),
      ], type: BOOL, loc }, loc }], loc,
    });
  }
  return { kind: "call", callee: name, args: [value, key], type: BOOL, loc };
}

const literalInit = (e: ts.Expression | undefined): boolean => e === undefined || ts.isNumericLiteral(e) || ts.isStringLiteral(e) ||
  e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || e.kind === ts.SyntaxKind.NullKeyword ||
  ts.isIdentifier(e) && e.text === "undefined" || ts.isPrefixUnaryExpression(e) && ts.isNumericLiteral(e.operand);
/** Whether `node` mentions `this` (or `arguments`, `eval`, `super`) outside a nested non-arrow function or class. */
const mentionsThis = (node: ts.Node): boolean => {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (n.kind === ts.SyntaxKind.ThisKeyword || n.kind === ts.SyntaxKind.SuperKeyword || ts.isIdentifier(n) && (n.text === "arguments" || n.text === "eval")) { found = true; return; }
    if (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isClassDeclaration(n) || ts.isClassExpression(n) || ts.isMethodDeclaration(n) || ts.isGetAccessor(n) || ts.isSetAccessor(n)) return;
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
};
type DefinedRecord = { owner: string; call: ts.CallExpression; configurable: boolean };
type ConstructedFields = { fields: Map<string, string>; tight: boolean; defined: Map<string, DefinedRecord> ; readonly overridden: Set<string>};
const definedAtConstruction = new WeakMap<Lowerer, Map<string, ConstructedFields | null>>();
/** TypeScript classes that track their fields' presence (tracksOwnFields: a `declare` field, or a field untyped code
 * deletes) and whose declared fields are own properties from construction, as TypeScript defines them (`declare` fields
 * aside): the property bag gets their presence when it is created, in declaration order before anything added, instead
 * of at each constructor write. An instance that never reaches untyped code has no bag and pays nothing; a write records
 * presence again only on an instance that has a bag, once a delete has run (a delete makes the bag). */
const presentFromConstruction = new WeakMap<Lowerer, Set<string>>();
/** The fields `className`'s instances have from construction (presentFromConstruction), in creation order, or null. */
function fieldsFromConstruction(lowerer: Lowerer, className: string, loc: SrcLoc): string[] | null {
  if (!presentFromConstruction.get(lowerer)?.has(className)) return null;
  const info = lowerer.classes.get(className);
  if (!info) return null;
  const extra = new Set<string>();
  for (let at: ClassInfo | null = info; at; at = at.base ?? null) {
    if (at.decl) for (const field of classExtraFieldsOf(lowerer, at.def.name, at.decl)) extra.add(field.name);
  }
  return [...info.fields.keys()].filter((name) => isClassOwnEnumerableFieldName(name) && !extra.has(name) &&
    !freshDeclareField(lowerer, className, name) && symbolMemberKey(lowerer, info, name, loc) === null);
}
/** The JavaScript class whose construction defines `field` on every instance of `className`, kept as an own property
 * until a delete runs, or null.
 *
 * A class contributes the fields it declares in its body when every instance field it declares has no initializer or a
 * literal one, and the fields its constructor assigns (`this.x = x`) in the run of statements that opens the constructor
 * body (after a derived class's leading `super(...)`), while nothing there can reach the instance other than those
 * assignments (one a subclass overrides with an accessor is left out, and so is that subclass): no other mention of `this` in the statements, the parameters or the `super` arguments, apart from
 * `Object.defineProperty(this, ...)` and `Object.defineProperties(this, ...)` with plain descriptor literals, and no
 * assignment a setter takes. A derived class contributes only when every ancestor's construction is tight (its whole
 * constructor is such a run), since otherwise an ancestor could hand the instance to code before the derived class's
 * fields exist. Construction then defines the fields before any of the program's code can see the instance: outside the
 * defining constructor, a write can only create the property after a delete removed it, and a read finds it present
 * unless a delete has run ($dyn.bagDeleted). */
export function rootDefinedField(lowerer: Lowerer, className: string, field: string): string | null {
  if (!wasmGcLaneTarget() || !nativeDyn()) return null;
  let cache = definedAtConstruction.get(lowerer);
  if (!cache) definedAtConstruction.set(lowerer, cache = new Map());
  const plainDescriptors = (args: readonly ts.Expression[]): boolean => args.every((x) => !mentionsThis(x) && (!ts.isObjectLiteralExpression(x) ||
    x.properties.every((p) => ts.isPropertyAssignment(p) && !ts.isComputedPropertyName(p.name) && (!ts.isObjectLiteralExpression(p.initializer) ||
      p.initializer.properties.every((q) => ts.isPropertyAssignment(q) && !ts.isComputedPropertyName(q.name))))));
  const globalObject = (e: ts.Expression): boolean => {
    if (!ts.isIdentifier(e) || e.text !== "Object") return false;
    const symbol = lowerer.checker.getSymbolAtLocation(e);
    const decls = symbol ? lowerer.checker.declarationsOf(symbol) ?? [] : [];
    return decls.length > 0 && decls.every((d) => lowerer.isStdlibFile(d.getSourceFile()));
  };
  const compute = (info: ClassInfo): ConstructedFields | null => {
    if (cache.has(info.def.name)) return cache.get(info.def.name)!;
    cache.set(info.def.name, null);
    if (!info.decl || !isJsSourceFile(info.decl.getSourceFile())) return null;
    const base = info.base ? compute(info.base) : null;
    if (info.base && !base) return null;
    const fields = new Map(base?.fields ?? []);
    const defined = new Map(base?.defined ?? []);
    // An ancestor's construction runs this class's accessor, which sees the instance half made: nothing is sure of it.
    const overridden = new Set(base?.overridden ?? []);
    if ([...overridden].some((name) => info.methods.has(`set:${name}`) || info.methods.has(`get:${name}`))) return null;
    const result: ConstructedFields = { fields, tight: false, defined, overridden };
    cache.set(info.def.name, result);
    if (base && !base.tight) return result;
    const declared = info.decl.members.filter((m): m is ts.PropertyDeclaration => ts.isPropertyDeclaration(m) &&
      !ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword || x.kind === ts.SyntaxKind.DeclareKeyword));
    if (!declared.every((m) => ts.isIdentifier(m.name) && literalInit(m.initializer))) return result;
    const own = declared.map((m) => (m.name as ts.Identifier).text);
    const ctor = info.decl.members.find((m): m is ts.ConstructorDeclaration => ts.isConstructorDeclaration(m) && m.body !== undefined);
    let tight = true;
    if (ctor) {
      if (ctor.parameters.some(mentionsThis)) return result;
      const statements = [...ctor.body!.statements];
      if (info.base) {
        const first = statements.shift();
        if (!first || !ts.isExpressionStatement(first) || !ts.isCallExpression(first.expression) || first.expression.expression.kind !== ts.SyntaxKind.SuperKeyword ||
          first.expression.arguments.some(mentionsThis)) return result;
      }
      for (const st of statements) {
        if (ts.isFunctionDeclaration(st)) continue;
        if (ts.isVariableStatement(st) && !mentionsThis(st)) continue;
        if (ts.isExpressionStatement(st)) {
          const e = st.expression;
          if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(e.left) &&
            e.left.expression.kind === ts.SyntaxKind.ThisKeyword && ts.isIdentifier(e.left.name) && !mentionsThis(e.right) &&
            !findMethodOn(lowerer, info, `set:${e.left.name.text}`) && !findMethodOn(lowerer, info, `get:${e.left.name.text}`) &&
            !(llvmLaneTarget() && accessorBelow(info, e.left.name.text))) {
            // A subclass's accessor takes the name: the store goes through the dispatcher, which records the field it creates.
            if (accessorBelow(info, e.left.name.text)) overridden.add(e.left.name.text);
            else own.push(e.left.name.text);
            continue;
          }
          // (The LLVM lane's bags list the constructed fields when something first asks: constructedFieldOrder.)
          if (!llvmLaneTarget() && ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && globalObject(e.expression.expression) &&
            (e.expression.name.text === "defineProperty" || e.expression.name.text === "defineProperties") &&
            e.arguments.length >= 2 && e.arguments[0]!.kind === ts.SyntaxKind.ThisKeyword && plainDescriptors(e.arguments.slice(1))) {
            // A fixed data property defined here (class-defined-fields.ts) exists from construction on, unchanged.
            if (definedFieldsOn()) {
              const names = definitionNames(e);
              for (const name of names.copied) if (!defined.has(name)) defined.set(name, { owner: info.def.name, call: e, configurable: names.configurable.includes(name) });
            }
            continue;
          }
          if (!mentionsThis(e)) continue;
        }
        tight = false;
        break;
      }
    }
    for (const name of own) if (!fields.has(name)) fields.set(name, info.def.name);
    result.tight = tight;
    return result;
  };
  const info = lowerer.classes.get(className);
  return info ? compute(info)?.fields.get(field) ?? null : null;
}

/** Whether a subclass gives `name` an accessor, which an assignment in this class's constructor would run. */
/** Object.prototype.isPrototypeOf over the compiled prototype chain (ClassDynamicDispatch.isPrototypeOfHelper). */
const IS_PROTOTYPE_OF = "%dyn.isPrototypeOf";

const accessorBelow = (info: ClassInfo, name: string): boolean =>
  info.subclasses.some((sub) => sub.methods.has(`set:${name}`) || sub.methods.has(`get:${name}`) || accessorBelow(sub, name));

/** The LLVM lane: the fields construction defines on an instance of `className` (rootDefinedField), in the order it creates them.
 * No code of the program can ask about the instance before the last of them exists, so its constructors record none: its
 * property bag starts with the whole list when something first needs the bag, and most instances never have one. */
function constructedFieldOrder(lowerer: Lowerer, className: string): string[] {
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base) {
    rootDefinedField(lowerer, info.def.name, "");
    const found = definedAtConstruction.get(lowerer)?.get(info.def.name);
    if (found) return [...found.fields.keys()].filter((name) => isClassOwnEnumerableFieldName(name));
  }
  return [];
}

/** The construction that defines `name` on every instance of `className` as a fixed data property, in the run of
 * statements that opens its constructor (rootDefinedField's rule), or null. */
function rootDefinedProperty(lowerer: Lowerer, className: string, name: string): DefinedRecord | null {
  if (!definedFieldsOn()) return null;
  rootDefinedField(lowerer, className, name);
  return definedAtConstruction.get(lowerer)?.get(className)?.defined.get(name) ?? null;
}

/** The hidden slot (class-defined-fields.ts) that holds the value of `name` on an instance of `info`, or null: the
 * class's construction defines it as a fixed data property (rootDefinedProperty) through the class descriptor
 * lowering (the property in the bag: every name of the definition a bag property of the defining class and its
 * subclasses, no runtime root), and no class of the chain or below declares a method or accessor of the name. */
export function definedFieldSlot(lowerer: Lowerer, info: ClassInfo, name: string): { slot: string; owner: string; configurable: boolean } | null {
  const slot = DEFINED_FIELD_PREFIX + name;
  if (!definedFieldsOn() || !info.fields.has(slot)) return null;
  const record = rootDefinedProperty(lowerer, info.def.name, name);
  const owner = record ? lowerer.classes.get(record.owner) : undefined;
  if (!record || !owner || !owner.fields.has(slot)) return null;
  for (let c: ClassInfo | null = owner; c; c = c.base) if (c.def.runtime || c.builtinError || c.builtinEmitter || c.builtinStream) return null;
  const members = [name, `get:${name}`, `set:${name}`];
  // (Prototype data of the name, `C.prototype.id = …`, needs no test: the instance's own property shadows it.)
  if (members.some((m) => findMethodOn(lowerer, owner, m)) || findGenericMethodOn(lowerer, owner, name)) return null;
  const below = (c: ClassInfo, test: (c: ClassInfo) => boolean): boolean => test(c) && c.subclasses.every((sub) => below(sub, test));
  const names = definitionNames(record.call).all;
  if (!below(owner, (c) => names.every((n) => !c.fields.has(n)) && !members.some((m) => c.methods.has(m) || c.genericMethods?.has(m)))) return null;
  return { slot, owner: owner.def.name, configurable: record.configurable };
}

const definedSlotsWritten = new WeakMap<Lowerer, Set<string>>();
/** The slot writes the definition `call` on `this` in the constructor of `info` makes after the definition: each fixed
 * name whose reads take its slot (definedFieldSlot), recorded for checkDefinedFieldSlots. */
export function definedSlotsOfCall(lowerer: Lowerer, call: ts.CallExpression, info: ClassInfo): { name: string; slot: string }[] {
  if (!definedFieldsOn()) return [];
  const out: { name: string; slot: string }[] = [];
  for (const name of definitionNames(call).copied) {
    const record = rootDefinedProperty(lowerer, info.def.name, name);
    const slot = record?.call === call && record.owner === info.def.name ? definedFieldSlot(lowerer, info, name)?.slot : undefined;
    if (!slot) continue;
    out.push({ name, slot });
    let written = definedSlotsWritten.get(lowerer);
    if (!written) definedSlotsWritten.set(lowerer, written = new Set());
    written.add(`${info.def.name}\0${name}`);
  }
  return out;
}

/** Every read of a hidden defined-property slot has the write its definition makes: a class whose slot no definition
 * writes would read it empty, so a disagreement between the analysis and the descriptor lowering stops the build. */
function checkDefinedFieldSlots(lowerer: Lowerer, functions: IrFunction[]): void {
  if (!definedFieldsOn()) return;
  const written = definedSlotsWritten.get(lowerer) ?? new Set<string>();
  for (const fn of functions) transformStmtList(fn.body, { stmt: (statement) => statement, expr: (expression) => {
    if (expression.kind === "fieldGet" && expression.field.startsWith(DEFINED_FIELD_PREFIX)) {
      const name = expression.field.slice(DEFINED_FIELD_PREFIX.length);
      const record = rootDefinedProperty(lowerer, expression.className, name);
      if (!record || !written.has(`${record.owner}\0${name}`)) {
        throw new InternalCompilerError(`defined property '${name}' of ${expression.className} is read from its slot in ${fn.name}, but no definition writes the slot`);
      }
    }
    return expression;
  } });
}

/** Record field creation after the dispatch worklist closes, including writes
 * in generated member tables. Native values stay in their slots; the bag
 * owns only their property presence, attributes, and insertion position. */
export function trackClassFieldCreation(lowerer: Lowerer, functions: IrFunction[]): void {
  checkDefinedFieldSlots(lowerer, functions);
  if (![...lowerer.classes.values()].some((info) => info.def.tracksOwnFields)) return;
  const loc = functions[0]!.loc;
  const name = "%dyn.class.fieldCreated";
  const value = varRef("value", DYN, loc), key = varRef("key", DYN, loc);
  const bag = varRef("bag", DYN, loc);
  const native = nativeDyn() && llvmLaneTarget(), named = "%dyn.class.fieldNamed";
  // The instance itself, not a page facade of it (dyn.classSelf): the bag the class helpers open is its own.
  const self = (value: IrExpr, loc: SrcLoc): IrExpr => wasmGcLaneTarget() && !llvmLaneTarget() ? { kind: "libCall", fn: "dyn.classSelf", args: [value], type: DYN, loc } : value;
  const created = (receiver: IrExpr, className: string, field: string, loc: SrcLoc): IrStmt => ({ kind: "exprStmt", expr: native && symbolMemberKey(lowerer, lowerer.classes.get(className)!, field, loc) === null ? {
    kind: "call", callee: named, args: [lowerer.coerceToExpected(receiver, DYN), { kind: "strLit", value: field, type: STRING, loc }], type: VOID, loc,
  } : {
    kind: "call", callee: name, args: [self(lowerer.coerceToExpected(receiver, DYN), loc), symbolMemberKey(lowerer, lowerer.classes.get(className)!, field, loc) ??
      lowerer.coerceToExpected({ kind: "strLit", value: field, type: STRING, loc }, DYN)], type: VOID, loc,
  }, loc });
  const tracked = (className: string, field: string): boolean =>
    !!lowerer.classes.get(className)?.def.tracksOwnFields && (isClassOwnEnumerableFieldName(field) ||
      symbolMemberKey(lowerer, lowerer.classes.get(className)!, field, loc) !== null);
  const intact = (fnName: string, className: string, field: string): boolean => {
    const root = rootDefinedField(lowerer, className, field);
    return root !== null && (native || fnName !== `%${root}.constructor`);
  };
  const fromConstruction = new Map<string, string[] | null>();
  const constructionFields = (className: string): string[] | null => {
    if (!fromConstruction.has(className)) fromConstruction.set(className, fieldsFromConstruction(lowerer, className, loc));
    return fromConstruction.get(className)!;
  };
  // A field the instance has from construction: present unless deleted, which made the bag (presentFromConstruction).
  const restoredOnBag = (receiver: IrExpr, className: string, field: string, statement: IrStmt, at: SrcLoc): IrStmt | null =>
    constructionFields(className)?.includes(field) && lowerer.classes.get(className)?.fields.has(PROPERTY_BAG) ? {
      kind: "if", cond: { kind: "logical", op: "&&", left: { kind: "libCall", fn: "dyn.bagDeleted", args: [], type: BOOL, loc: at },
        right: { kind: "unary", op: "!", operand: { kind: "dynTest", test: "undefined",
          value: { kind: "fieldGet", obj: receiver, className, field: PROPERTY_BAG, type: DYN, loc: at }, type: BOOL, loc: at }, type: BOOL, loc: at },
        type: BOOL, loc: at }, then: [statement], else_: null, loc: at } : null;
  const ownUndefined = (bag: IrExpr, field: string, at: SrcLoc): IrStmt => ({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.defineProperty", args: [bag,
    lowerer.coerceToExpected({ kind: "strLit", value: field, type: STRING, loc: at }, DYN), { kind: "dynObjLit", fields: [
      { key: { kind: "strLit", value: "value", type: STRING, loc: at }, value: dynUndefinedExpr(at) },
      ...["writable", "enumerable", "configurable"].map((key) => ({ key: { kind: "strLit" as const, value: key, type: STRING, loc: at },
        value: lowerer.coerceToExpected({ kind: "boolLit", value: true, type: BOOL, loc: at }, DYN) })),
    ], type: DYN, loc: at }], type: DYN, loc: at }, loc: at });
  for (const fn of functions) {
    const instrumented = new WeakSet<object>();
    const guarded = (statement: IrStmt, className: string, field: string): IrStmt => !intact(fn.name, className, field) ? statement
      : { kind: "if", cond: { kind: "libCall", fn: "dyn.bagDeleted", args: [], type: BOOL, loc: statement.loc }, then: [statement], else_: null, loc: statement.loc };
    const local = (type: IrType, loc: SrcLoc): Extract<IrExpr, { kind: "varRef" }> => {
      const id = `%fieldCreated.${fn.locals.length}`;
      fn.locals.push({ id, name: id, type, mutable: false });
      return { kind: "varRef", localId: id, type, loc };
    };
    fn.body = transformStmtList(fn.body, {
      stmt: (statement) => {
        if (!native && statement.kind === "fieldSet" && statement.field === PROPERTY_BAG && !instrumented.has(statement) && constructionFields(statement.className)) {
          const opened = local(DYN, statement.loc);
          const store: Extract<IrStmt, { kind: "fieldSet" }> = { ...statement, value: opened };
          instrumented.add(store);
          return { kind: "block", body: [
            { kind: "varDecl", localId: opened.localId, init: statement.value, loc: statement.loc },
            ...constructionFields(statement.className)!.map((field) => ownUndefined(opened, field, statement.loc)),
            store,
          ], loc: statement.loc };
        }
        if (native && statement.kind === "fieldSet" && statement.field === PROPERTY_BAG && !instrumented.has(statement) && lowerer.classes.get(statement.className)?.def.tracksOwnFields) {
          const opened = local(DYN, statement.loc);
          const store: Extract<IrStmt, { kind: "fieldSet" }> = { ...statement, value: opened };
          instrumented.add(store);
          return { kind: "block", body: [
            { kind: "varDecl", localId: opened.localId, init: { kind: "libCall", fn: "dyn.classBag", args: [statement.value], type: DYN, loc: statement.loc }, loc: statement.loc },
            ...(constructionFields(statement.className) ?? constructedFieldOrder(lowerer, statement.className)).map((field): IrStmt => ({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.bagCreateField",
              args: [opened, { kind: "strLit", value: field, type: STRING, loc: statement.loc }], type: BOOL, loc: statement.loc }, loc: statement.loc })),
            store,
          ], loc: statement.loc };
        }
        if (statement.kind !== "fieldSet" || instrumented.has(statement) || !tracked(statement.className, statement.field)) return statement;
        if (native && fn.name.startsWith("%dyn.class.keys") && storesRecordedByTable(statement) && boxedAsItsClass(lowerer.classes.get(statement.className)!)) return statement;
        const receiver = local(statement.obj.type, statement.loc);
        const store: Extract<IrStmt, { kind: "fieldSet" }> = { ...statement, obj: receiver };
        instrumented.add(store);
        const record = created(receiver, statement.className, statement.field, statement.loc);
        return { kind: "block", body: [
          { kind: "varDecl", localId: receiver.localId, init: statement.obj, loc: statement.loc },
          store, restoredOnBag(receiver, statement.className, statement.field, record, statement.loc) ?? guarded(record, statement.className, statement.field),
        ], loc: statement.loc };
      },
      expr: (expression) => {
        if (expression.kind !== "fieldIncDec" || instrumented.has(expression) || !tracked(expression.className, expression.field)) return expression;
        const receiver = local(expression.obj.type, expression.loc), result = local(expression.type, expression.loc);
        const update: Extract<IrExpr, { kind: "fieldIncDec" }> = { ...expression, obj: receiver };
        instrumented.add(update);
        return { kind: "seqExpr", stmts: [
          { kind: "varDecl", localId: receiver.localId, init: expression.obj, loc: expression.loc },
          { kind: "varDecl", localId: result.localId, init: update, loc: expression.loc },
          restoredOnBag(receiver, expression.className, expression.field, created(receiver, expression.className, expression.field, expression.loc), expression.loc) ??
            guarded(created(receiver, expression.className, expression.field, expression.loc), expression.className, expression.field),
        ], result, type: expression.type, loc: expression.loc };
      },
    });
  }
  if (native) functions.push({ name: named, params: [{ localId: "value", name: "value", type: DYN }, { localId: "key", name: "key", type: STRING }], returnType: VOID,
    locals: [{ id: "value", name: "value", type: DYN, mutable: false }, { id: "key", name: "key", type: STRING, mutable: false }],
    body: [{ kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.bagCreateField", args: [
      { kind: "call", callee: classPropertiesHelper(lowerer, loc).name, args: [value], type: DYN, loc }, varRef("key", STRING, loc)], type: BOOL, loc }, type: BOOL, loc }, then: [
      { kind: "exprStmt", expr: { kind: "call", callee: name, args: [value, { kind: "dynFrom", value: varRef("key", STRING, loc), type: DYN, loc }], type: VOID, loc }, loc },
    ], else_: null, loc }], loc });
  functions.push({ name, params: [{ localId: "value", name: "value", type: DYN }, { localId: "key", name: "key", type: DYN }], returnType: VOID,
    locals: [{ id: "value", name: "value", type: DYN, mutable: false }, { id: "key", name: "key", type: DYN, mutable: false }, { id: "bag", name: "bag", type: DYN, mutable: false }],
    body: [
      { kind: "varDecl", localId: "bag", init: { kind: "call", callee: classPropertiesHelper(lowerer, loc).name, args: [value], type: DYN, loc }, loc },
      { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.hasOwnComputed", args: [bag, key], type: BOOL, loc }, type: BOOL, loc }, then: [
        { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.defineProperty", args: [bag, lowerer.coerceToExpected(key, DYN), { kind: "dynObjLit", fields: [
          { key: { kind: "strLit", value: "value", type: STRING, loc }, value: dynUndefinedExpr(loc) },
          ...["writable", "enumerable", "configurable"].map((key) => ({ key: { kind: "strLit" as const, value: key, type: STRING, loc }, value: lowerer.coerceToExpected({ kind: "boolLit", value: true, type: BOOL, loc }, DYN) })),
        ], type: DYN, loc }], type: DYN, loc }, loc },
      ], else_: null, loc },
    ], loc,
  });
}

type ComputedDispatch = Omit<PropertyDispatch, "name"> & { keyLocal: string; branchIndex: number; dynamicKey: boolean; numericKey: boolean; probe: "in" | "own" | "enumerable" | undefined };


/** Calls on native class capsules keep the instance's compiled methods. The
 * reachable-body fixed point discovers both the boxed classes and method
 * names before generating checked native dispatch; ordinary dyn receivers
 * continue through their existing runtime implementation. */
/** SCRIPTC_CHECK_DISPATCH_SCANS=1: every reused dispatch-site summary is checked against a fresh walk. */
const CHECK_DISPATCH_SCANS = process.env["SCRIPTC_CHECK_DISPATCH_SCANS"] === "1";

/** What one body holds for the class dispatch discovery (ClassDynamicDispatch.processWave), from one walk. */
interface DispatchSiteSummary {
  statements: IrStmt[];
  length: number;
  first: IrStmt | undefined;
  last: IrStmt | undefined;
  /** Types boxed into dyn: `dynFrom` values, thrown values under native dyn, and the receivers of own enumerable field
   * writes and updates (`fieldClass`: they box only while that class tracks its own fields). */
  discovered: { type: IrType; fieldClass?: string }[];
  /** Types handed to page JavaScript (`jsMarshal` values, `jsExit` function types). */
  escapes: IrType[];
  serializes: boolean;
  fromPage: boolean;
  readsPrototype: boolean;
  /** Reads an untyped value's descriptors or own names (REFLECTION_LIB_CALLS, reflectsThroughPage). */
  reflectsMembers: boolean;
  /** Defines properties on an untyped value (REDEFINITION_LIB_CALLS, redefinesThroughPage). */
  redefines: boolean;
  /** Writes untyped values' properties (`o.m = f`, `o[k] = f`), any of which may be a prototype view a program reached: the
   * names written by name, and whether any by computed key (every name). */
  writtenNames: string[];
  writesComputed: boolean;
  /** Sites the dispatch rewrite can change. */
  rewrite: boolean;
}

/** The reads of an untyped value's own members that see a prototype's methods and accessors as well as its data: a program
 * that makes them gets complete prototype views off class values (boxedClassPrototype); one that does not cannot tell.
 * On a page with a JavaScript engine the program may call the page's own functions instead (REFLECTION_MEMBERS). */
const REFLECTION_LIB_CALLS = new Set(["dyn.getOwnPropertyDescriptor", "dyn.getOwnPropertyDescriptors", "dyn.getOwnPropertyNames", "dyn.ownKeys"]);
const REFLECTION_MEMBERS = new Set(["getOwnPropertyDescriptor", "getOwnPropertyDescriptors", "getOwnPropertyNames", "ownKeys"]);

/** `Object.getOwnPropertyDescriptor` (or another of `members`) of the page's Object or Reflect, called or taken as a value. */
function reflectsThroughPage(expr: IrExpr, members = REFLECTION_MEMBERS): boolean {
  const pageGlobal = (global: IrExpr | undefined): boolean =>
    global?.kind === "jsOp" && global.op === "globalGet" && (global.name === "Object" || global.name === "Reflect");
  // (Called on the page's Object as an untyped receiver.)
  if (expr.kind === "dynInvoke") return members.has(expr.method) && expr.recv.kind === "dynFromJsval" && pageGlobal(expr.recv.value);
  if (expr.kind !== "jsOp" || expr.op !== "getProp" && expr.op !== "callMethod" || !members.has(expr.name ?? "")) return false;
  return pageGlobal(expr.args[0]);
}

/** The compiled answers to the page's reflection on a class value (WasmGC native dyn, in a program that reflects): its own
 * property descriptors and names, static members included. The module exports them (dynFnOwnDescriptor, dynFnOwnNames), and
 * the host's page function for the class value answers Object.getOwnPropertyDescriptor and getOwnPropertyNames with them. */
export const PAGE_REFLECTION_HELPERS = { descriptor: "%dyn.class.ownDescriptor", names: "%dyn.class.ownNames" } as const;

/** The definitions of an untyped value's properties: in a program that makes them and also reflects a class's prototype,
 * that class's members are guarded (redefined-members.ts). The compiler's own objects (the prototype views, module namespace
 * and CommonJS exports objects) are defined by helpers whose definitions do not count. */
const REDEFINITION_LIB_CALLS = new Set(["dyn.defineProperty", "dyn.defineProps", "dyn.reflectDefine", "dyn.definePropertyShapes", "dyn.definePropsShapes"]);
const REDEFINITION_MEMBERS = new Set(["defineProperty", "defineProperties"]);
/** Whether a definition's target may be a class's prototype view, which only the prototype helpers make, as an untyped
 * value: not a literal the definition builds itself (the strings array of a tagged template, `Object.defineProperty({}, …)`),
 * nor the untyped view of a value whose own type is something else (a record, a list, a class instance or class value). */
function mayBeView(target: IrExpr | undefined): boolean {
  if (target === undefined) return true;
  if (target.kind === "dynArrLit" || target.kind === "dynObjLit") return false;
  if (target.kind !== "dynFrom") return true;
  const kind = target.value.type.kind;
  return kind === "dyn" || kind === "jsval" || kind === "union";
}
/** Whether a reflection's target may be a class value: an untyped value, or a class value itself; not a literal the call
 * builds, nor the untyped view of a value whose own type is something else (a record, a list, a class instance). */
function mayBeClassValue(target: IrExpr | undefined): boolean {
  if (target === undefined) return true;
  if (target.kind !== "dynFrom") return true;
  const kind = target.value.type.kind;
  return kind === "dyn" || kind === "jsval" || kind === "union" || kind === "classval";
}
const definingHelper = (name: string): boolean => name === "%dyn.class.defineProperty" ||
  ["%prototype.data.", "%prototype.descriptor.", "%ns.object", "%cjs.exports"].some((prefix) => name.startsWith(prefix));

/** The libCalls the dispatch rewrite can change. */
const DISPATCH_REWRITE_LIB_CALLS = new Set([
  "bytes.construct", "dyn.keySet", "dyn.keySetComputed", "dyn.iterator", "dyn.arrayFromIterator", "dyn.toString",
  "dyn.stringConstructor", "dyn.forInKeys", "dyn.hasKeyComputed", "dyn.hasOwnComputed", "dyn.propertyIsEnumerableComputed",
  "dyn.defineProperty", "dyn.getPrototype", "dyn.classTestPrototype", "dyn.reflectGet", "dyn.reflectSet",
  "dyn.getOwnPropertyDescriptor", "dyn.getOwnPropertyDescriptors",
]);

function scanDispatchSites(body: IrStmt[]): DispatchSiteSummary {
  const summary: DispatchSiteSummary = {
    statements: body, length: body.length, first: body[0], last: body[body.length - 1],
    discovered: [], escapes: [], serializes: false, fromPage: false, readsPrototype: false, reflectsMembers: false, redefines: false,
    writtenNames: [], writesComputed: false, rewrite: false,
  };
  everyStmtList(body, {
    stmt: (statement) => {
      if (statement.kind === "fieldSet" && isClassOwnEnumerableFieldName(statement.field))
        summary.discovered.push({ type: statement.obj.type, fieldClass: statement.className });
      // A thrown class instance is caught untyped: it reaches dynamic reads like a boxed one.
      if (statement.kind === "throw" && nativeDyn()) summary.discovered.push({ type: statement.value.type });
      return true;
    },
    expr: (expr) => {
      if (expr.kind === "jsonStringify" || expr.kind === "libCall" &&
          (expr.fn === "json.stringifyValue" || expr.fn === "json.stringifyReplacer")) summary.serializes = true;
      switch (expr.kind) {
        case "dynFrom": summary.discovered.push({ type: expr.value.type }); break;
        case "dynFromJsval": summary.fromPage = true; break;
        // A class instance handed to page JavaScript (directly, inside a composite, or as an argument of a page
        // callback) is reached through its facade's prototype: its methods must be compiled.
        case "jsMarshal": summary.escapes.push(expr.value.type); break;
        case "jsExit": if (expr.type.kind === "func") summary.escapes.push(expr.type); break;
        case "fieldIncDec":
          if (isClassOwnEnumerableFieldName(expr.field)) summary.discovered.push({ type: expr.obj.type, fieldClass: expr.className });
          break;
        case "dynInvoke":
          if (reflectsThroughPage(expr)) summary.reflectsMembers = true;
          if (reflectsThroughPage(expr, REDEFINITION_MEMBERS)) summary.redefines = true;
          summary.rewrite = true;
          break;
        case "dynKeyGet":
        case "dynHasKey":
          summary.rewrite = true;
          break;
        case "dynCheck":
          if (isDynTypedRefType(expr.type)) summary.rewrite = true;
          break;
        case "jsOp":
          if (reflectsThroughPage(expr)) summary.reflectsMembers = true;
          if (reflectsThroughPage(expr, REDEFINITION_MEMBERS)) summary.redefines = true;
          break;
        case "call":
          if (expr.callee === "%dyn.class.defineProperty" && mayBeView(expr.args[0])) summary.redefines = true;
          if (expr.callee === "%dyn.class.properties" && expr.args[0]?.kind === "dynFrom" && isDynTypedRefType(expr.args[0].value.type)) summary.rewrite = true;
          break;
        case "libCall":
          if (expr.fn === "dyn.getPrototype" || expr.fn === "dyn.classTestPrototype") summary.readsPrototype = true;
          if (REFLECTION_LIB_CALLS.has(expr.fn)) summary.reflectsMembers = true;
          if (REDEFINITION_LIB_CALLS.has(expr.fn) && mayBeView(expr.args[0])) summary.redefines = true;
          // A write straight into a class's prototype view (`C.prototype[k] = f`, class-prototypes.ts): it may replace a member.
          if ((expr.fn === "dyn.keySetComputed" || expr.fn === "dyn.keySet") && expr.args[0]?.kind === "call" && expr.args[0].callee.startsWith("%prototype.data.")) summary.redefines = true;
          // A write into an untyped value that may be a prototype view (a descriptor's value, Object.getPrototypeOf's
          // answer): it replaces a member as a definition does.
          if ((expr.fn === "dyn.keySet" || expr.fn === "dyn.keySetComputed") && mayBeView(expr.args[0])) {
            if (expr.fn === "dyn.keySet" && expr.args[1]?.kind === "strLit") summary.writtenNames.push(expr.args[1].value);
            else summary.writesComputed = true;
          }
          if (DISPATCH_REWRITE_LIB_CALLS.has(expr.fn)) summary.rewrite = true;
          break;
      }
      return true;
    },
  });
  return summary;
}

/** A summary's content, for SCRIPTC_CHECK_DISPATCH_SCANS. */
const summaryKey = (s: DispatchSiteSummary): unknown => [
  s.discovered.map((d) => [typeKey(d.type), d.fieldClass ?? null]), s.escapes.map(typeKey), s.serializes, s.fromPage, s.readsPrototype, s.reflectsMembers, s.redefines,
  s.writtenNames, s.writesComputed, s.rewrite,
];

/** Every string-keyed set and map of a dispatch state, by field name, as sorted keys: what its program-dependent
 * dispatchers (`%dyn.class.*`) enumerate (boxed and constructed classes, property and prototype classes, the access
 * forms requested, ...). Read by reflection so a field added later is covered too. A separately compiled object records
 * it (IrModule.objectDispatch); the linker requires each header-mode object's to be covered by the program's. */
export function dispatchStateNames(state: ClassDynamicDispatch): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [field, value] of Object.entries(state)) {
    const keys = value instanceof Set ? [...value] : value instanceof Map ? [...value.keys()] : null;
    if (keys === null || !keys.every((key): key is string => typeof key === "string")) continue;
    out[field] = keys.sort();
  }
  return out;
}

/** Whether `body` names the local `id`. */
const readsLocal = (body: readonly IrStmt[], id: string): boolean =>
  JSON.stringify(body, (k, v) => k === "loc" || k === "type" ? undefined : typeof v === "bigint" ? `${v}n` : v).includes(`"localId":${JSON.stringify(id)}`);

export class ClassDynamicDispatch {
  constructor(private readonly asyncFree = false) {}

  private readonly generatorDispatch = new GeneratorDynamicDispatch();
  private readonly constructionDispatch = new ClassConstructionDispatch();
  /** Each generated table serves every site that reaches it (upstream scriptc 3b5e23361). */
  shareGenerated(lowerer: Lowerer): void {
    for (const fn of this.generated) lowerer.shareHelper(fn);
  }
  private readonly boxed = new Set<string>();
  private readonly boxedConstructors = new Set<string>();
  private readonly dispatches = new Map<string, Dispatch>();
  private readonly memberReads = new Map<string, string>();
  /** `%dyn.class.protoCall` helpers by method name and arity: the call site's invoke, and the class dispatcher the helper
   * takes once a boxed class declares the name (prototypeMethodCall, upgradePrototypeCalls). */
  private readonly prototypeCalls = new Map<string, { fn: IrFunction; source: Invoke; dispatch?: Dispatch }>();
  private readonly properties = new Map<string, PropertyDispatch>();
  private readonly computed = new Map<string, ComputedDispatch>();
  private readonly indexed = new Map<string, IrFunction>();
  private readonly computedClassHelpers = new Map<string, IrFunction>();
  /** Per-class helpers by their structure (parameters, result, locals and body, source locations aside): dispatchers
   * that differ only in what the class's arm never sees (an optional read and a plain one, a dynamic key and a string
   * one) share one helper instead of each carrying a copy. */
  private readonly structuralHelpers = new Map<string, IrFunction>();
  private normalization: IrFunction | null = null;
  private normalizationKey = "";
  private staticPropertyBag: IrFunction | null = null;
  private readonly staticBagClasses = new Set<string>();
  private staticsByKey: IrFunction | null = null;
  private readonly staticsByKeyClasses = new Set<string>();
  private propertyBag: IrFunction | null = null;
  private readonly errorStrings = new Map<string, IrFunction>();
  private readonly bagClasses = new Set<string>();
  private readonly bagInitializers = new Map<string, Extract<IrStmt, { kind: "fieldSet" }>[]>();
  private readonly typedPropertyBags = new Map<string, IrFunction>();
  private readonly generated = new Set<IrFunction>();
  private constructDispatch: IrFunction | null = null;
  private readonly constructors = new Map<string, ClassInfo>();
  private readonly constructed = new Set<string>();
  private readonly instanceTests = new Map<string, Set<string>>();
  /** The class tests and method receivers that look behind a Proxy. */
  private readonly unproxied = new Set<string>();
  private readonly jsonPrototypes = new Set<string>();
  private serializesClasses = false;
  private descriptorHelper: IrFunction | null = null;
  private prototypeHelper: IrFunction | null = null;
  /** `%dyn.class.ownDescriptorOf` / `ownDescriptorsOf`, once made (a class value's own `prototype` descriptor). */
  private descriptorHelpers = new Map<string, IrFunction>();
  private readonly prototypeClasses = new Set<string>();
  /** The prototype reads that only compare: `Object.getPrototypeOf(x) === y` and a class test's walk, each with the
   * classes it already answers for. */
  private readonly prototypeIdentityHelpers = new Map<string, { fn: IrFunction; classes: Set<string> }>();
  private readonly instancePrototypes = new Map<string, { fn: IrFunction; classes: Set<string> }>();
  private readonly checkedCasts = new Map<string, { fn: IrFunction; classes: Set<string> }>();
  private enumeration: IrFunction | null = null;
  private readonly enumerationClasses = new Set<string>();
  /** Classes whose arm answers the for-in presence recheck (`%dyn.class.forInHasKey`) through the `in` probe. */
  private readonly presenceClasses = new Set<string>();

  process(lowerer: Lowerer, functions: readonly IrFunction[]): boolean {
    const changed = this.processWave(lowerer, functions);
    this.settleBagReads();
    // The LLVM lane copies a record into a plain object where it becomes untyped: the test would always fail.
    if (nativeDyn() && !llvmLaneTarget()) this.placeRecordGuards();
    return changed;
  }

  /** Native dyn: each constant-key property helper first answers a typed record (React's props and elements behind
   * `any`) with the access on the record itself, the same value its class arms and bag tail reach after missing every
   * class. The guard is re-seated first after every wave, since class arms are inserted at the front. */
  private placeRecordGuards(): void {
    for (const dispatch of this.properties.values()) {
      if (!dispatch.recordAccess) continue;
      const body = dispatch.fn.body.filter((stmt) => !classChainGuards.has(stmt));
      const loc = dispatch.fn.loc;
      const access = structuredClone(dispatch.recordAccess);
      const guard: IrStmt = { kind: "if", cond: { kind: "libCall", fn: "dyn.isTypedRecord", args: [varRef("p.0", DYN, loc)], type: BOOL, loc },
        then: dispatch.write ? [{ kind: "exprStmt", expr: access, loc }, { kind: "return", value: null, loc }] : [{ kind: "return", value: access, loc }],
        else_: null, loc };
      classChainGuards.add(guard);
      dispatch.fn.body = [guard, ...body];
    }
  }

  /** Classes whose instances can reach page JavaScript. */
  private readonly pageEscaped = new Set<string>();
  private pageValuesReadBack = false;
  private readsPrototype = false;
  /** Whether the program reads untyped values' descriptors or own names (REFLECTION_LIB_CALLS). */
  private reflectsMembers = false;
  /** Whether the program defines properties on untyped values (redefines), outside the prototype views' own helpers. */
  private redefines = false;
  /** The names the program writes into untyped values by name, and whether it writes any by computed key: a member of a
   * prototype view under one of them may be replaced by a plain write (redefined-members.ts guards it). */
  private writtenNames = new Set<string>();
  private writesComputed = false;
  /** PAGE_REFLECTION_HELPERS, once made. */
  private pageReflection: IrFunction[] | null = null;
  /** The class members redefined-members.ts has guarded. */
  private readonly guardedMembers = new Set<string>();
  /** Top-level classes whose `prototype` read off a class value answered the data view before the program was seen to
   * reflect: their views complete when it is. */
  private readonly dataPrototypes = new Set<string>();
  private boxedPrototype(lowerer: Lowerer, info: ClassInfo, loc: SrcLoc): IrExpr | null {
    if (this.reflectsMembers) return boxedClassPrototype(lowerer, info, loc);
    if (!info.localClass) this.dataPrototypes.add(info.def.name);
    return classPrototypeData(lowerer, info, loc, info.localClass
      // A function-local class: the prototype of this evaluation's class object.
      ? { kind: "dynCheck", value: varRef("p.0", DYN, loc), type: { kind: "classval", className: info.def.name }, loc } : undefined);
  }
  private pageEscapes(lowerer: Lowerer, type: IrType, seen: Set<string>): void {
    const key = typeKey(type);
    if (seen.has(key)) return;
    seen.add(key);
    switch (type.kind) {
      case "object": this.notePageEscape(lowerer, type.className); break;
      case "array": this.pageEscapes(lowerer, type.elem, seen); break;
      case "record": {
        const shape = lowerer.shapes.get(type.shapeId);
        shape?.fields.forEach((field) => this.pageEscapes(lowerer, field.type, seen));
        if (shape?.indexValue) this.pageEscapes(lowerer, shape.indexValue, seen);
        break;
      }
      case "union": lowerer.unions.get(type.unionId)?.arms.forEach((arm) => this.pageEscapes(lowerer, arm, seen)); break;
      case "func": type.params.forEach((param) => this.pageEscapes(lowerer, param, seen)); this.pageEscapes(lowerer, type.ret, seen); break;
      case "promise": this.pageEscapes(lowerer, type.inner, seen); break;
      // A Map / Set crossing to the page hands its keys and values (class instances among them) to page-typed code too.
      case "map": this.pageEscapes(lowerer, type.key, seen); this.pageEscapes(lowerer, type.value, seen); break;
      case "set": this.pageEscapes(lowerer, type.elem, seen); break;
    }
  }
  /** Every JavaScript-visible method and accessor on the class chain of an
   * escaping class, and of its constructible subclasses, becomes reachable:
   * the page calls them through the facade's prototype chain. */
  private notePageEscape(lowerer: Lowerer, className: string): void {
    if (this.pageEscaped.has(className)) return;
    this.pageEscaped.add(className);
    const info = lowerer.classes.get(className);
    if (!info || info.builtinError || info.builtinEmitter || info.builtinStream || info.def.runtime) return;
    // Speculative: the page may never call them, so a method that does not
    // compile is omitted (and refused on the page) instead of failing the build.
    const noteAll = (target: ClassInfo): void => {
      lowerer.speculativeEdges = true;
      try {
        // Each concrete class's nearest declaration of every member (the
        // walk below visits every constructible subclass, so overrides are
        // covered without recording virtual edges, which would later fire
        // as real ones).
        for (let owner: ClassInfo | null = target; owner && !owner.def.runtime; owner = owner.base)
          for (const method of owner.methods.keys()) {
            if (method.startsWith("#")) continue;
            const found = lowerer.findMethodOn(target, method);
            // A library (asyncFree) graph refuses async and generator methods reached through untyped values (the
            // SC4005 fence in this pass), so the page escape does not make them reachable either.
            if (found && this.asyncFree && (found.sig.gen || found.sig.async)) continue;
            if (found && !found.sig.abstract) lowerer.noteEdge(`%${found.declarer.def.name}.${method}`);
          }
      } finally { lowerer.speculativeEdges = false; }
    };
    const walk = (current: ClassInfo): void => {
      current.def.pageVisible = true;
      if (current === info || lowerer.classCanBeConstructed(current)) noteAll(current);
      current.subclasses.forEach(walk);
    };
    walk(info);
  }

  /** With no class instance or constructor reaching dyn, both bag
   * normalizers return their argument, so a read's fallback test "did
   * normalization return the receiver" always holds and its other arm is
   * dead. Release cannot fold that test for page values (it calls ===), so
   * each dispatcher carried two copies of the read behind it. Choose the
   * tail after every wave: a later wave can box a class and give the bags
   * arms, which restores the full fallback. */
  private settleBagReads(): void {
    const identity = (fn: IrFunction | null): boolean => {
      if (!fn) return true;
      const body = fn.body.filter((stmt) => !classChainGuards.has(stmt));
      const only = body.length === 1 ? body[0] : undefined;
      return only?.kind === "return" && only.value?.kind === "varRef" && only.value.localId === fn.params[0]?.localId;
    };
    const plain = !!this.propertyBag && identity(this.propertyBag) && identity(this.staticPropertyBag) && !this.normalization;
    for (const dispatch of this.properties.values()) {
      if (!dispatch.tails) continue;
      const tail = dispatch.fn.body[dispatch.fn.body.length - 1];
      if (tail?.kind === "return") tail.value = plain ? dispatch.tails.direct : dispatch.tails.fallback;
    }
  }

  /** Per-function dispatch sites (processWave's discovery), by function. A summary is reused while the function's
   * statement list is the same array with the same length and the same first and last statements: the rewrite below
   * replaces the lists it changes, and generated helpers grow by appending. Prototype data helpers gain slots inside
   * their initialization block, so they are scanned on every wave (upstream's rule). SCRIPTC_CHECK_DISPATCH_SCANS=1
   * checks every reused summary against a fresh walk. */
  private readonly sites = new Map<IrFunction, DispatchSiteSummary>();
  private readonly namedAccesses = new Map<string, IrFunction>();
  /** A prototype identity helper (`%dyn.class.prototypeIdentity`, `%dyn.class.testPrototype`), made on first use from
   * `template`, the library call it answers for values of no class: the class arms join it as classes are boxed.
   * Whether it was made now. */
  private prototypeIdentityHelper(lowerer: Lowerer, name: string, template: IrExpr & { kind: "libCall" }): boolean {
    if (this.prototypeIdentityHelpers.has(name)) return false;
    const loc = template.loc;
    const fn: IrFunction = { name, params: [{ localId: "value", name: "value", type: DYN }],
      locals: [{ id: "value", name: "value", type: DYN, mutable: false }], returnType: DYN, loc,
      body: [{ kind: "return", value: { ...template, args: [varRef("value", DYN, loc)] }, loc }] };
    this.prototypeIdentityHelpers.set(name, { fn, classes: new Set() });
    lowerer.liftedFns.push(fn);
    this.generated.add(fn);
    return true;
  }

  /** `%dyn.isPrototypeOf(receiver, value, name)` (made on first use): Object.prototype.isPrototypeOf. An object value
   * and a receiver that is not nullish walk the value's prototype chain, its first step through the prototype identity
   * helper (a compiled class instance's prototype is its class's prototype data) and each next through the value's
   * own prototype, until the receiver or the chain's end; anything else is the receiver's own `isPrototypeOf` call
   * (false for a primitive, the TypeError for a nullish receiver). Whether it was made now. */
  private isPrototypeOfHelper(lowerer: Lowerer, loc: SrcLoc): boolean {
    if (lowerer.liftedFns.some((fn) => fn.name === IS_PROTOTYPE_OF)) return false;
    this.prototypeIdentityHelper(lowerer, "%dyn.class.prototypeIdentity",
      { kind: "libCall", fn: "dyn.getPrototype", args: [], type: DYN, loc, prototypeIdentityOnly: true });
    this.readsPrototype = true;
    const receiver = varRef("p.0", DYN, loc), value = varRef("p.1", DYN, loc), current = varRef("p.walk", DYN, loc);
    const typeIs = (name: string): IrExpr => ({ kind: "strEq", negated: false,
      left: { kind: "libCall", fn: "dyn.typeof", args: [value], type: STRING, loc }, right: { kind: "strLit", value: name, type: STRING, loc }, type: BOOL, loc });
    const nullish = (x: IrExpr): IrExpr => ({ kind: "dynTest", test: "nullish", value: x, type: BOOL, loc });
    const answer = (b: boolean): IrStmt => ({ kind: "return", value: { kind: "dynFrom", value: { kind: "boolLit", value: b, type: BOOL, loc }, type: DYN, loc }, loc });
    const objectLike: IrExpr = { kind: "logical", op: "||", left: { kind: "logical", op: "&&", left: typeIs("object"),
      right: { kind: "unary", op: "!", operand: nullish(value), type: BOOL, loc }, type: BOOL, loc }, right: typeIs("function"), type: BOOL, loc };
    const fn: IrFunction = {
      name: IS_PROTOTYPE_OF, returnType: DYN, loc,
      params: [{ localId: "p.0", name: "receiver", type: DYN }, { localId: "p.1", name: "value", type: DYN }, { localId: "p.calleeName", name: "calleeName", type: STRING }],
      locals: [{ id: "p.0", name: "receiver", type: DYN, mutable: false }, { id: "p.1", name: "value", type: DYN, mutable: false },
        { id: "p.calleeName", name: "calleeName", type: STRING, mutable: false }, { id: "p.walk", name: "walk", type: DYN, mutable: true }],
      body: [
        { kind: "if", cond: { kind: "logical", op: "||", left: { kind: "unary", op: "!", operand: objectLike, type: BOOL, loc }, right: nullish(receiver), type: BOOL, loc },
          then: [{ kind: "return", value: { kind: "dynInvoke", recv: receiver, method: "isPrototypeOf", calleeName: "isPrototypeOf", args: [value], type: DYN, loc,
            calleeNameValue: varRef("p.calleeName", STRING, loc) }, loc }], else_: null, loc },
        { kind: "varDecl", localId: "p.walk", init: { kind: "call", callee: "%dyn.class.prototypeIdentity", args: [value], type: DYN, loc }, loc },
        { kind: "while", cond: { kind: "boolLit", value: true, type: BOOL, loc }, body: [
          { kind: "if", cond: nullish(current), then: [answer(false)], else_: null, loc },
          { kind: "if", cond: { kind: "dynScalarEq", left: current, right: receiver, identity: true, type: BOOL, loc }, then: [answer(true)], else_: null, loc },
          { kind: "assign", localId: "p.walk", value: { kind: "libCall", fn: "dyn.getPrototype", args: [current], type: DYN, loc }, loc },
        ], loc },
      ],
    };
    lowerer.shareHelper(IS_PROTOTYPE_OF);
    lowerer.liftedFns.push(fn);
    this.generated.add(fn);
    return true;
  }

  private sitesOf(fn: IrFunction): DispatchSiteSummary {
    const cached = this.sites.get(fn);
    const body = fn.body;
    if (cached && !fn.name.startsWith("%prototype.data.") && cached.statements === body && cached.length === body.length &&
        cached.first === body[0] && cached.last === body[body.length - 1]) {
      if (CHECK_DISPATCH_SCANS && JSON.stringify(summaryKey(cached)) !== JSON.stringify(summaryKey(scanDispatchSites(body))))
        throw new InternalCompilerError(`reused dispatch sites of ${fn.name} disagree with a fresh scan`);
      return cached;
    }
    const fresh = scanDispatchSites(body);
    this.sites.set(fn, fresh);
    return fresh;
  }

  private processWave(lowerer: Lowerer, functions: readonly IrFunction[]): boolean {
    // Dispatch tables grow between worklist waves. Keep their normalization
    // entry ahead of every newly inserted branch after rebuilding the tables.
    for (const fn of this.normalizedDispatches()) {
      const first = fn.body[0];
      if (first?.kind === "assign" && first.value.kind === "call" && first.value.callee === this.normalization?.name) fn.body.shift();
    }
    let changed = refreshErrorMethodDispatch(lowerer, functions);
    changed = refreshClassMethodValueSelections(lowerer) || changed;
    changed = refreshErrorPropertyDispatch(lowerer, functions) || changed;
    changed = this.generatorDispatch.process(lowerer, functions, this.generated) || changed;
    changed = this.constructionDispatch.process(lowerer, functions) || changed;
    const seenTypes = new Set<string>();
    const rewrite = new Set<IrFunction>();
    let sawFromPage = false;
    const discover = (type: IrType): void => {
      const key = typeKey(type);
      if (seenTypes.has(key)) return;
      seenTypes.add(key);
      if (type.kind === "object") {
        if (isDynTypedRefType(type)) this.boxed.add(type.className);
      }
      else if (type.kind === "classval") this.boxedConstructors.add(type.className);
      else if (type.kind === "array") discover(type.elem);
      else if (type.kind === "record") {
        const shape = lowerer.shapes.get(type.shapeId);
        shape?.fields.forEach((field) => discover(field.type));
        if (shape?.indexValue) discover(shape.indexValue);
      } else if (type.kind === "union") lowerer.unions.get(type.unionId)?.arms.forEach(discover);
      else if (type.kind === "func") discover(type.ret);
      else if (type.kind === "promise") discover(type.inner);
    };
    const boxedBefore = this.boxed.size;
    const boxedConstructorsBefore = this.boxedConstructors.size;
    // Each function's sites, from one walk, kept while its body is unchanged (upstream 9433c2ad3): a wave replays them
    // instead of walking every body again.
    for (const fn of functions) {
      const sites = this.sitesOf(fn);
      for (const { type, fieldClass } of sites.discovered) {
        // Field-creation instrumentation boxes a receiver only while its class tracks its own fields.
        if (fieldClass === undefined || lowerer.classes.get(fieldClass)?.def.tracksOwnFields) discover(type);
      }
      for (const type of sites.escapes) this.pageEscapes(lowerer, type, new Set());
      if (sites.serializes) this.serializesClasses = true;
      if (sites.fromPage) sawFromPage = true;
      if (sites.readsPrototype) this.readsPrototype = true;
      if (sites.reflectsMembers) this.reflectsMembers = true;
      if (sites.redefines && !definingHelper(fn.name)) this.redefines = true;
      if (!definingHelper(fn.name) && !this.generated.has(fn)) {
        for (const name of sites.writtenNames) this.writtenNames.add(name);
        if (sites.writesComputed) this.writesComputed = true;
      }
      if (sites.rewrite) rewrite.add(fn);
    }
    // A program that defines properties on untyped values may redefine a member on a class's prototype view: the members of
    // every class with a view run what the view holds once it holds another function.
    if (this.redefines || this.writesComputed) changed = guardRedefinedMembers(lowerer, functions, this.guardedMembers) || changed;
    else if (this.writtenNames.size > 0) changed = guardRedefinedMembers(lowerer, functions, this.guardedMembers, this.writtenNames) || changed;
    // WasmGC native dyn: a class value that reaches the page is a page function; in a program that reflects, the page's
    // reflection on it answers the compiled class's own properties (its statics) through these helpers.
    if (this.reflectsMembers && !this.pageReflection && nativeDyn() && browserTarget() && !llvmLaneTarget()) {
      const loc = functions[0]?.loc ?? { file: "", start: 0, end: 0 };
      const value = varRef("value", DYN, loc), key = varRef("key", DYN, loc);
      const helper = (name: string, params: string[], body: IrExpr): IrFunction => ({ name, params: params.map((id) => ({ localId: id, name: id, type: DYN })),
        locals: params.map((id) => ({ id, name: id, type: DYN, mutable: false })), returnType: DYN, body: [{ kind: "return", value: body, loc }], loc });
      this.pageReflection = [
        helper(PAGE_REFLECTION_HELPERS.descriptor, ["value", "key"], { kind: "libCall", fn: "dyn.getOwnPropertyDescriptor", args: [value, key], type: DYN, loc }),
        helper(PAGE_REFLECTION_HELPERS.names, ["value"], { kind: "libCall", fn: "dyn.getOwnPropertyNames", args: [value], type: DYN, loc }),
      ];
      for (const fn of this.pageReflection) { lowerer.shareHelper(fn.name); lowerer.liftedFns.push(fn); }
      changed = true;
    }
    // The arms already answering a data view answer the same object (the class's prototype helper), which reflection fills.
    if (this.reflectsMembers && this.dataPrototypes.size > 0) {
      for (const name of [...this.dataPrototypes].sort()) {
        const info = lowerer.classes.get(name);
        if (info) boxedClassPrototype(lowerer, info, functions[0]?.loc ?? { file: "", start: 0, end: 0 });
      }
      this.dataPrototypes.clear();
      changed = true;
    }
    // A page-held class instance read back into dyn for Object.getPrototypeOf answers its class prototype, so every class
    // that reached the page is one the prototype lookup must know.
    if (sawFromPage) this.pageValuesReadBack = true;
    if (this.pageValuesReadBack && this.readsPrototype)
      for (const className of this.pageEscaped) { const info = lowerer.classes.get(className); if (info && isDynTypedRefType({ kind: "object", className })) this.boxed.add(className); }
    // A boxed instance reaches the page too (its dyn value crosses as the facade).
    // The classes this pass found join the tables by name, not in the order the scan met them.
    // A value boxed at a class's static type is boxed under its own class, which may be any subclass the program constructs.
    if (classKeyedInstances()) {
      // (Instantiations with bases of their own, generic-bases.ts, are no subclasses of their generic class.)
      const beside = new Map<string, ClassInfo[]>();
      for (const info of lowerer.classes.values()) if (info.def.genericOf && info.base?.def.name !== info.def.genericOf)
        beside.set(info.def.genericOf, [...beside.get(info.def.genericOf) ?? [], info]);
      const add = (info: ClassInfo): void => [...info.subclasses, ...beside.get(info.def.name) ?? []].forEach((sub) => {
        if (lowerer.classCanBeConstructed(sub)) this.boxed.add(sub.def.name);
        add(sub);
      });
      for (const name of [...this.boxed]) {
        const info = lowerer.classes.get(name);
        if (info && boxedAsItsClass(info)) add(info);
      }
    }
    sortAdded(this.boxed, boxedBefore);
    sortAdded(this.boxedConstructors, boxedConstructorsBefore);
    for (const className of this.boxed) this.notePageEscape(lowerer, className);
    if (this.boxed.size === 0 && rewrite.size === 0) return changed;
    // A value boxed at a class's static type can hold an instance of any subclass the program constructs, and the
    // tests below select classes exactly (dyn.typedRefIs): an instanceof table takes those subclasses' arms too, so
    // `u instanceof Sub` and `u instanceof Base` answer for a Sub held at `Base` (after upstream 8dbdee84d9, #3486).
    // Only the instanceof tables: every class arm in the prototype and property tables cost a large program
    // about 380 KB. SCRIPTC_BOX_SUBCLASSES=0 turns this off.
    const instanceClasses = new Set(this.boxed);
    if (process.env["SCRIPTC_BOX_SUBCLASSES"] !== "0") {
      for (const base of this.boxed) {
        for (const sub of lowerer.classes.values()) {
          if (sub.def.name !== base && lowerer.isSubclassOf(sub.def.name, base) && lowerer.classCanBeConstructed(sub) &&
              isDynTypedRefType({ kind: "object", className: sub.def.name })) instanceClasses.add(sub.def.name);
        }
      }
    }
    if (lowerer.proxiesMade) for (const fn of functions) {
      const test = fn.name.startsWith("%dyn.class.instanceof:") || fn.name.startsWith("%dyn.class.valueInstanceof:") ||
        fn.name === "%dyn.class.prototypeIdentity" || fn.name === "%dyn.class.getPrototype";
      if (!test && !fn.name.startsWith("%method.receiver:") || this.unproxied.has(fn.name)) continue;
      this.unproxied.add(fn.name);
      changed = true;
      const loc = fn.loc, behind = (value: IrExpr, trap: string): IrExpr => ({ kind: "libCall", fn: "dyn.unproxied", args: [value, { kind: "strLit", value: trap, type: STRING, loc }], type: DYN, loc });
      const self = fn.params[0]!.localId;
      fn.locals.push({ id: "target", name: "target", type: DYN, mutable: false });
      // A method called on a Proxy of an instance runs on the instance: compiled code reads its fields in place.
      if (!test) {
        fn.body = [{ kind: "varDecl", localId: "target", init: behind(varRef(self, DYN, loc), ""), loc },
          ...transformStmtList(fn.body, { stmt: (statement) => statement, expr: (e) => e.kind === "varRef" && e.localId === self ? { ...e, localId: "target" } : e })];
        continue;
      }
      // `p instanceof C` and Object.getPrototypeOf(p) ask the target, unless the handler answers getPrototypeOf.
      fn.body.unshift({ kind: "varDecl", localId: "target", init: behind(varRef(self, DYN, loc), "getPrototypeOf"), loc }, { kind: "if",
        cond: { kind: "unary", op: "!", operand: { kind: "dynScalarEq", left: varRef("target", DYN, loc), right: varRef(self, DYN, loc), type: BOOL, loc }, type: BOOL, loc },
        then: [{ kind: "return", value: { kind: "call", callee: fn.name, args: [varRef("target", DYN, loc), ...fn.params.slice(1).map((p) => varRef(p.localId, p.type, loc))], type: fn.returnType, loc }, loc }], else_: null, loc });
    }
    for (const fn of functions) {
      if (!fn.name.startsWith("%dyn.class.instanceof:") && !fn.name.startsWith("%dyn.class.valueInstanceof:")) continue;
      const target = fn.name.slice(fn.name.indexOf(":") + 1);
      let checked = this.instanceTests.get(fn.name);
      if (!checked) { checked = new Set(); this.instanceTests.set(fn.name, checked); }
      for (const className of instanceClasses) {
        if (checked.has(className)) continue;
        checked.add(className);
        const subtype = className === target || lowerer.isSubclassOf(className, target);
        if (!subtype && (!lowerer.isSubclassOf(target, className) || boxedAsItsClass(lowerer.classes.get(className)!))) continue;
        const loc = fn.loc;
        const value = varRef("value", DYN, loc);
        const type: IrType = { kind: "object", className };
        const result: IrExpr = subtype && fn.params[1] && lowerer.classes.get(target)?.localClass
          ? { kind: "instanceOfValue", value: { kind: "dynCheck", value, type, loc }, classValue: varRef("class", fn.params[1].type, loc), type: BOOL, loc }
          : subtype ? { kind: "boolLit", value: true, type: BOOL, loc }
          : { kind: "instanceOf", value: { kind: "dynCheck", value, type, loc }, className: target, type: BOOL, loc };
        fn.body.unshift({ kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs", args: [value,
          { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc }, then: [{ kind: "return", value: result, loc }], else_: null, loc });
        changed = true;
      }
    }
    if (!this.propertyBag) {
      this.propertyBag = classPropertiesHelper(lowerer, functions[0]!.loc);
      this.generated.add(this.propertyBag);
      changed = true;
    }
    for (const className of this.boxed) {
      const info = lowerer.classes.get(className);
      if (!info || info.builtinEmitter || info.builtinStream || info.builtinError) continue;
      if (info.symbolFields && info.def.symbolFields === undefined) {
        info.def.symbolFields = [...info.symbolFields].flatMap(([symbol, field]) => {
          const global = lowerer.globalsBySymbol.get(symbol);
          return global?.type.kind === "symbol" ? [{ field, globalId: global.id }] : [];
        });
      }
      // An instance boxed at this class may be of any subclass: each one's checked view answers its getters. The LLVM
      // backend installs them (scr_dyn_class_view_accessors); WasmGC reads an instance's members where it is, so it has none.
      const tagged = (current: ClassInfo): ClassInfo[] => [current, ...current.subclasses.flatMap(tagged)];
      if (llvmLaneTarget()) for (const current of tagged(info)) {
        if (current.def.viewAccessors !== undefined || current.builtinEmitter || current.builtinStream || current.builtinError) continue;
        const entries: { member: string; helper: string }[] = [];
        for (const { member, ret } of viewAccessorsOf(lowerer, current)) {
          const fn = viewAccessorHelper(lowerer, current, member, ret, functions[0]!.loc);
          entries.push({ member, helper: fn.name });
          this.generated.add(fn);
          lowerer.liftedFns.push(fn);
          changed = true;
        }
        current.def.viewAccessors = entries;
      }
      if (this.prototypeHelper && !this.prototypeClasses.has(className)) {
        this.prototypeClasses.add(className);
        const loc = this.prototypeHelper.loc;
        const type: IrType = { kind: "object", className };
        const value = varRef("value", DYN, loc);
        // An unsupported member records its diagnostic and poisons: the
        // build then refuses with it, instead of crashing the wave.
        let prototype: IrExpr | null = null;
        try {
          prototype = reflectClassPrototype(lowerer, info, loc, { kind: "dynCheck", value, type, loc });
        } catch (error) {
          if (!(error instanceof PoisonError)) throw error;
        }
        if (prototype) this.prototypeHelper.body.unshift({ kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs", args: [value,
          { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc },
          then: [{ kind: "return", value: prototype, loc }], else_: null, loc });
        changed = true;
      }
      for (const { fn: helper, classes } of this.prototypeIdentityHelpers.values()) {
        if (classes.has(className)) continue;
        classes.add(className);
        const loc = helper.loc;
        const type: IrType = { kind: "object", className };
        const value = varRef("value", DYN, loc);
        // An unsupported member records its diagnostic and poisons: the
        // build then refuses with it, instead of crashing the wave.
        let prototype: IrExpr | null = null;
        try {
          prototype = classPrototypeData(lowerer, info, loc, { kind: "dynCheck", value, type, loc });
        } catch (error) {
          if (!(error instanceof PoisonError)) throw error;
        }
        if (prototype) helper.body.unshift({ kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs", args: [value,
          { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc },
          then: [{ kind: "return", value: prototype, loc }], else_: null, loc });
        changed = true;
      }
      // An abstract toJSON has no value, and no instance of its own class: the subclasses bring theirs.
      const toJson = this.serializesClasses && !this.jsonPrototypes.has(className) && info.decl ? findMethodOn(lowerer, info, "toJSON") : null;
      if (toJson && !toJson.sig.abstract && info.decl) {
        this.jsonPrototypes.add(className);
        const loc = this.propertyBag.loc;
        const method = classMethodValue(lowerer, info.decl, info, "toJSON", loc);
        const prototype = method ? classPrototypeData(lowerer, info, loc) : null;
        const helper = lowerer.liftedFns.find((fn) => fn.name === info.def.prototypeDataHelper);
        const init = helper?.body[0];
        if (!info.prototypeReflectionReady && method && prototype && init?.kind === "if" && lowerer.dynConvertible(method.type)) {
          const descriptor: IrStmt = { kind: "exprStmt", expr: {
            kind: "libCall", fn: "dyn.defineProperty", args: [prototype,
              { kind: "dynFrom", value: { kind: "strLit", value: "toJSON", type: STRING, loc }, type: DYN, loc },
              { kind: "dynObjLit", fields: [
                { key: { kind: "strLit", value: "value", type: STRING, loc }, value: { kind: "dynFrom", value: method, type: DYN, loc } },
                ...["writable", "configurable"].map((key): { key: IrExpr; value: IrExpr } => ({ key: { kind: "strLit", value: key, type: STRING, loc }, value: { kind: "dynFrom", value: { kind: "boolLit", value: true, type: BOOL, loc }, type: DYN, loc } })),
              ], type: DYN, loc },
            ], type: DYN, loc }, loc };
          init.then.push(descriptor);
          changed = true;
        }
      }
    }
    for (const plan of this.propertyReceivers(lowerer, false, false)) {
      const info = plan.info;
      const className = info.def.name;
      let instancePrototype = this.instancePrototypes.get(plan.capsule.def.name);
      if (!instancePrototype && hasClassPrototypeData(info)) {
        const name = `%class.instancePrototype:${plan.capsule.def.name}`;
        const type: IrType = { kind: "object", className: plan.capsule.def.name };
        const loc = this.propertyBag.loc;
        const fn: IrFunction = { name, params: [{ localId: "this", name: "this", type }],
          locals: [{ id: "this", name: "this", type, mutable: false }], returnType: DYN,
          body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.getPrototype",
            args: [{ kind: "dynObjLit", fields: [], type: DYN, loc }], type: DYN, loc }, loc }], loc };
        plan.capsule.def.instancePrototypeHelper = name;
        instancePrototype = { fn, classes: new Set() };
        this.instancePrototypes.set(plan.capsule.def.name, instancePrototype);
        this.generated.add(fn);
        lowerer.liftedFns.push(fn);
      }
      if (instancePrototype && hasClassPrototypeData(info) && !instancePrototype.classes.has(className)) {
        instancePrototype.classes.add(className);
        const loc = instancePrototype.fn.loc;
        const receiver = varRef("this", instancePrototype.fn.params[0]!.type, loc);
        const prototype = classPrototypeData(lowerer, info, loc, info === plan.capsule ? receiver
          : { kind: "downcast", value: receiver, type: { kind: "object", className }, loc });
        const returned: IrStmt = { kind: "return", value: prototype ?? { kind: "libCall", fn: "dyn.getPrototype",
          args: [{ kind: "dynObjLit", fields: [], type: DYN, loc }], type: DYN, loc }, loc };
        if (info === plan.capsule) instancePrototype.fn.body[instancePrototype.fn.body.length - 1] = returned;
        else instancePrototype.fn.body.unshift({ kind: "if",
          cond: { kind: "instanceOf", value: receiver, className, type: BOOL, loc }, then: [returned], else_: null, loc });
        changed = true;
      }
      const needsPrototype = (current: ClassInfo): boolean => hasClassPrototypeData(current) || current.subclasses.some((child) => lowerer.classCanBeConstructed(child) && needsPrototype(child));
      const prototypeFor = (current: ClassInfo, receiver: IrExpr, loc: SrcLoc): IrExpr | null => {
        const currentReceiver: IrExpr = receiver.type.kind === "object" && receiver.type.className !== current.def.name
          ? { kind: "downcast", value: receiver, type: { kind: "object", className: current.def.name }, loc }
          : receiver;
        let result = classPrototypeData(lowerer, current, loc, currentReceiver);
        for (const child of current.subclasses) {
          if (!lowerer.classCanBeConstructed(child)) continue;
          const selected = prototypeFor(child, receiver, loc);
          if (selected && result) result = { kind: "ternary", cond: { kind: "instanceOf", value: receiver, className: child.def.name, type: BOOL, loc },
            then: selected, else_: result, type: DYN, loc };
        }
        return result;
      };
      for (const existingInit of this.bagInitializers.get(className) ?? []) {
        if (existingInit.value.kind === "dynObjLit" && needsPrototype(info)) {
          const prototype = prototypeFor(info, existingInit.obj, existingInit.loc);
          if (prototype) {
            existingInit.value = { kind: "libCall", fn: "dyn.objCreate", args: [prototype], type: DYN, loc: existingInit.loc };
            changed = true;
          }
        }
      }
      if (this.bagClasses.has(plan.key)) continue;
      this.bagClasses.add(plan.key);
      this.ensurePropertyBag(info);
      // JS classes, TS classes with a fresh `declare` field (a property that exists only once assigned), and classes with a
      // field untyped code may delete (`delete o.n`: then no longer an own property; Lowerer.mayBeDeletedProperty):
      // presence is tracked, not layout. A family all of TypeScript has its declared fields from construction
      // (presentFromConstruction).
      const freshDeclare = (at: ClassInfo): boolean => [...at.fields.keys()].some((name) => freshDeclareField(lowerer, at.def.name, name)) ||
        at.subclasses.some(freshDeclare);
      let root = info;
      while (root.base && !root.base.def.runtime) root = root.base;
      const deleted = (at: ClassInfo): boolean => [...at.fields.keys()].some((name) => isClassOwnEnumerableFieldName(name) && lowerer.mayBeDeletedProperty(name)) ||
        at.subclasses.some(deleted);
      if (info.decl && (isJsSourceFile(info.decl.getSourceFile()) || freshDeclare(info) || nativeDyn() && deleted(root))) {
        const track = (current: ClassInfo): void => {
          current.def.tracksOwnFields = true;
          current.subclasses.forEach(track);
        };
        const typescript = (current: ClassInfo): boolean => !!current.decl && !isJsSourceFile(current.decl.getSourceFile()) && current.subclasses.every(typescript);
        // Runtime-owned roots keep their dedicated property contracts.
        if (!root.base?.def.runtime) {
          track(root);
          if (typescript(root)) {
            const set = presentFromConstruction.get(lowerer) ?? new Set<string>();
            presentFromConstruction.set(lowerer, set);
            const add = (current: ClassInfo): void => {
              set.add(current.def.name);
              current.def.fieldsFromConstruction = true;
              current.subclasses.forEach(add);
            };
            add(root);
          }
        }
      }
      const loc = this.propertyBag.loc;
      const { receiver, condition } = this.propertyReceiver(plan, loc);
      const bag: IrExpr = { kind: "fieldGet", obj: receiver, className, field: PROPERTY_BAG, type: DYN, loc };
      const prototype = needsPrototype(info) ? prototypeFor(info, receiver, loc) : null;
      const initialize: Extract<IrStmt, { kind: "fieldSet" }> = {
        kind: "fieldSet", obj: receiver, className, field: PROPERTY_BAG, value: prototype
          ? { kind: "libCall", fn: "dyn.objCreate", args: [prototype], type: DYN, loc }
          : { kind: "dynObjLit", fields: [], type: DYN, loc }, loc,
      };
      const initializers = this.bagInitializers.get(className) ?? [];
      initializers.push(initialize);
      this.bagInitializers.set(className, initializers);
      // Each class's bag read is a helper of its own over the dispatcher's value, and its arm a class arm: a backend
      // dispatches the run through a table indexed by the receiver's class instead of testing every class in turn
      // (a program with hundreds of classes made every untyped member read walk them all).
      const helperName = `%dyn.class.properties:${plan.key}`;
      lowerer.shareHelper(helperName);
      lowerer.liftedFns.push({
        name: helperName, params: [{ localId: "p.0", name: "value", type: DYN }], returnType: DYN,
        locals: [{ id: "p.0", name: "value", type: DYN, mutable: false }],
        body: [
          { kind: "if", cond: { kind: "dynTest", test: "undefined", value: bag, type: BOOL, loc }, then: [
            initialize,
          ], else_: null, loc },
          { kind: "return", value: bag, loc },
        ], loc,
      });
      this.propertyBag.body.splice(firstArmIndex(this.propertyBag.body), 0, {
        kind: "if", cond: condition,
        then: [{ kind: "return", value: { kind: "call", callee: helperName, args: [varRef("p.0", DYN, loc)], type: DYN, loc }, loc }],
        else_: null, loc, classArm: { className, value: "p.0" },
      });
      changed = true;
    }
    refreshDescriptorGuards(lowerer);
    const byMethod = new Map<string, ClassInfo[]>();
    const candidates = (method: string): ClassInfo[] => {
      const found = byMethod.get(method);
      if (found) return found;
      const matching = this.propertyReceivers(lowerer, true).flatMap(({ info }) => {
        if (!info || info.fields.has(method) || info.builtinError) return [];
        if (emitterRooted(lowerer, info) && EMITTER_METHODS.has(method)) return [info];
        if (info.builtinStream) return STREAM_METHODS.has(method) ? [info] : [];
        return findMethodOn(lowerer, info, method) || findGenericMethodOn(lowerer, info, method) ? [info] : [];
      });
      byMethod.set(method, matching);
      return matching;
    };
    // Classes holding a FIELD of that name (`readonly send: (msg) => void`, assigned in the constructor; a JS class's
    // `this.setSize = function () {...}`, a dyn field): a call by name reads the field and calls it with the instance as
    // `this`, as JS does. Under native dyn every field takes part: one holding no function is JS's "is not a function".
    const byField = new Map<string, PropertyReceiver[]>();
    const fieldCandidates = (method: string): PropertyReceiver[] => {
      const found = byField.get(method);
      if (found) return found;
      const callable = (t: IrType | undefined): boolean => !!t && (t.kind === "func" || nativeDyn() && lowerer.dynConvertible(t) ||
        t.kind === "union" && (lowerer.unions.get(t.unionId)?.arms.some(callable) ?? false));
      const matching = this.propertyReceivers(lowerer, true).filter(({ info }) => !!info && callable(info.fields.get(method)));
      byField.set(method, matching);
      return matching;
    };
    // Classes whose getter answers the function (`get event() { return this._event ??= ...; }`, called `emitter.event(listener)`):
    // the member is read as any other read of it, then called with the instance as `this`.
    const byGetter = new Map<string, PropertyReceiver[]>();
    const getterCandidates = (method: string): PropertyReceiver[] => {
      const found = byGetter.get(method);
      if (found) return found;
      const matching = this.propertyReceivers(lowerer, true).filter(({ info }) => !!info && !info.builtinError && !info.builtinStream &&
        !info.fields.has(method) && !findMethodOn(lowerer, info, method) && !findGenericMethodOn(lowerer, info, method) && !!findMethodOn(lowerer, info, `get:${method}`));
      byGetter.set(method, matching);
      return matching;
    };
    for (const fn of functions) {
      // Discovery already visits every expression. Preserve bodies without
      // dispatch sites instead of rebuilding their entire typed IR tree on
      // every reachability pass. Recompute this set as new bodies appear.
      if (this.generated.has(fn) || !rewrite.has(fn)) continue;
      const keyInitializers = new Map<string, IrExpr>();
      const written = new Set<string>();
      everyStmtList(fn.body, { expr: (expression) => {
        if (expression.kind === "incDec" || expression.kind === "assignExpr") written.add(expression.localId);
        return true;
      }, stmt: (statement) => {
        if (statement.kind === "varDecl" && statement.init) keyInitializers.set(statement.localId, statement.init);
        if (statement.kind === "assign") written.add(statement.localId);
        return true;
      } });
      const keyValue = (value: IrExpr): IrExpr => {
        const visited = new Set<string>();
        while (true) {
          if (value.kind === "dynFrom") { value = value.value; continue; }
          if (value.kind === "libCall" && value.fn === "dyn.propertyKey") { value = value.args[0]!; continue; }
          if (value.kind === "varRef" && !written.has(value.localId) && !visited.has(value.localId) && keyInitializers.has(value.localId)) {
            visited.add(value.localId); value = keyInitializers.get(value.localId)!; continue;
          }
          return value;
        }
      };
      fn.body = transformStmtList(fn.body, {
        stmt: (stmt) => stmt,
        expr: (expr) => {
          if (expr.kind === "dynCheck" && isDynTypedRefType(expr.type)) {
            const type = expr.type;
            let cast = this.checkedCasts.get(type.className);
            if (!cast) {
              const loc = expr.loc;
              const check: IrExpr = { ...expr, value: varRef("value", DYN, loc) };
              // Native dyn: an instance of the class itself or of a subclass passes the check as it stands (the
              // arms below, one per ancestor it may be boxed under, answer the same value), so it is tested first.
              const fast: IrStmt[] = nativeDyn() ? [{ kind: "if", cond: { kind: "libCall", fn: "dyn.classInstanceOf", args: [varRef("value", DYN, loc),
                { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc }, then: [{ kind: "return", value: check, loc }], else_: null, loc }] : [];
              const fn: IrFunction = { name: `%dyn.class.cast:${type.className}`,
                params: [{ localId: "value", name: "value", type: DYN }],
                locals: [{ id: "value", name: "value", type: DYN, mutable: false }], returnType: type,
                body: [...fast, { kind: "return", value: check, loc }], loc };
              cast = { fn, classes: new Set() };
              this.checkedCasts.set(type.className, cast);
              this.generated.add(fn);
              lowerer.liftedFns.push(fn);
              changed = true;
            }
            return { kind: "call", callee: cast.fn.name, args: [expr.value], type, loc: expr.loc };
          }
          if (expr.kind === "libCall" && (expr.fn === "dyn.getPrototype" || expr.fn === "dyn.classTestPrototype") && expr.args[0]?.kind !== "dynObjLit") {
            if (expr.prototypeIdentityOnly || expr.fn === "dyn.classTestPrototype") {
              const name = expr.fn === "dyn.getPrototype" ? "%dyn.class.prototypeIdentity" : "%dyn.class.testPrototype";
              changed = this.prototypeIdentityHelper(lowerer, name, expr) || changed;
              return { kind: "call", callee: name, args: expr.args, type: DYN, loc: expr.loc };
            }
            if (!this.prototypeHelper) {
              const loc = expr.loc;
              this.prototypeHelper = { name: "%dyn.class.getPrototype", params: [{ localId: "value", name: "value", type: DYN }],
                locals: [{ id: "value", name: "value", type: DYN, mutable: false }], returnType: DYN, loc,
                body: [{ kind: "return", value: { ...expr, args: [varRef("value", DYN, loc)] }, loc }] };
              lowerer.liftedFns.push(this.prototypeHelper);
              this.generated.add(this.prototypeHelper);
              changed = true;
            }
            return { kind: "call", callee: this.prototypeHelper.name, args: expr.args, type: DYN, loc: expr.loc };
          }
          // A class value's own `prototype` property, read as a descriptor (Object.getOwnPropertyDescriptor or
          // Reflect.getOwnPropertyDescriptor, or Object.getOwnPropertyDescriptors): its value is the class's prototype, the
          // object `C.prototype` reads, not the page function's. A write through it then reaches the prototype the program
          // runs, where before it went to a page object nothing compiled reads.
          if (expr.kind === "libCall" && (expr.fn === "dyn.getOwnPropertyDescriptor" || expr.fn === "dyn.getOwnPropertyDescriptors") && nativeDyn() &&
              expr.args[0]?.kind !== "dynObjLit" && mayBeClassValue(expr.args[0])) {
            const name = expr.fn === "dyn.getOwnPropertyDescriptor" ? "%dyn.class.ownDescriptorOf" : "%dyn.class.ownDescriptorsOf";
            if (!this.descriptorHelpers.has(name)) {
              const loc = expr.loc, value = varRef("value", DYN, loc), key = varRef("key", DYN, loc);
              const prototypeRead = this.memberRead(lowerer, "prototype", loc);
              const descriptor: IrExpr = { kind: "dynObjLit", fields: [
                { key: { kind: "strLit", value: "value", type: STRING, loc }, value: { kind: "call", callee: prototypeRead, args: [value], type: DYN, loc } },
                ...["writable", "enumerable", "configurable"].map((attr) => ({ key: { kind: "strLit" as const, value: attr, type: STRING, loc },
                  value: lowerer.coerceToExpected({ kind: "boolLit", value: false, type: BOOL, loc }, DYN) })),
              ], type: DYN, loc };
              const isClass: IrExpr = { kind: "libCall", fn: "dyn.isClassValue", args: [value], type: BOOL, loc };
              const fn: IrFunction = name === "%dyn.class.ownDescriptorOf"
                ? { name, params: [{ localId: "value", name: "value", type: DYN }, { localId: "key", name: "key", type: DYN }], returnType: DYN, loc,
                    locals: [{ id: "value", name: "value", type: DYN, mutable: false }, { id: "key", name: "key", type: DYN, mutable: false }],
                    body: [
                      { kind: "if", cond: { kind: "logical", op: "&&", left: isClass,
                        right: { kind: "dynScalarEq", left: key, right: { kind: "strLit", value: "prototype", type: STRING, loc }, type: BOOL, loc }, type: BOOL, loc },
                        then: [{ kind: "return", value: descriptor, loc }], else_: null, loc },
                      { kind: "return", value: { ...expr, args: [value, key] } as IrExpr, loc },
                    ] as IrStmt[] }
                : { name, params: [{ localId: "value", name: "value", type: DYN }], returnType: DYN, loc,
                    locals: [{ id: "value", name: "value", type: DYN, mutable: false }, { id: "all", name: "all", type: DYN, mutable: false }],
                    body: [
                      { kind: "varDecl", localId: "all", init: { ...expr, args: [value] } as IrExpr, loc },
                      { kind: "if", cond: isClass, then: [{ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.keySet",
                        args: [varRef("all", DYN, loc), { kind: "strLit", value: "prototype", type: STRING, loc }, descriptor], type: VOID, loc }, loc }], else_: null, loc },
                      { kind: "return", value: varRef("all", DYN, loc), loc },
                    ] as IrStmt[] };
              this.descriptorHelpers.set(name, fn);
              this.generated.add(fn);
              lowerer.liftedFns.push(fn);
              changed = true;
            }
            return { kind: "call", callee: name, args: expr.args, type: DYN, loc: expr.loc };
          }
          if (expr.kind === "libCall" && (expr.fn === "dyn.toString" || expr.fn === "dyn.stringConstructor") && lowerer.classes.has("%Error")) {
            const key = JSON.stringify([expr.fn, ...expr.args.map((arg) => typeKey(arg.type))]);
            let errorString = this.errorStrings.get(key);
            if (!errorString) {
              const loc = expr.loc;
              const params = expr.args.map((arg, i) => ({ localId: `p.${i}`, name: `p${i}`, type: arg.type }));
              const value = varRef("p.0", DYN, loc);
              errorString = { name: keyedHelperName(lowerer, `%dyn.error.${expr.fn.slice(4)}`, key), params, returnType: STRING,
                locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), loc,
                body: [
                  { kind: "if", cond: { kind: "dynTest", test: "error", value, type: BOOL, loc }, then: [
                    { kind: "return", value: { kind: "dynCheck", type: STRING, loc, value: {
                      kind: "dynCall", callee: errorToStringMethod(lowerer, { kind: "dynCheck", value, type: { kind: "object", className: "%Error" }, loc }),
                      receiver: value, calleeName: "value.toString", args: params.slice(1).map((p) => lowerer.coerceToExpected(varRef(p.localId, p.type, loc), DYN)), type: DYN, loc,
                    } }, loc },
                  ], else_: null, loc },
                  { kind: "return", value: { ...expr, args: params.map((p) => varRef(p.localId, p.type, loc)) }, loc },
                ] };
              this.errorStrings.set(key, errorString);
              this.generated.add(errorString);
              lowerer.liftedFns.push(errorString);
              changed = true;
            }
            return { kind: "call", callee: errorString.name, args: expr.args, type: STRING, loc: expr.loc };
          }
          if (expr.kind === "call" && expr.callee === this.propertyBag!.name) {
            const boxed = expr.args[0];
            if (boxed?.kind === "dynFrom" && isDynTypedRefType(boxed.value.type)) {
              const helper = this.typedPropertyBag(lowerer, boxed.value.type, expr.loc);
              if (helper) {
                changed = true;
                return { ...expr, callee: helper.name, args: [boxed.value] };
              }
            }
          }
          if (expr.kind === "libCall" && expr.fn === "bytes.construct") {
            if (!this.constructDispatch) {
              const loc = expr.loc;
              const params = [DYN, DYN, STRING].map((type, i) => ({localId: `p.${i}`, name: `p${i}`, type}));
              this.constructDispatch = { name: "%dyn.class.construct", params, returnType: DYN,
                locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
                body: [{ kind: "return", value: { ...expr, args: params.map((p) => varRef(p.localId, p.type, loc)) }, loc }], loc };
              this.generated.add(this.constructDispatch);
              lowerer.liftedFns.push(this.constructDispatch);
              changed = true;
            }
            return { kind: "call", callee: this.constructDispatch.name, args: expr.args, type: DYN, loc: expr.loc };
          }
          if (expr.kind === "libCall" && expr.fn === "dyn.forInKeys") {
            if (!this.enumeration) {
              const loc = expr.loc;
              const value = varRef("p.0", DYN, loc);
              this.enumeration = { name: "%dyn.class.forInKeys", params: [{ localId: "p.0", name: "value", type: DYN }], returnType: DYN,
                locals: [{ id: "p.0", name: "value", type: DYN, mutable: false }],
                body: [{ kind: "return", value: { ...expr, args: [value] }, loc }], loc };
              this.generated.add(this.enumeration);
              lowerer.liftedFns.push(this.enumeration);
              changed = true;
            }
            return { kind: "call", callee: this.enumeration.name, args: expr.args, type: DYN, loc: expr.loc };
          }
          if (expr.kind === "libCall" && expr.fn === "dyn.defineProperty") {
            const loc = expr.loc;
            if (!this.descriptorHelper) {
              const params = ["target", "key", "descriptor"].map((name) => ({ localId: name, name, type: DYN }));
              const target = varRef("target", DYN, loc);
              const key = varRef("key", DYN, loc);
              const descriptor = varRef("descriptor", DYN, loc);
              this.descriptorHelper = {
                name: "%dyn.class.defineProperty", params, returnType: DYN,
                locals: params.map((param) => ({ id: param.localId, name: param.name, type: DYN, mutable: false })),
                body: [
                  { kind: "if", cond: { kind: "dynTest", test: "symbol", value: key, type: BOOL, loc }, then: [
                    { kind: "exprStmt", expr: { ...expr, args: [{ kind: "call", callee: this.propertyBag!.name, args: [target], type: DYN, loc }, key, descriptor] }, loc },
                    { kind: "return", value: target, loc },
                  ], else_: null, loc },
                  { kind: "return", value: { ...expr, args: [target, key, descriptor] }, loc },
                ], loc,
              };
              this.generated.add(this.descriptorHelper);
              lowerer.liftedFns.push(this.descriptorHelper);
              changed = true;
            }
            return { kind: "call", callee: this.descriptorHelper.name, args: expr.args, type: DYN, loc };
          }
          if (expr.kind === "dynKeyGet" && expr.value.kind === "dynObjLit") return expr;
          // `"k" in value` with a literal key: the computed probe's dispatch, so a class instance answers by its
          // declared members (the runtime has no field view of one to ask).
          if (expr.kind === "dynHasKey" && this.boxed.size > 0 && expr.value.kind !== "dynObjLit") {
            const loc = expr.loc;
            const probe: IrExpr = { kind: "libCall", fn: "dyn.hasKeyComputed", args: [expr.value,
              { kind: "dynFrom", value: { kind: "strLit", value: expr.key, type: STRING, loc }, type: DYN, loc }], type: BOOL, loc };
            const computed = this.computedDispatch(lowerer, { read: null, write: null, probe, reflect: false, numericKey: false, loc });
            changed = computed.created || changed;
            const answer: IrExpr = { kind: "call", callee: computed.dispatch.fn.name, args: probe.args, type: BOOL, loc };
            return expr.negated ? { kind: "unary", op: "!", operand: answer, type: BOOL, loc } : answer;
          }
          const reflectRead = expr.kind === "libCall" && expr.fn === "dyn.reflectGet" ? expr : null;
          const reflectWrite = expr.kind === "libCall" && expr.fn === "dyn.reflectSet" ? expr : null;
          const reflect = !!reflectRead || !!reflectWrite;
          const computedRead = reflectRead ? { kind: "dynKeyGet" as const, value: reflectRead.args[0]!, key: reflectRead.args[1]!, type: DYN, loc: expr.loc }
            : expr.kind === "dynKeyGet" && expr.key.kind !== "strLit" ? expr : null;
          const computedWrite = reflectWrite ? { ...reflectWrite, fn: "dyn.keySetComputed" as const, args: reflectWrite.args.slice(0, 3), type: VOID }
            : expr.kind === "libCall" && (expr.fn === "dyn.keySetComputed" || expr.fn === "dyn.keySet" && expr.args[1]?.kind !== "strLit") ? expr : null;
          const computedProbe = expr.kind === "libCall" && ["dyn.hasKeyComputed", "dyn.hasOwnComputed", "dyn.propertyIsEnumerableComputed"].includes(expr.fn) ? expr : null;
          // Only a dyn receiver can be a class instance; a static array/record keeps its own access.
          const computedTarget = computedRead?.value ?? (computedWrite ?? computedProbe)?.args[0];
          if ((computedRead || computedWrite || computedProbe) && computedTarget?.type.kind === "dyn") {
            // Native dyn: a number key (`$[0]`, `items[i]`) skips ToString on
            // the compiled-array path; every other receiver gets its string.
            const index = nativeDyn() && !reflect && !computedProbe ? numberKey(computedRead?.key ?? computedWrite!.args[1]!) : null;
            if (index) {
              const indexed = this.indexDispatch(lowerer, !!computedWrite, computedRead?.optional ?? false, expr.loc);
              changed = indexed.created || changed;
              return { kind: "call", callee: indexed.fn.name, args: computedRead ? [computedRead.value, index] : [computedWrite!.args[0]!, index, computedWrite!.args[2]!],
                type: indexed.fn.returnType, loc: expr.loc };
            }
            const sourceKey = keyValue(computedRead?.key ?? (computedWrite ?? computedProbe)!.args[1]!);
            const numericKey = sourceKey.type.kind === "f64" ||
              sourceKey.kind === "dynFrom" && sourceKey.value.type.kind === "f64" ||
              sourceKey.kind === "toString" && sourceKey.operand.type.kind === "f64";
            const computed = this.computedDispatch(lowerer, { read: computedRead, write: computedWrite, probe: computedProbe, reflect, numericKey, loc: expr.loc });
            changed = computed.created || changed;
            return { kind: "call", callee: computed.dispatch.fn.name, args: reflect ? (reflectRead ?? reflectWrite)!.args : computedRead ? [computedRead.value, computedRead.key] : (computedWrite ?? computedProbe)!.args, type: computed.dispatch.fn.returnType, loc: expr.loc };
          }
          const read = expr.kind === "dynKeyGet" && expr.key.kind === "strLit" ? expr : null;
          const write = expr.kind === "libCall" && expr.fn === "dyn.keySet" && expr.args[1]?.kind === "strLit" ? expr : null;
          const name = read?.key.kind === "strLit" ? read.key.value : write?.args[1]?.kind === "strLit" ? write.args[1].value : null;
          if (name !== null) {
            const key = JSON.stringify([name, !!write, read?.optional ?? false]);
            let dispatch = this.properties.get(key);
            if (!dispatch) {
              const loc = expr.loc;
              const params = (write ? [0, 1] : [0]).map((i) => ({ localId: `p.${i}`, name: `p${i}`, type: DYN }));
              const instanceBag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [varRef("p.0", DYN, loc)], type: DYN, loc };
              const bag: IrExpr = read && !["name", "length", "apply", "__proto__"].includes(name)
                ? { kind: "call", callee: this.constructorPropertyBag(lowerer, loc).name, args: [instanceBag], type: DYN, loc }
                : instanceBag;
              // The normalized bag's read: the shared outlined constant-key read (`$dyn.bagGet.<key>`), which for a bag
              // that is the receiver itself is the receiver's own read.
              const normalized: IrExpr | null = read
                ? { kind: "libCall", fn: "dyn.bagGet", args: [bag, read.key, varRef("p.0", DYN, loc)], type: DYN, loc }
                : null;
              // Both bag normalizers return a receiver that is neither a class instance nor a class value as it is, so
              // such a receiver (a plain object: `node._localMatrixLocked`) is read directly, with the site's own inline
              // cache, without computing its bag through the two helpers.
              const isClass = (fn: "dyn.isClassInstance" | "dyn.isClassValue"): IrExpr => ({ kind: "libCall", fn, args: [varRef("p.0", DYN, loc)], type: BOOL, loc });
              const plainReceiver: IrExpr = { kind: "unary", op: "!", type: BOOL, loc, operand: bag === instanceBag ? isClass("dyn.isClassInstance")
                : { kind: "logical", op: "||", left: isClass("dyn.isClassInstance"), right: isClass("dyn.isClassValue"), type: BOOL, loc } };
              // The shared function takes the name as a value, so it can't answer the members only a constant key reads: a
              // prototype's methods on an object, an array, or (primitiveMethodRead) a string or number.
              const shared = nativeDyn() && llvmLaneTarget() && !INHERITED_MEMBER_NAMES.has(name) && !ARRAY_PROTOTYPE_MEMBER_NAMES.has(name) && !primitiveMethodRead(name) &&
                !(write && name === "__proto__")
                ? this.namedAccess(lowerer, bag, read ? { ...read, value: varRef("p.0", DYN, loc) } : write!, read ? plainReceiver : null, loc) : null;
              const fallback: IrExpr = shared
                ? read ? { kind: "ternary", cond: { kind: "dynTest", test: "plainObject", value: varRef("p.0", DYN, loc), type: BOOL, loc }, then: { ...read, value: varRef("p.0", DYN, loc) }, else_: shared, type: DYN, loc } : shared
                : read
                ? { kind: "ternary", cond: plainReceiver, then: { ...read, value: varRef("p.0", DYN, loc) }, else_: normalized!, type: DYN, loc }
                : { ...write!, args: [bag, write!.args[1]!, varRef("p.1", DYN, loc)] };
              const helper: IrFunction = {
                name: keyedHelperName(lowerer, "%dyn.class.property", key), params, returnType: write ? VOID : DYN,
                locals: params.map((p) => ({ id: p.localId, name: p.name, type: DYN, mutable: false })),
                body: write
                  ? [{ kind: "exprStmt", expr: fallback, loc }, { kind: "return", value: null, loc }]
                  : [{ kind: "return", value: fallback, loc }], loc,
              };
              // The LLVM lane's own helper for a name the shared one does not take (`values`, `map`, `constructor`): an inherited
              // setter runs with the instance as `this` there too (instanceBagBranch). `__proto__` keeps the bag's own write.
              if (write && !shared && nativeDyn() && llvmLaneTarget() && name !== "__proto__") {
                helper.body.unshift(this.instanceBagBranch(helper, (instanceBag) => [
                  { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.bagSet", args: [instanceBag, write.args[1]!, varRef("p.1", DYN, loc), varRef("p.0", DYN, loc)], type: VOID, loc }, loc },
                  { kind: "return", value: null, loc },
                ], loc));
              }
              if (!write && name === "toString" && lowerer.classes.has("%Error")) {
                const value = varRef("p.0", DYN, loc);
                // Last before the fallback (class arms, added later, go in front): the Error family is a rarely-true chain of exact tests.
                helper.body.splice(helper.body.length - 1, 0, { kind: "if", cond: { kind: "dynTest", test: "error", value, type: BOOL, loc }, then: [
                  { kind: "return", value: errorToStringMethod(lowerer, { kind: "dynCheck", value, type: { kind: "object", className: "%Error" }, loc }), loc },
                ], else_: null, loc });
              }
              dispatch = { name, write: !!write, fn: helper, classes: new Set(),
                recordAccess: read ? { ...read, value: varRef("p.0", DYN, loc) } : { ...write!, args: [varRef("p.0", DYN, loc), write!.args[1]!, varRef("p.1", DYN, loc)] },
                ...(read ? { tails: { fallback, direct: { ...read, value: varRef("p.0", DYN, loc) } } } : {}) };
              this.properties.set(key, dispatch);
              this.generated.add(helper);
              lowerer.liftedFns.push(helper);
              changed = true;
            }
            return { kind: "call", callee: dispatch.fn.name, args: read ? [read.value] : [write!.args[0]!, write!.args[2]!], type: dispatch.fn.returnType, loc: expr.loc };
          }
          // `x.isPrototypeOf(y)` (`C.prototype.isPrototypeOf(instance)` too), unless a class of the program declares a
          // member of that name: Object.prototype.isPrototypeOf over the compiled prototype chain, where a compiled
          // class instance's prototype is its class's prototype data (which the page's walk never meets).
          if (expr.kind === "dynInvoke" && expr.method === "isPrototypeOf" && expr.args.length === 1 && candidates("isPrototypeOf").length === 0 &&
              fieldCandidates("isPrototypeOf").length === 0 && getterCandidates("isPrototypeOf").length === 0) {
            changed = this.isPrototypeOfHelper(lowerer, expr.loc) || changed;
            return { kind: "call", callee: IS_PROTOTYPE_OF, args: [expr.recv, expr.args[0]!,
              expr.calleeNameValue ?? { kind: "strLit", value: expr.calleeName, type: STRING, loc: expr.loc }], type: DYN, loc: expr.loc };
          }
          const iterator = expr.kind === "libCall" && (expr.fn === "dyn.iterator" || expr.fn === "dyn.arrayFromIterator") ? expr : null;
          const invoke: Invoke | null = iterator
            ? { kind: "dynInvoke", recv: iterator.args[0]!, method: "sym:iterator", calleeName: "value[Symbol.iterator]", args: [], type: DYN, loc: iterator.loc }
            : expr.kind === "dynInvoke" ? expr : null;
          const staticCandidates = invoke && [...this.boxedConstructors].some((name) => {
            const info = lowerer.classes.get(name);
            return info && declaresStaticCallable(lowerer, info, invoke.method);
          });
          if (!invoke || candidates(invoke.method).length === 0 && fieldCandidates(invoke.method).length === 0 && getterCandidates(invoke.method).length === 0 && !staticCandidates &&
              !(invoke.method === "toString" && lowerer.classes.has("%Error"))) {
            // A method no class declares can still be a function assigned to a class prototype (`C.prototype.m = function`):
            // on a class instance, read it as a property (its bag inherits the prototype data) and call it with the instance.
            const proto = invoke && !iterator ? this.prototypeMethodCall(lowerer, invoke) : null;
            if (!proto) return expr;
            changed = proto.created || changed;
            return { kind: "call", callee: proto.fn.name, args: [invoke!.recv, ...invoke!.args,
              invoke!.calleeNameValue ?? { kind: "strLit", value: invoke!.calleeName, type: STRING, loc: expr.loc }], type: DYN, loc: expr.loc };
          }
          const { dispatch, created } = this.invokeDispatch(lowerer, invoke, iterator, expr.loc);
          changed = created || changed;
          // Resolve an own callback before argument effects can replace it.
          const local = { id: `%dispatch.receiver.${fn.locals.length}`, name: "receiver", type: DYN, mutable: false };
          fn.locals.push(local);
          const receiver = varRef(local.id, DYN, expr.loc);
          return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: invoke.recv, loc: expr.loc }], result: {
            kind: "call", callee: dispatch.fn.name, args: [receiver,
              { kind: "call", callee: dispatch.callback.name, args: [receiver], type: DYN, loc: expr.loc }, ...invoke.args, ...(iterator?.args.slice(1) ?? []), invoke.calleeNameValue ?? { kind: "strLit", value: invoke.calleeName, type: STRING, loc: expr.loc }], type: DYN, loc: expr.loc,
          }, type: DYN, loc: expr.loc };
        },
      });
    }
    changed = this.upgradePrototypeCalls(lowerer, (method) => candidates(method).length > 0 || fieldCandidates(method).length > 0 || getterCandidates(method).length > 0) || changed;
    for (const [target, cast] of this.checkedCasts) {
      for (const source of this.boxed) {
        if (source === target || !lowerer.isSubclassOf(target, source) || cast.classes.has(source) || boxedAsItsClass(lowerer.classes.get(source)!)) continue;
        cast.classes.add(source);
        const loc = cast.fn.loc;
        const value = varRef("value", DYN, loc);
        const sourceType: IrType = { kind: "object", className: source };
        const object: IrExpr = { kind: "dynCheck", value, type: sourceType, loc };
        // After the fast path (native dyn), before the final check.
        cast.fn.body.splice(nativeDyn() ? 1 : 0, 0, { kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs", args: [value,
          { kind: "strLit", value: typeKey(sourceType), type: STRING, loc }], type: BOOL, loc }, then: [
          { kind: "if", cond: { kind: "instanceOf", value: object, className: target, type: BOOL, loc }, then: [
            { kind: "return", value: { kind: "downcast", value: object, type: cast.fn.returnType, loc }, loc },
          ], else_: null, loc },
        ], else_: null, loc });
        changed = true;
      }
    }
    const prototypeData = nativeDyn() && this.propertyBag !== null && [...this.boxed].some((name) => { const info = lowerer.classes.get(name); return !!info && hasClassPrototypeData(info); });
    for (const dispatch of this.dispatches.values()) {
      if (prototypeData && !dispatch.classes.has("prototype data")) {
        dispatch.classes.add("prototype data");
        changed = this.prototypeTail(lowerer, dispatch) || changed;
      }
      for (const name of this.boxedConstructors) {
        const info = lowerer.classes.get(name);
        const found = info && findStaticOn(lowerer, info, dispatch.source.method);
        const key = `constructor:${name}`;
        if (!info || dispatch.classes.has(key)) continue;
        const method = found?.method && reflectedClassStaticMethodValue(lowerer, found.declarer, dispatch.source.method) ||
          untypedStaticValue(lowerer, info, dispatch.source.method, dispatch.source.loc);
        if (!method) continue;
        dispatch.classes.add(key);
        const loc = dispatch.source.loc;
        const receiver = varRef("p.0", DYN, loc);
        const condition: IrExpr = { kind: "libCall", fn: "dyn.classIs", args: [receiver,
          { kind: "strLit", value: typeKey({ kind: "classval", className: name }), type: STRING, loc }], type: BOOL, loc };
        dispatch.callback.body.unshift({ kind: "if", cond: condition, then: [{ kind: "return", value: {
          kind: "dynObjLit", fields: [{ key: { kind: "strLit", value: "value", type: STRING, loc }, value: lowerer.coerceToExpected(method, DYN) }], type: DYN, loc,
        }, loc }], else_: null, loc });
        dispatch.fn.body.unshift({ kind: "if", cond: condition, then: [{ kind: "return", value: {
          kind: "dynCall", callee: { kind: "dynKeyGet", value: varRef("p.callback", DYN, loc), key: { kind: "strLit", value: "value", type: STRING, loc }, type: DYN, loc },
          receiver, calleeName: dispatch.source.calleeName, calleeNameValue: varRef("p.calleeName", STRING, loc), args: dispatch.source.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)), type: DYN, loc,
        }, loc }], else_: null, loc });
        changed = true;
      }
      for (const plan of fieldCandidates(dispatch.source.method)) {
        const key = `field:${plan.key}`;
        if (dispatch.classes.has(key)) continue;
        dispatch.classes.add(key);
        const loc = dispatch.source.loc;
        const { receiver, condition } = this.propertyReceiver(plan, loc);
        const fieldType = plan.info.fields.get(dispatch.source.method)!;
        const callee = lowerer.coerceToExpected({ kind: "fieldGet", obj: receiver, className: plan.info.def.name, field: dispatch.source.method, type: fieldType, loc }, DYN);
        dispatch.fn.body.unshift({ kind: "if", cond: condition, then: [{ kind: "return", value: {
          kind: "dynCall", callee, receiver: varRef("p.0", DYN, loc), calleeName: dispatch.source.calleeName, calleeNameValue: varRef("p.calleeName", STRING, loc),
          args: dispatch.source.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)), type: DYN, loc,
        }, loc }], else_: null, loc });
        changed = true;
      }
      for (const plan of getterCandidates(dispatch.source.method)) {
        const key = `getter:${plan.key}`;
        if (dispatch.classes.has(key)) continue;
        dispatch.classes.add(key);
        const { method, loc } = dispatch.source;
        const { condition } = this.propertyReceiver(plan, loc);
        dispatch.fn.body.unshift({ kind: "if", cond: condition, then: [{ kind: "return", value: {
          kind: "dynCall", callee: { kind: "call", callee: this.memberRead(lowerer, method, loc), args: [varRef("p.0", DYN, loc)], type: DYN, loc },
          receiver: varRef("p.0", DYN, loc), calleeName: dispatch.source.calleeName, calleeNameValue: varRef("p.calleeName", STRING, loc),
          args: dispatch.source.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)), type: DYN, loc,
        }, loc }], else_: null, loc });
        changed = true;
      }
      for (const plan of this.propertyReceivers(lowerer, true)) {
        const { info } = plan;
        if (!candidates(dispatch.source.method).includes(info) || dispatch.classes.has(plan.key)) continue;
        dispatch.classes.add(plan.key);
        const loc = dispatch.source.loc;
        const value = varRef("p.0", DYN, loc);
        const { receiver, condition } = this.propertyReceiver(plan, loc);
        if (isClassCallback(lowerer, info, dispatch.source.method)) {
          const prototypeMethod = lowerer.prototypeMethodAccesses.has(dispatch.source.method);
          if (prototypeMethod) classPrototypeData(lowerer, info, loc);
          const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [value], type: DYN, loc };
          dispatch.callback.body.unshift({ kind: "if", cond: condition, then: [{ kind: "return", value: { kind: "ternary", cond: prototypeMethod ? { kind: "boolLit", value: true, type: BOOL, loc } : { kind: "libCall", fn: "dyn.hasOwn", args: [bag,
            { kind: "strLit", value: dispatch.source.method, type: STRING, loc }], type: BOOL, loc }, then: { kind: "dynObjLit", fields: [
              { key: { kind: "strLit", value: "value", type: STRING, loc }, value: { kind: "dynKeyGet", value: bag, key: { kind: "strLit", value: dispatch.source.method, type: STRING, loc }, type: DYN, loc } },
            ], type: DYN, loc }, else_: dynUndefinedExpr(loc), type: DYN, loc }, loc }], else_: null, loc });
        }
        const before = lowerer.diags.length;
        let branch: IrStmt[];
        try {
          branch = this.methodBody(lowerer, dispatch, info, receiver);
        } catch (error) {
          if (!(error instanceof PoisonError) || !info.decl) throw error;
          const fence = lowerer.deferToRuntimeFence(before, info.decl, { kind: "statement" });
          if (!fence) throw error;
          branch = [fence];
        }
        // Native dyn: as for member reads, a class's call arm that always answers is a helper over the dispatcher's
        // arguments and a class arm, dispatched by the receiver's class.
        if (nativeDyn() && alwaysReturns(branch, { get: (id: string) => lowerer.unions.get(id) } as unknown as ReadonlyMap<string, IrUnionDef>)) {
          dispatch.fn.body.unshift(this.classArm(lowerer, dispatch, "%dyn.class.method", info, condition, branch, false, loc));
          changed = true;
          continue;
        }
        dispatch.fn.body.unshift({
          kind: "if", cond: condition, then: branch, else_: null, loc,
        });
        changed = true;
      }
    }
    for (const dispatch of this.properties.values()) {
      if (!dispatch.write) for (const name of this.boxedConstructors) {
        const info = lowerer.classes.get(name);
        const found = info && findStaticOn(lowerer, info, dispatch.name);
        const field = found?.field;
        const key = `constructor:${name}`;
        if (!info || dispatch.name.startsWith("#") || dispatch.classes.has(key)) continue;
        const method = found?.method && reflectedClassStaticMethodValue(lowerer, found.declarer, dispatch.name) ||
          untypedStaticValue(lowerer, info, dispatch.name, dispatch.fn.loc);
        if (!found && !method && dispatch.name !== "prototype") continue;
        if (found && !field && !method || findGenericStaticOn(lowerer, info, dispatch.name) && !method) continue;
        const loc = dispatch.fn.loc;
        const result = field ? varRef(field.globalId, field.type, loc) : method ??
          (dispatch.name === "prototype" ? this.boxedPrototype(lowerer, info, loc) : null) ??
          dynUndefinedExpr(loc);
        if (dispatch.name === "name" || dispatch.name === "length" || dispatch.name === "apply") continue;
        dispatch.classes.add(key);
        const value = varRef("p.0", DYN, loc);
        const type: IrType = { kind: "classval", className: name };
        dispatch.fn.body.unshift({ kind: "if", cond: { kind: "libCall", fn: "dyn.classIs", args: [value,
          { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc }, then: [
          { kind: "return", value: lowerer.coerceToExpected(result, DYN), loc },
        ], else_: null, loc });
        changed = true;
      }
      for (const plan of this.propertyReceivers(lowerer, true)) {
        const { info } = plan;
        if (!dispatch.write && !dispatch.reflect && dispatch.name === "stack" && !info.builtinError && !info.fields.has("stack") &&
            lowerer.isSubclassOf(info.def.name, "%Error")) {
          if (dispatch.classes.has(plan.key)) continue;
          dispatch.classes.add(plan.key);
          const loc = dispatch.fn.loc;
          const { receiver, condition } = this.propertyReceiver(plan, loc);
          dispatch.fn.body.unshift({ kind: "if", cond: condition, then: errorStackRead(lowerer, this.propertyBag!, receiver, loc), else_: null, loc });
          changed = true;
          continue;
        }
        // A property the class's construction defines with a slot copy (definedFieldSlot): its reads take an arm of their own.
        const defined = !dispatch.write && !dispatch.reflect && definedFieldSlot(lowerer, info, dispatch.name) !== null;
        if (!isClassOwnEnumerableFieldName(dispatch.name) ||
            !defined && !(info.builtinStream !== undefined && streamProperty(dispatch.name)) && !findMethodOn(lowerer, info, dispatch.name) && !findGenericMethodOn(lowerer, info, dispatch.name) && dispatch.name !== "constructor" && !info.fields.has(dispatch.name) && !findMethodOn(lowerer, info, `get:${dispatch.name}`) && !findMethodOn(lowerer, info, `set:${dispatch.name}`)) continue;
        if (dispatch.classes.has(plan.key)) continue;
        dispatch.classes.add(plan.key);
        const loc = dispatch.fn.loc;
        const { receiver, condition } = this.propertyReceiver(plan, loc);
        const before = lowerer.diags.length;
        let branch: IrStmt[];
        try {
          branch = this.propertyBody(lowerer, dispatch, info, receiver, nativeDyn() && llvmLaneTarget());
        } catch (error) {
          if (!(error instanceof PoisonError) || !info.decl) throw error;
          const fence = lowerer.deferToRuntimeFence(before, info.decl, { kind: "statement" });
          if (!fence) throw error;
          branch = [fence];
        }
        // Native dyn: a class's arm that always answers is a helper of its own over the dispatcher's arguments, and its arm a
        // class arm, so a backend dispatches the run through the table indexed by the receiver's class instead of testing every
        // class declaring the name in turn (three.js's `type` reader had 620 arms). An arm that can fall through to the
        // later arms and the fallback stays inline, as the chain needs it.
        if (nativeDyn() && alwaysReturns(branch, { get: (id: string) => lowerer.unions.get(id) } as unknown as ReadonlyMap<string, IrUnionDef>)) {
          dispatch.fn.body.unshift(this.classArm(lowerer, dispatch, "%dyn.class.member", info, condition, branch, dispatch.write, loc));
          changed = true;
          continue;
        }
        dispatch.fn.body.unshift({
          kind: "if", cond: condition, then: branch, else_: null, loc,
        });
        changed = true;
      }
    }
    for (const dispatch of this.computed.values()) {
      for (const plan of this.propertyReceivers(lowerer, true)) {
        if (dispatch.classes.has(plan.key)) continue;
        const { info } = plan;
        dispatch.classes.add(plan.key);
        const loc = dispatch.fn.loc;
        const selected = this.propertyReceiver(plan, loc);
        const receiverType: IrType = { kind: "object", className: info.def.name };
        const receiver = varRef("p.receiver", receiverType, loc);
        const helperKey = JSON.stringify([dispatch.fn.name, info.def.name]);
        const existingHelper = this.computedClassHelpers.get(helperKey);
        // Every class's helper takes the dispatcher's own arguments (it casts the receiver itself), so the arms of one dispatcher share
        // a signature: a backend can reach them through a table indexed by the receiver's class (the `classArm` marker).
        // An argument for a class helper's parameter, in the dispatcher's scope or a helper's own: a helper that takes the key
        // only as its string (`p.key`: a string) gets the dispatcher's string form of a dynamic key.
        const argFor = (param: { localId: string; type: IrType }): IrExpr => param.localId === "p.key" && param.type.kind === "string" && dispatch.keyLocal !== "p.key"
          ? varRef(dispatch.keyLocal, STRING, loc) : varRef(param.localId, param.type, loc);
        const callHelper = (helper: IrFunction): IrStmt => {
          const call: IrExpr = { kind: "call", callee: helper.name,
            args: helper.params.map(argFor), type: helper.returnType, loc };
          return { kind: "if", cond: selected.condition, then: dispatch.write && !dispatch.reflect
            ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }]
            : [{ kind: "return", value: call, loc }], else_: null, loc, classArm: { className: info.def.name, value: "p.0" } };
        };
        if (existingHelper && !dispatch.dynamicKey) {
          dispatch.fn.body.splice(dispatch.branchIndex, 0, callHelper(existingHelper));
          changed = true;
          continue;
        }
        const memberBody = (name: string): IrStmt[] => {
          // An Error's own `stack` (a layout slot no declared field names): the bag's own entry once assigned, else the slot.
          if (name === "stack" && !info.fields.has("stack") && !dispatch.write && !dispatch.reflect && lowerer.isSubclassOf(info.def.name, "%Error")) {
            if (dispatch.probe) return [{ kind: "return", value: { kind: "boolLit", value: dispatch.probe !== "enumerable", type: BOOL, loc }, loc }];
            return errorStackRead(lowerer, this.propertyBag!, receiver, loc);
          }
          if (dispatch.probe && (name === "message" || name === "name") && lowerer.isSubclassOf(info.def.name, "%Error") && dispatch.probe !== "in") return [{
            kind: "return", value: dispatch.probe === "own"
              ? { kind: "fieldGet", obj: lowerer.upcastTo(receiver, "%Error"), className: "%Error", field: `%${name}Present`, type: BOOL, loc }
              : { kind: "fieldGet", obj: lowerer.upcastTo(receiver, "%Error"), className: "%Error", field: `%${name}Enumerable`, type: BOOL, loc }, loc,
          }];
          if (info.builtinStream !== undefined && streamProperty(name) && dispatch.probe) return [{ kind: "return", value: { kind: "boolLit", value: dispatch.probe === "in", type: BOOL, loc }, loc }];
          if (!dispatch.probe) return dispatch.reflect ? this.reflectPropertyBody(lowerer, { ...dispatch, name }, info, receiver) : this.propertyBody(lowerer, { ...dispatch, name }, info, receiver);
          const prototypeMethod = lowerer.prototypeMethodAccesses.has(name);
          if (info.fields.has(name) || dispatch.probe === "in" && !prototypeMethod) {
            if (info.fields.has(name) && info.def.tracksOwnFields) {
              const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [lowerer.coerceToExpected(receiver, DYN)], type: DYN, loc };
              const symbol = symbolMemberKey(lowerer, info, name, loc);
              const fn = dispatch.probe === "in" ? "dyn.hasKey" : dispatch.probe === "own" ? "dyn.hasOwn" : "dyn.propertyIsEnumerable";
              return [{ kind: "return", value: { kind: "libCall", fn: symbol ? `${fn}Computed` : fn,
                args: [bag, symbol ?? { kind: "strLit", value: name, type: STRING, loc }], type: BOOL, loc }, loc }];
            }
            return [{ kind: "return", value: { kind: "boolLit", value: true, type: BOOL, loc }, loc }];
          }
          if (prototypeMethod) classPrototypeData(lowerer, info, loc, receiver);
          const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name,
            args: [lowerer.coerceToExpected(receiver, DYN)], type: DYN, loc };
          const symbol = name.startsWith("sym:") || name.startsWith("%symbol:");
          const fn = dispatch.probe === "in" ? "dyn.hasKey" : dispatch.probe === "own" ? "dyn.hasOwn" : "dyn.propertyIsEnumerable";
          return [{ kind: "return", value: { kind: "libCall", fn: symbol ? `${fn}Computed` : fn,
            args: [bag, symbol ? varRef("p.key", DYN, loc) : { kind: "strLit", value: name, type: STRING, loc }], type: BOOL, loc }, loc }];
        };
        if (dispatch.dynamicKey) {
          const symbols = new Map<string, IrExpr>();
          const symbolEntries: [ts.Symbol, string][] = [];
          if (info.symbolFields) for (const [symbol, name] of info.symbolFields) symbolEntries.push([symbol, name]);
          if (info.symbolMethods) for (const [symbol, name] of info.symbolMethods) symbolEntries.push([symbol, name]);
          for (const [symbol, name] of symbolEntries) {
            const declaration = lowerer.checker.valueDeclarationOf(symbol);
            if (declaration && ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name)) {
              const global = lowerer.globalsBySymbol.get(symbol);
              if (global) symbols.set(name, lowerer.coerceToExpected(varRef(global.id, global.type, loc), DYN));
            }
          }
          for (let owner: ClassInfo | null = info; owner; owner = owner.base) {
            for (const name of [...owner.methods.keys()]) if (name.startsWith("sym:")) {
              symbols.set(name, { kind: "dynFrom", type: DYN, loc, value: {
                kind: "libCall", fn: "sym.wellKnown", args: [{ kind: "strLit", value: name.slice(4), type: STRING, loc }], type: SYMBOL_T, loc,
              } });
            }
          }
          const branches: IrStmt[] = [];
          if (!dispatch.write && !dispatch.reflect && !info.def.tracksOwnFields) {
            const value = varRef("p.0", DYN, loc);
            const key = varRef("p.key", DYN, loc);
            const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [value], type: DYN, loc };
            branches.push({ kind: "if", cond: { kind: "libCall", fn: "dyn.hasOwnComputed", args: [bag, key], type: BOOL, loc }, then: [
              { kind: "return", value: dispatch.probe ? {
                kind: "libCall", fn: dispatch.probe === "enumerable" ? "dyn.propertyIsEnumerableComputed" : "dyn.hasOwnComputed", args: [bag, key], type: BOOL, loc,
              } : { kind: "dynKeyGet", value: bag, key, type: DYN, loc }, loc },
            ], else_: null, loc });
          }
          for (const [name, symbol] of symbols) {
            const before = lowerer.diags.length;
            let then: IrStmt[];
            try { then = memberBody(name); }
            catch (error) {
              if (!(error instanceof PoisonError) || !info.decl) throw error;
              const fence = lowerer.deferToRuntimeFence(before, info.decl, { kind: "statement" });
              if (!fence) throw error;
              then = [fence];
            }
            branches.push({ kind: "if", cond: { kind: "dynScalarEq", left: varRef("p.key", DYN, loc), right: symbol, type: BOOL, loc }, then, else_: null, loc });
          }
          if (branches.length) {
            dispatch.fn.body.unshift({ kind: "if", cond: selected.condition, then: [
              { kind: "if", cond: { kind: "dynTest", test: "symbol", value: varRef("p.key", DYN, loc), type: BOOL, loc }, then: transformStmtList(branches, { stmt: (statement) => statement, expr: (expression) =>
                expression.kind === "varRef" && expression.localId === "p.receiver" ? selected.receiver : expression }), else_: null, loc },
            ], else_: null, loc });
            dispatch.branchIndex++;
          }
        }
        if (existingHelper) {
          dispatch.fn.body.splice(dispatch.branchIndex, 0, callHelper(existingHelper));
          changed = true;
          continue;
        }
        const names = new Set([...info.fields.keys()].filter(isClassOwnEnumerableFieldName));
        if (info.builtinStream) for (const name of [...STREAM_BOOL_PROPERTIES, ...STREAM_NUM_PROPERTIES]) names.add(name);
        // `value[key]` with key "constructor": the class (its own bag entry
        // first), as the constant-key read answers; the bag alone would
        // answer its inherited Object.
        if (!dispatch.write && info.decl && !info.generic && !info.localClass && !info.classDecorators) names.add("constructor");
        if (!dispatch.write && !dispatch.reflect && !info.builtinError && !dispatch.dynamicKey && lowerer.isSubclassOf(info.def.name, "%Error") && !info.fields.has("stack")) names.add("stack");

        for (let owner: ClassInfo | null = info; owner; owner = owner.base) {
          const methodNames = [...owner.methods.keys()];
          if (owner.genericMethods) methodNames.push(...[...owner.genericMethods.keys()]);
          for (const method of methodNames) {
            const name = method.startsWith("get:") || method.startsWith("set:") ? method.slice(4) : method;
            if (isClassOwnEnumerableFieldName(name) && !name.startsWith("sym:")) names.add(name);
          }
        }
        const branch: IrStmt[] = [];
        // An inherited plain field this class neither redeclares nor shadows reads and writes exactly as in its base: the base's
        // helper for this dispatcher answers it (and the fallback after every arm), so the subclass's helper carries only its own
        // names and ends in that call instead of repeating the base's field arms.
        const base = info.base;
        const baseHelper = base ? this.computedClassHelpers.get(JSON.stringify([dispatch.fn.name, base.def.name])) : undefined;
        const ownNames = new Set(info.fieldOrder.map((f) => f.name));
        // A name missing from this class's own field table (a base field the subclass's table does not carry, such as an
        // Error subclass's `message`) is not a plain inherited field: its arm stays in this helper.
        const inherited = (name: string): boolean => !!base && !!baseHelper && base.fields.has(name) && info.fields.has(name) && !ownNames.has(name) &&
          typeEquals(base.fields.get(name)!, info.fields.get(name)!) && !!info.def.tracksOwnFields === !!base.def.tracksOwnFields &&
          !findMethodOn(lowerer, info, `get:${name}`) && !findMethodOn(lowerer, info, `set:${name}`) && !findMethodOn(lowerer, info, name) &&
          !["constructor", "stack", "message", "name"].includes(name) && !name.startsWith("sym:") && !name.startsWith("%") &&
          info.builtinStream === undefined && base.builtinStream === undefined && symbolMemberKey(lowerer, info, name, loc) === null;
        for (const name of names) {
          if (dispatch.numericKey && String(Number(name)) !== name) continue;
          if (inherited(name)) continue;
          const before = lowerer.diags.length;
          let body: IrStmt[];
          try {
            body = memberBody(name);
          } catch (error) {
            if (!(error instanceof PoisonError) || !info.decl) throw error;
            const fence = lowerer.deferToRuntimeFence(before, info.decl, { kind: "statement" });
            if (!fence) throw error;
            // The class declaration's span (deferToRuntimeFence took it from info.decl): kept through the helper's settling.
            if (fence.kind === "runtimeFence") lowerer.declarationSpans.add(fence.loc);
            body = [fence];
          }
          branch.push({ kind: "if", cond: {
            kind: "strEq", left: varRef(dispatch.keyLocal, STRING, loc), right: { kind: "strLit", value: name, type: STRING, loc }, negated: false, type: BOOL, loc,
          }, then: body, else_: null, loc });
        }
        // Keep each class's key table in a separate function. A single
        // function containing every boxed class grows quadratically during
        // LLVM's control-flow optimization for large library workloads.
        const params = [...dispatch.fn.params];
        if (dispatch.keyLocal !== "p.key") params.push({ localId: dispatch.keyLocal, name: "key", type: STRING });
        /** The base's helper, called with this helper's own arguments (the same dispatcher's), as its answer. */
        const delegate = (helper: IrFunction): IrStmt => {
          const call: IrExpr = { kind: "call", callee: helper.name, args: helper.params.map(argFor), type: helper.returnType, loc };
          return dispatch.write && !dispatch.reflect ? { kind: "block", body: [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }], loc }
            : { kind: "return", value: call, loc };
        };
        // The receiver as this class, from the dispatcher's value (the arm runs only for an instance of it).
        const inheritsFields = !!baseHelper && [...names].some(inherited);
        // A class boxed under its own class shares its members' guards (class-key-tables.ts).
        const shared = llvmLaneTarget() && boxedAsItsClass(info) && info.def.tracksOwnFields && (!dispatch.write || dispatch.probe !== undefined);
        const answerFn = dispatch.probe === "in" ? "dyn.hasKey" : dispatch.probe === "own" ? "dyn.hasOwn" : dispatch.probe ? "dyn.propertyIsEnumerable"
          : dispatch.reflect ? "dyn.reflectGet" : "dyn.bagGet";
        // A TypeScript class's declared fields are always there, so its tables ask for them before the bag.
        // Builds for size alone (keyFieldTables): the backend makes their fields' arms one search of the class's field table.
        const slots = keyFieldTables() && nativeDyn() && llvmLaneTarget() && boxedAsItsClass(info) && !info.def.tracksOwnFields && !dispatch.numericKey;
        // The LLVM lane's field tables answer for untyped fields, the inherited ones too when every inherited field is one.
        const fields = nativeDyn() && llvmLaneTarget() && !dispatch.numericKey && (slots || [...names].every((name) => !inherited(name) || plainField(info.fields.get(name)!))) ? new Set([...info.fields.keys()].filter(isClassOwnEnumerableFieldName)) : null;
        const keyTable = (): IrStmt[] => (slots ? dispatch.probe ? slotProbeTable : slotReadTable : dispatch.probe ? probeKeyTable : readKeyTable)({
          arms: branch, key: varRef(dispatch.keyLocal, STRING, loc), loc, base: inheritsFields ? delegate(baseHelper!) : null, fields,
          bag: { kind: "call", callee: this.propertyBag!.name, args: [varRef("p.0", DYN, loc)], type: DYN, loc },
          answer: (bag, key) => ({ kind: "libCall", fn: answerFn, args: [bag, keyArgument(answerFn, key, loc),
            ...(dispatch.probe ? [] : [varRef(dispatch.reflect ? "p.reflectReceiver" : "p.0", DYN, loc)])], type: dispatch.probe ? BOOL : DYN, loc }),
        });
        // The LLVM lane's write tables share theirs too, the record of a created field among them.
        const writes = nativeDyn() && llvmLaneTarget() && boxedAsItsClass(info) && !!info.def.tracksOwnFields && dispatch.write && dispatch.probe === undefined;
        const writeTable = (): IrStmt[] => {
          const self = varRef("p.0", DYN, loc), key = varRef(dispatch.keyLocal, STRING, loc);
          const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [self], type: DYN, loc };
          return (slots ? slotWriteTable : writeKeyTable)({ arms: branch, key, className: info.def.jsName ?? info.def.name, constructed: (field) => rootDefinedField(lowerer, info.def.name, field) !== null,
            reflect: !!dispatch.reflect, base: inheritsFields ? delegate(baseHelper!) : null, fields, loc,
            fallback: dispatch.reflect ? [{ kind: "return", value: { kind: "libCall", fn: "dyn.reflectSet", args: [bag, { kind: "dynFrom", value: key, type: DYN, loc }, varRef("p.1", DYN, loc), varRef("p.reflectReceiver", DYN, loc)], type: BOOL, loc }, loc }]
              : [{ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.bagSet", args: [bag, key, varRef("p.1", DYN, loc), self], type: VOID, loc }, loc }, { kind: "return", value: null, loc }] });
        };
        let body: IrStmt[] = [{ kind: "varDecl", localId: "p.receiver", init: selected.receiver, loc }, ...(writes || slots && dispatch.write && dispatch.probe === undefined ? writeTable() : shared || slots ? keyTable() : [...branch, ...(inheritsFields ? [delegate(baseHelper!)] : transformStmtList(dispatch.fn.body.slice(dispatch.write ? -2 : -1), { stmt: (statement) => statement,
          expr: (expression) => expression.kind === "dynKeyGet" && expression.key.type.kind === "string"
            ? { kind: "libCall", fn: "dyn.bagGet", args: [expression.value, expression.key, lowerer.coerceToExpected(receiver, DYN)], type: DYN, loc }
            : expression.kind === "libCall" && expression.fn === "dyn.keySet"
            ? { ...expression, fn: "dyn.bagSet", args: [...expression.args, lowerer.coerceToExpected(receiver, DYN)] }
            : expression,
        }))])];
        // A dynamic key's table that reads only the key's string (no symbol member compares the key itself) takes the string
        // alone, as `p.key`: it is then the same helper as the string-keyed dispatcher's table for this class.
        let keyParams = params;
        if (dispatch.keyLocal !== "p.key" && !readsLocal(body, "p.key")) {
          const keyLocal = dispatch.keyLocal;
          keyParams = params.filter((p) => p.localId !== keyLocal).map((p) => p.localId === "p.key" ? { localId: "p.key", name: "key", type: STRING } : p);
          body = transformStmtList(body, { stmt: (statement) => statement,
            expr: (expression) => expression.kind === "varRef" && expression.localId === keyLocal ? { ...expression, localId: "p.key" } : expression });
        }
        // A table that never reads the instance itself (its answers are all the bag's) is one helper for every such class.
        // One that hands inherited fields to the base keeps it: the backend reads the class there (backend/llvm/key-fields.ts).
        const usesReceiver = !llvmLaneTarget() || slots && !dispatch.probe && inheritsFields || readsLocal(body.slice(1), "p.receiver");
        if (!usesReceiver) body = body.slice(1);
        const helper = this.sharedClassHelper(lowerer, "%dyn.class.keys", `${dispatch.fn.name}|${info.def.name}`, {
          params: keyParams, returnType: dispatch.fn.returnType,
          locals: [...keyParams.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
            ...(usesReceiver ? [{ id: "p.receiver", name: "receiver", type: receiverType, mutable: false }] : []), ...(shared && !dispatch.probe ? [BAG_LOCAL] : []), ...[...(shared ? [] : [BAG_LOCAL]), FIELD_LOCAL, STORED_LOCAL].filter((l) => readsLocal(body, l.id))],
          body, loc,
        });
        this.computedClassHelpers.set(helperKey, helper);
        dispatch.fn.body.splice(dispatch.branchIndex, 0, callHelper(helper));
        changed = true;
      }
    }
    if (this.enumeration) for (const plan of this.propertyReceivers(lowerer, false, false)) {
      if (!plan.info.def.tracksOwnFields || this.enumerationClasses.has(plan.key)) continue;
      this.enumerationClasses.add(plan.key);
      const loc = this.enumeration.loc;
      const { condition } = this.propertyReceiver(plan, loc);
      const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [varRef("p.0", DYN, loc)], type: DYN, loc };
      this.enumeration.body.unshift({ kind: "if", cond: condition, then: [
        { kind: "return", value: { kind: "libCall", fn: "dyn.forInKeys", args: [bag], type: DYN, loc }, loc },
      ], else_: null, loc });
      changed = true;
    }
    // The for-in presence recheck reads the live property table, which for a class that does not track its own fields
    // (an Error subclass: a runtime-owned root) lacks the fields kept in its layout, though its key list names them:
    // such a class answers through the `in` probe, which knows its declared members.
    const presence = nativeDyn() ? lowerer.liftedFns.find((fn) => fn.name === "%dyn.class.forInHasKey") : undefined;
    if (presence) for (const plan of this.propertyReceivers(lowerer, false, false)) {
      if (plan.info.def.tracksOwnFields || this.presenceClasses.has(plan.key)) continue;
      this.presenceClasses.add(plan.key);
      const loc = presence.loc;
      const probe: Extract<IrExpr, { kind: "libCall" }> = { kind: "libCall", fn: "dyn.hasKeyComputed",
        args: [varRef("p.0", DYN, loc), { kind: "dynFrom", value: varRef("key", STRING, loc), type: DYN, loc }], type: BOOL, loc };
      const computed = this.computedDispatch(lowerer, { read: null, write: null, probe, reflect: false, numericKey: false, loc });
      const { condition } = this.propertyReceiver(plan, loc);
      presence.body.unshift({ kind: "if", cond: condition, then: [
        { kind: "return", value: { kind: "call", callee: computed.dispatch.fn.name, args: probe.args, type: BOOL, loc }, loc },
      ], else_: null, loc });
      changed = true;
    }
    if (this.constructDispatch) for (const [name, info] of this.constructors) {
      if (this.constructed.has(name)) continue;
      this.constructed.add(name);
      const loc = this.constructDispatch.loc;
      const callee = varRef("p.0", DYN, loc), input = varRef("p.1", DYN, loc);
      const args: IrExpr[] = [];
      let supported = true;
      for (let i = 0; i < info.ctorParams.length; i++) {
        const param = info.ctorParams[i]!;
        if (param.mode !== "required" && param.mode !== "omittable") { supported = false; break; }
        const value: IrExpr = { kind: "dynKeyGet", value: input, key: { kind: "strLit", value: String(i), type: STRING, loc }, type: DYN, loc };
        const arg = lowerer.coerceToExpected(value, param.type);
        if (!typeEquals(arg.type, param.type)) { supported = false; break; }
        args.push(arg);
      }
      if (!supported || !info.decl) continue;
      const cls = classValueRef(lowerer, info, info.decl);
      const result = constructedValue(lowerer, info, { kind: "new", className: name, args, type: {kind: "object", className: name}, loc });
      this.constructDispatch.body.unshift({ kind: "if", cond: {kind: "dynScalarEq", left: callee,
        right: lowerer.coerceToExpected(cls, DYN), type: BOOL, loc}, then: [
          { kind: "return", value: lowerer.coerceToExpected(result, DYN), loc },
        ], else_: null, loc });
      changed = true;
    }
    if (this.staticsByKey) for (const name of this.boxedConstructors) {
      if (this.staticsByKeyClasses.has(name)) continue;
      this.staticsByKeyClasses.add(name);
      const loc = this.staticsByKey.loc;
      const names = new Set<string>();
      for (let info = lowerer.classes.get(name) ?? null; info; info = info.base) {
        for (const field of info.staticFields) names.add(field.name);
        for (const method of info.staticMethods?.keys() ?? []) names.add(tsUntyped() ? method.replace(/^get:/, "") : method);
        if (tsUntyped()) for (const method of info.genericStatics?.keys() ?? []) names.add(method);
      }
      const arms: IrStmt[] = [];
      for (const member of names) {
        if (member.startsWith("#") || member.includes(":")) continue;
        const found = findStaticOn(lowerer, lowerer.classes.get(name)!, member);
        const value = found?.field ? varRef(found.field.globalId, found.field.type, loc)
          : found?.method && reflectedClassStaticMethodValue(lowerer, found.declarer, member) || untypedStaticValue(lowerer, lowerer.classes.get(name)!, member, loc);
        if (!value || !lowerer.dynConvertible(value.type)) continue;
        arms.push({ kind: "if", cond: { kind: "strEq", left: varRef("key", STRING, loc), right: { kind: "strLit", value: member, type: STRING, loc }, negated: false, type: BOOL, loc },
          then: [{ kind: "return", value: lowerer.coerceToExpected(value, DYN), loc }], else_: null, loc });
      }
      if (arms.length === 0) continue;
      this.staticsByKey.body.unshift({ kind: "if", cond: { kind: "libCall", fn: "dyn.classIs", args: [varRef("value", DYN, loc),
        { kind: "strLit", value: typeKey({ kind: "classval", className: name }), type: STRING, loc }], type: BOOL, loc }, then: arms, else_: null, loc });
      changed = true;
    }
    if (this.staticPropertyBag) for (const name of this.boxedConstructors) {
      if (this.staticBagClasses.has(name)) continue;
      const info = lowerer.classes.get(name);
      if (!info?.decl || !isJsSourceFile(info.decl.getSourceFile()) && !tsUntyped()) continue;
      const loc = this.staticPropertyBag.loc;
      const bag = classStaticData(lowerer, info, loc);
      if (!bag) continue;
      this.staticBagClasses.add(name);
      const value = varRef("value", DYN, loc);
      this.staticPropertyBag.body.splice(firstArmIndex(this.staticPropertyBag.body), 0, { kind: "if", cond: { kind: "libCall", fn: "dyn.classIs", args: [value,
        { kind: "strLit", value: typeKey({ kind: "classval", className: name }), type: STRING, loc }], type: BOOL, loc }, then: [{ kind: "return", value: bag, loc }], else_: null, loc });
      changed = true;
    }
    changed = this.normalizeDispatches(lowerer) || changed;
    for (const fn of this.generated) fn.speculativeDispatch = true;
    return changed;
  }

  /** A known native class can access its shared bag directly. Keep the
   * receiver as an owned parameter so calls and temporary instances retain
   * their ordinary evaluation and lifetime rules without a boxed capsule. */
  private typedPropertyBag(lowerer: Lowerer, type: Extract<IrType, { kind: "object" }>, loc: SrcLoc): IrFunction | null {
    // A superclass constructor can be the first code to access this bag.
    // Its receiver still needs the actual subclass's prototype.
    if (lowerer.classes.get(type.className)?.subclasses.length) return null;
    const existing = this.typedPropertyBags.get(type.className);
    if (existing) return existing;
    const initializers = this.bagInitializers.get(type.className);
    if (!initializers) return null;
    const receiver = varRef("p.0", type, loc);
    const bag: IrExpr = { kind: "fieldGet", obj: receiver, className: type.className, field: PROPERTY_BAG, type: DYN, loc };
    const initialize: Extract<IrStmt, { kind: "fieldSet" }> = { ...initializers[0]!, obj: receiver,
      value: transformExpr(initializers[0]!.value, { stmt: (stmt) => stmt, expr: (expr) =>
        expr.kind === "dynCheck" && expr.value.kind === "varRef" && expr.value.localId === "p.0" ? receiver : expr }), loc };
    const helper: IrFunction = {
      name: `%class.properties:${type.className}`, params: [{ localId: "p.0", name: "value", type }], returnType: DYN,
      locals: [{ id: "p.0", name: "value", type, mutable: false }], loc,
      body: [
        { kind: "if", cond: { kind: "dynTest", test: "undefined", value: bag, type: BOOL, loc }, then: [initialize], else_: null, loc },
        { kind: "return", value: bag, loc },
      ],
    };
    initializers.push(initialize);
    this.typedPropertyBags.set(type.className, helper);
    this.generated.add(helper);
    lowerer.liftedFns.push(helper);
    return helper;
  }

  /** The computed dispatcher for one access form (read, write or probe;
   * string or dyn key; plain or reflective). Class branches join it later. */
  private computedDispatch(lowerer: Lowerer, access: {
    read: Extract<IrExpr, { kind: "dynKeyGet" }> | null;
    write: Extract<IrExpr, { kind: "libCall" }> | null;
    probe: Extract<IrExpr, { kind: "libCall" }> | null;
    reflect: boolean;
    numericKey: boolean;
    loc: SrcLoc;
  }): { dispatch: ComputedDispatch; created: boolean } {
    const { read: computedRead, write: computedWrite, probe: computedProbe, reflect, numericKey, loc } = access;
    const probe = computedProbe ? computedProbe.fn === "dyn.hasKeyComputed" ? "in" : computedProbe.fn === "dyn.hasOwnComputed" ? "own" : "enumerable" : undefined;
    const dynamicKey = reflect || !!computedProbe || computedWrite?.fn === "dyn.keySetComputed" || computedRead?.key.type.kind === "dyn";
    const key = JSON.stringify([!!computedWrite, computedRead?.optional ?? false, dynamicKey, probe, numericKey, reflect]);
    const existing = this.computed.get(key);
    if (existing) return { dispatch: existing, created: false };
    // A number held in dyn takes the same index path as a static number key
    // (created first: it may add the string-keyed dispatcher it falls back to).
    const indexed = dynamicKey && nativeDyn() && !reflect && !computedProbe
      ? this.indexDispatch(lowerer, !!computedWrite, computedRead?.optional ?? false, loc).fn : null;
    const params = [
      { localId: "p.0", name: "value", type: DYN },
      { localId: "p.key", name: "key", type: dynamicKey ? DYN : STRING },
      ...(computedWrite ? [{ localId: "p.1", name: "stored", type: DYN }] : []),
      ...(reflect ? [{ localId: "p.reflectReceiver", name: "receiver", type: DYN }] : []),
    ];
    const keyLocal = dynamicKey ? "key.string" : "p.key";
    const instanceBag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [varRef("p.0", DYN, loc)], type: DYN, loc };
    // The LLVM lane: a class value's own storage (class-static-data.ts), as a constant key's access reaches it.
    const classKeys = nativeDyn() && llvmLaneTarget();
    const bag: IrExpr = classKeys ? { kind: "call", callee: this.constructorPropertyBag(lowerer, loc).name, args: [instanceBag], type: DYN, loc } : instanceBag;
    const reflectionFallback = (target: IrExpr, property: IrExpr): IrExpr => ({ kind: "libCall", fn: computedWrite ? "dyn.reflectSet" : "dyn.reflectGet",
      args: [target, lowerer.coerceToExpected(property, DYN), ...(computedWrite ? [varRef("p.1", DYN, loc)] : []), varRef("p.reflectReceiver", DYN, loc)], type: computedWrite ? BOOL : DYN, loc });
    const fallbackOn = (target: IrExpr): IrExpr => reflect ? reflectionFallback(target, varRef(keyLocal, STRING, loc)) : computedProbe
      ? { ...computedProbe, fn: probe === "in" ? "dyn.hasKey" : probe === "own" ? "dyn.hasOwn" : "dyn.propertyIsEnumerable", args: [target, varRef(keyLocal, STRING, loc)] }
      : computedRead
      ? { ...computedRead, value: target, key: varRef(keyLocal, STRING, loc) }
      : { ...computedWrite!, fn: "dyn.keySet", args: [target, varRef(keyLocal, STRING, loc), varRef("p.1", DYN, loc)] };
    const fallback = fallbackOn(bag);
    const finish = (value: IrExpr): IrStmt[] => reflect || !computedWrite ? [{ kind: "return", value, loc }]
      : [{ kind: "exprStmt", expr: value, loc }, { kind: "return", value: null, loc }];
    const helper: IrFunction = {
      name: keyedHelperName(lowerer, "%dyn.class.computed", key), params, returnType: reflect && computedWrite || computedProbe ? BOOL : computedWrite ? VOID : DYN,
      locals: [...params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), ...(dynamicKey ? [{ id: keyLocal, name: "key", type: STRING, mutable: false }] : [])],
      body: reflect ? [{ kind: "return", value: fallback, loc }] : computedWrite
        ? [{ kind: "exprStmt", expr: fallback, loc }, { kind: "return", value: null, loc }]
        : [{ kind: "return", value: fallback, loc }], loc,
    };
    if (dynamicKey) helper.body.unshift(
      { kind: "if", cond: { kind: "dynTest", test: "symbol", value: varRef("p.key", DYN, loc), type: BOOL, loc }, then: reflect ? [
        { kind: "return", value: reflectionFallback(bag, varRef("p.key", DYN, loc)), loc },
      ] : computedProbe ? [
        { kind: "return", value: { ...computedProbe, args: [bag, varRef("p.key", DYN, loc)] }, loc },
      ] : computedRead ? [
        { kind: "return", value: { ...computedRead, value: bag, key: varRef("p.key", DYN, loc) }, loc },
      ] : [
        { kind: "exprStmt", expr: { ...computedWrite!, args: [bag, varRef("p.key", DYN, loc), varRef("p.1", DYN, loc)] }, loc },
        { kind: "return", value: null, loc },
      ], else_: null, loc },
      { kind: "if", cond: { kind: "dynTest", test: "nullish", value: varRef("p.0", DYN, loc), type: BOOL, loc }, then: [
        ...(reflect ? [{ kind: "return", value: reflectionFallback(varRef("p.0", DYN, loc), varRef("p.key", DYN, loc)), loc } as IrStmt] : computedProbe ? [{ kind: "return", value: { ...computedProbe, args: [varRef("p.0", DYN, loc), varRef("p.key", DYN, loc)] }, loc } as IrStmt] : computedRead ? [{ kind: "return", value: { ...computedRead, value: varRef("p.0", DYN, loc), key: varRef("p.key", DYN, loc) }, loc } as IrStmt] : [
          { kind: "exprStmt", expr: { ...computedWrite!, args: [varRef("p.0", DYN, loc), varRef("p.key", DYN, loc), varRef("p.1", DYN, loc)] }, loc } as IrStmt,
          { kind: "return", value: null, loc } as IrStmt,
        ]),
      ], else_: null, loc },
      { kind: "varDecl", localId: keyLocal, init: { kind: "libCall", fn: "dyn.toStringCoerce", args: [varRef("p.key", DYN, loc)], type: STRING, loc }, loc },
    );
    let branchIndex = dynamicKey ? 3 : 0;
    // Native dyn: a plain dynamic object (the common receiver of a computed key: a props bag, a map-like record) matches no
    // class branch and is its own property bag, so it takes the generic access before the class chain, not after it.
    // WasmGC only (its dyn object struct is the test): a native page program on the LLVM lane takes the chain, as the
    // LLVM lane's other targets do.
    if (nativeDyn() && !llvmLaneTarget()) {
      helper.body.splice(branchIndex, 0, { kind: "if", cond: { kind: "dynTest", test: "plainObject", value: varRef("p.0", DYN, loc), type: BOOL, loc },
        then: finish(fallbackOn(varRef("p.0", DYN, loc))), else_: null, loc });
      branchIndex++;
    }
    // A static the class declares (`ctor[key]` with `static ID`): its storage is the compiled one.
    if (classKeys && computedRead && !reflect) {
      const found = { id: "static.value", name: "found", type: DYN, mutable: false };
      helper.locals.push(found);
      helper.body.splice(branchIndex, 0, { kind: "if", cond: { kind: "libCall", fn: "dyn.isClassValue", args: [varRef("p.0", DYN, loc)], type: BOOL, loc }, then: [
        { kind: "varDecl", localId: found.id, init: { kind: "call", callee: this.declaredStaticsByKey(lowerer, loc).name, args: [varRef("p.0", DYN, loc), varRef(keyLocal, STRING, loc)], type: DYN, loc }, loc },
        { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "dynTest", test: "undefined", value: varRef(found.id, DYN, loc), type: BOOL, loc }, type: BOOL, loc },
          then: [{ kind: "return", value: varRef(found.id, DYN, loc), loc }], else_: null, loc },
      ], else_: null, loc });
      branchIndex++;
    }
    // A compiled array is never a class instance, so the number arm precedes
    // the class branches; the index path hands every other receiver its
    // ToString key.
    if (indexed) {
      const call: IrExpr = { kind: "call", callee: indexed.name, args: [varRef("p.0", DYN, loc),
        { kind: "dynCheck", value: varRef("p.key", DYN, loc), type: F64, loc }, ...(computedWrite ? [varRef("p.1", DYN, loc)] : [])], type: indexed.returnType, loc };
      helper.body.unshift({ kind: "if", cond: { kind: "dynTest", test: "number", value: varRef("p.key", DYN, loc), type: BOOL, loc },
        then: computedWrite ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }] : [{ kind: "return", value: call, loc }], else_: null, loc });
      branchIndex++;
    }
    // The LLVM lane: a symbol key no class arm answers (the class arms go in front) reads a class instance's bag with the
    // instance as the receiver (instanceBagBranch), so a getter the prototype holds sees the instance.
    if (dynamicKey && computedRead && !reflect && nativeDyn() && llvmLaneTarget()) {
      helper.body.unshift(this.instanceBagBranch(helper, (instanceBag) => [{ kind: "return", value: { kind: "libCall", fn: "dyn.reflectGet",
        args: [instanceBag, varRef("p.key", DYN, loc), varRef("p.0", DYN, loc)], type: DYN, loc }, loc }], loc,
      { kind: "dynTest", test: "symbol", value: varRef("p.key", DYN, loc), type: BOOL, loc }));
      branchIndex++;
    }
    const dispatch: ComputedDispatch = { write: !!computedWrite, reflect, fn: helper, classes: new Set(), keyLocal, branchIndex, dynamicKey, numericKey, probe };
    this.computed.set(key, dispatch);
    this.generated.add(helper);
    lowerer.liftedFns.push(helper);
    return { dispatch, created: true };
  }

  /** `value[n]` / `value[n] = stored` for a number `n` (native dyn). A compiled
   * dyn array with an integer index below its length (a store may append)
   * is read or written in place; holes read as undefined and an append grows
   * the length as `$dyn.arr.set` does. A compiled typed array takes its
   * element accessors with the integer index, and a string's index reads its
   * code unit. Everything else, including class
   * instances, typed and page arrays, takes the string-keyed computed
   * dispatcher with ToString(n), which is ToPropertyKey for a number. */
  private indexDispatch(lowerer: Lowerer, write: boolean, optional: boolean, loc: SrcLoc): { fn: IrFunction; created: boolean } {
    const key = JSON.stringify([write, optional]);
    const existing = this.indexed.get(key);
    if (existing) return { fn: existing, created: false };
    const value = varRef("p.0", DYN, loc), index = varRef("p.index", F64, loc), stored = varRef("p.1", DYN, loc);
    const name: IrExpr = { kind: "toString", operand: index, type: STRING, loc };
    const slow = this.computedDispatch(lowerer, write
      ? { read: null, write: { kind: "libCall", fn: "dyn.keySet", args: [value, name, stored], type: VOID, loc }, probe: null, reflect: false, numericKey: true, loc }
      : { read: { kind: "dynKeyGet", value, key: name, ...(optional ? { optional: true as const } : {}), type: DYN, loc }, write: null, probe: null, reflect: false, numericKey: true, loc });
    // Browser target: a page value (a page typed array, any page object) has the page read or write `value[index]` itself,
    // with the number as its key (ToPropertyKey of a number is its ToString), instead of the string-keyed dispatcher.
    // That is the WasmGC host's numeric-key import: under host handles WasmGC answers the arm's test false, and the
    // LLVM lane's host island has no such import, so neither gets the arm; their page values take the dispatcher.
    const pageArm = (then: IrStmt[]): IrStmt[] => browserTarget() && !hostHandlesEnabled() && !llvmLaneTarget()
      ? [{ kind: "if", cond: { kind: "libCall", fn: "dyn.isPageIndexTarget", args: [value], type: BOOL, loc }, then, else_: null, loc }] : [];
    const params = [
      { localId: "p.0", name: "value", type: DYN },
      { localId: "p.index", name: "index", type: F64 },
      ...(write ? [{ localId: "p.1", name: "stored", type: DYN }] : []),
    ];
    const fn: IrFunction = {
      name: `%dyn.class.index.${write ? "set" : optional ? "getOptional" : "get"}`, params, returnType: write ? VOID : DYN,
      locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
      body: write ? [
        { kind: "if", cond: { kind: "libCall", fn: "dyn.isArrayStoreIndex", args: [value, index], type: BOOL, loc }, then: [
          { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.arrayIndexSet", args: [value, index, stored], type: VOID, loc }, loc },
          { kind: "return", value: null, loc },
        ], else_: null, loc },
        { kind: "if", cond: { kind: "libCall", fn: "dyn.isTypedArrayIndex", args: [value, index], type: BOOL, loc }, then: [
          { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.typedArrayIndexSet", args: [value, index, stored], type: VOID, loc }, loc },
          { kind: "return", value: null, loc },
        ], else_: null, loc },
        ...pageArm([{ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.pageIndexSet", args: [value, index, stored], type: VOID, loc }, loc }, { kind: "return", value: null, loc }]),
        { kind: "exprStmt", expr: { kind: "call", callee: slow.dispatch.fn.name, args: [value, name, stored], type: VOID, loc }, loc },
        { kind: "return", value: null, loc },
      ] : [
        // The LLVM lane reads past a plain array's end here too (undefined), not through the string key.
        { kind: "if", cond: { kind: "libCall", fn: llvmLaneTarget() ? "dyn.isArrayReadIndex" : "dyn.isArrayIndex", args: [value, index], type: BOOL, loc }, then: [
          { kind: "return", value: { kind: "libCall", fn: "dyn.arrayIndexGet", args: [value, index], type: DYN, loc }, loc },
        ], else_: null, loc },
        { kind: "if", cond: { kind: "libCall", fn: "dyn.isTypedArrayIndex", args: [value, index], type: BOOL, loc }, then: [
          { kind: "return", value: { kind: "libCall", fn: "dyn.typedArrayIndexGet", args: [value, index], type: DYN, loc }, loc },
        ], else_: null, loc },
        { kind: "if", cond: { kind: "libCall", fn: "dyn.isStringIndex", args: [value, index], type: BOOL, loc }, then: [
          { kind: "return", value: { kind: "libCall", fn: "dyn.stringIndexGet", args: [value, index], type: DYN, loc }, loc },
        ], else_: null, loc },
        ...pageArm([{ kind: "return", value: { kind: "libCall", fn: "dyn.pageIndexGet", args: [value, index], type: DYN, loc }, loc }]),
        { kind: "return", value: { kind: "call", callee: slow.dispatch.fn.name, args: [value, name], type: DYN, loc }, loc },
      ], loc,
    };
    this.indexed.set(key, fn);
    this.generated.add(fn);
    lowerer.liftedFns.push(fn);
    return { fn, created: true };
  }

  private normalizedDispatches(): IrFunction[] {
    return [...(this.propertyBag ? [this.propertyBag] : []),
      ...[...this.properties.values()].map((dispatch) => dispatch.fn),
      ...[...this.computed.values()].map((dispatch) => dispatch.fn),
      ...[...this.dispatches.values()].flatMap((dispatch) => [dispatch.fn, dispatch.callback])];
  }

  /** A function that reads `name` off an untyped value. The next pass over the functions gives its read the dispatch every
   * untyped read of that name has. */
  private memberRead(lowerer: Lowerer, name: string, loc: SrcLoc): string {
    const known = this.memberReads.get(name);
    if (known) return known;
    const fn = keyedHelperName(lowerer, "%dyn.class.memberRead", name);
    this.memberReads.set(name, fn);
    lowerer.shareHelper(fn);
    lowerer.liftedFns.push({ name: fn, params: [{ localId: "p.0", name: "value", type: DYN }], returnType: DYN,
      locals: [{ id: "p.0", name: "value", type: DYN, mutable: false }],
      body: [{ kind: "return", value: { kind: "dynKeyGet", value: varRef("p.0", DYN, loc), key: { kind: "strLit", value: name, type: STRING, loc }, type: DYN, loc }, loc }], loc });
    return fn;
  }

  /** `recv.m(...args)` where no boxed class declares m, when some class has prototype data: a class instance reads m through
   * its property bag (which inherits the prototype data) and calls it with itself as `this`; any other receiver takes the
   * ordinary dynamic call. Null when no class has prototype data (the call stays as it was). A class that declares m and is
   * boxed in a later pass reaches the call through upgradePrototypeCalls. */
  private prototypeMethodCall(lowerer: Lowerer, invoke: Invoke): { fn: IrFunction; created: boolean } | null {
    if (!nativeDyn() || !this.propertyBag || invoke.method.startsWith("sym:")) return null;
    if (!inheritedOwnKeyProbe(invoke.method) && ![...this.boxed].some((name) => { const info = lowerer.classes.get(name); return !!info && hasClassPrototypeData(info); })) return null;
    // One helper per method name and arity; the call site's name (for error messages) is an argument.
    const key = JSON.stringify([invoke.method, invoke.args.length]);
    const known = this.prototypeCalls.get(key);
    if (known) return { fn: known.fn, created: false };
    const params = [...[invoke.recv, ...invoke.args].map((_, i) => ({ localId: `p.${i}`, name: `p${i}`, type: DYN })),
      { localId: "p.calleeName", name: "calleeName", type: STRING }];
    const fn: IrFunction = {
      name: keyedHelperName(lowerer, "%dyn.class.protoCall", key), params, returnType: DYN, ...this.prototypeCallBody(lowerer, invoke, null), loc: invoke.loc,
    };
    this.prototypeCalls.set(key, { fn, source: invoke });
    this.generated.add(fn);
    lowerer.liftedFns.push(fn);
    return { fn, created: true };
  }

  /** A `%dyn.class.protoCall` helper's locals and body, over its parameters (`p.0` the receiver, `p.1`… the arguments,
   * `p.calleeName`). With `dispatch`, the class dispatcher for the name and arity: each ordinary call takes it instead
   * (it answers the classes it has arms for and makes the same ordinary call for any other receiver), and so does a class
   * instance whose property bag holds no such member. */
  private prototypeCallBody(lowerer: Lowerer, invoke: Invoke, dispatch: Dispatch | null): Pick<IrFunction, "locals" | "body"> {
    const loc = invoke.loc;
    const params = [...[invoke.recv, ...invoke.args].map((_, i) => ({ localId: `p.${i}`, name: `p${i}`, type: DYN })),
      { localId: "p.calleeName", name: "calleeName", type: STRING }];
    const recv = varRef("p.0", DYN, loc), args = invoke.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)), bag = varRef("bag", DYN, loc);
    const calleeNameValue = varRef("p.calleeName", STRING, loc);
    const ordinary = (): IrStmt => ({ kind: "return", value: dispatch
      ? { kind: "call", callee: dispatch.fn.name, args: [recv, { kind: "call", callee: dispatch.callback.name, args: [recv], type: DYN, loc }, ...args, calleeNameValue], type: DYN, loc }
      : { ...invoke, calleeNameValue, recv, args: [...args] }, loc });
    const read: IrExpr = { kind: "libCall", fn: "dyn.bagGet", args: [bag, { kind: "strLit", value: invoke.method, type: STRING, loc }, recv], type: DYN, loc };
    const callOf = (callee: IrExpr): IrStmt => ({ kind: "return", value: { kind: "dynCall", callee, receiver: recv, calleeName: invoke.calleeName, calleeNameValue, args, type: DYN, loc }, loc });
    const member = varRef("member", DYN, loc);
    const inherited = dispatch ? null : inheritedOwnKeyProbe(invoke.method);
    const ownKey = (): IrStmt[] => {
      if (!inherited) return [];
      const probe: Extract<IrExpr, { kind: "libCall" }> = { kind: "libCall", fn: inherited, args: [recv, args[0] ?? dynUndefinedExpr(loc)], type: BOOL, loc };
      const computed = this.computedDispatch(lowerer, { read: null, write: null, probe, reflect: false, numericKey: false, loc }).dispatch;
      return [{ kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.hasKey", args: [bag, { kind: "strLit", value: invoke.method, type: STRING, loc }], type: BOOL, loc }, type: BOOL, loc },
        then: [{ kind: "return", value: { kind: "dynFrom", value: { kind: "call", callee: computed.fn.name, args: probe.args, type: BOOL, loc }, type: DYN, loc }, loc }], else_: null, loc }];
    };
    return {
      locals: [...params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), { id: "bag", name: "bag", type: DYN, mutable: false },
        ...(dispatch ? [{ id: "member", name: "member", type: DYN, mutable: false }] : [])],
      body: [
        // Anything but a class instance is its own property bag (%dyn.class.properties answers it unchanged): the ordinary
        // call, without comparing the two (a page receiver's identity is the host's to decide).
        { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.isClassInstance", args: [recv], type: BOOL, loc }, type: BOOL, loc }, then: [ordinary()], else_: null, loc },
        { kind: "varDecl", localId: "bag", init: { kind: "call", callee: this.propertyBag!.name, args: [recv], type: DYN, loc }, loc },
        { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "dynScalarEq", left: bag, right: recv, identity: true, type: BOOL, loc }, type: BOOL, loc }, then: dispatch
          // The bag's member (its own, or the prototype data's) as before; without one, the class's declared member.
          ? [{ kind: "varDecl", localId: "member", init: read, loc },
            { kind: "if", cond: { kind: "dynTest", test: "undefined", negated: true, value: member, type: BOOL, loc }, then: [callOf(member)], else_: null, loc },
            ordinary()]
          : [...ownKey(), callOf(read)], else_: null, loc },
        ordinary(),
      ],
    };
  }

  /** A class instance no arm of `dispatch` answers (its class does not declare the method another class does: a `sub` the
   * program put on Node.prototype, beside Vector3's own) calls the member its property bag holds or inherits. */
  private prototypeTail(lowerer: Lowerer, dispatch: Dispatch): boolean {
    const invoke = dispatch.source, loc = invoke.loc, last = dispatch.fn.body[dispatch.fn.body.length - 1];
    if (invoke.method.startsWith("sym:") || last?.kind !== "return" || last.value?.kind !== "dynInvoke") return false;
    const fn: IrFunction = {
      name: keyedHelperName(lowerer, "%dyn.class.protoTail", JSON.stringify([invoke.method, invoke.args.length])),
      params: [...[invoke.recv, ...invoke.args].map((_, i) => ({ localId: `p.${i}`, name: `p${i}`, type: DYN })), { localId: "p.calleeName", name: "calleeName", type: STRING }],
      returnType: DYN, ...this.prototypeCallBody(lowerer, invoke, null), loc,
    };
    this.generated.add(fn);
    lowerer.liftedFns.push(fn);
    const recv = varRef("p.0", DYN, loc);
    dispatch.fn.body.splice(dispatch.fn.body.length - 1, 0, { kind: "if", cond: { kind: "libCall", fn: "dyn.isClassInstance", args: [recv], type: BOOL, loc }, then: [{ kind: "return",
      value: { kind: "call", callee: fn.name, args: [recv, ...invoke.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)), varRef("p.calleeName", STRING, loc)], type: DYN, loc }, loc }], else_: null, loc });
    return true;
  }

  /** A call lowered while no boxed class declared its method became a prototype-data call (prototypeMethodCall), which no
   * later pass lowers again. Once a boxed class declares the name (a method, a field, a getter, a static method), the helper takes
   * the class dispatcher for the name and arity, whose arms this pass's tables and later ones add. Before, an instance of
   * a class boxed after the call was lowered (an adapter reached through another class's promise) read only its property
   * bag, which holds no declared method, and the call threw "<callee> is not a function". */
  private upgradePrototypeCalls(lowerer: Lowerer, declared: (method: string) => boolean): boolean {
    let changed = false;
    for (const call of this.prototypeCalls.values()) {
      if (call.dispatch) continue;
      const method = call.source.method;
      const statics = [...this.boxedConstructors].some((name) => {
        const info = lowerer.classes.get(name);
        return !!info && declaresStaticCallable(lowerer, info, method);
      });
      if (!declared(method) && !statics) continue;
      call.dispatch = this.invokeDispatch(lowerer, call.source, null, call.source.loc).dispatch;
      Object.assign(call.fn, this.prototypeCallBody(lowerer, call.source, call.dispatch));
      // The body changed below the statements a reused dispatch-site summary compares.
      this.sites.delete(call.fn);
      changed = true;
    }
    return changed;
  }

  /** The class dispatcher of an untyped call's method name and arity (and of an iterator's form), made on first use; each
   * pass's tables add its class arms. */
  private invokeDispatch(lowerer: Lowerer, invoke: Invoke, iterator: Extract<IrExpr, { kind: "libCall" }> | null, loc: SrcLoc): { dispatch: Dispatch; created: boolean } {
    const key = JSON.stringify([invoke.method, invoke.args.length, iterator?.fn, iterator?.args[1]]);
    const known = this.dispatches.get(key);
    if (known) return { dispatch: known, created: false };
    const params = [invoke.recv, ...invoke.args].map((_, i) => ({ localId: `p.${i}`, name: `p${i}`, type: DYN }));
    params.splice(1, 0, { localId: "p.callback", name: "callback", type: DYN });
    iterator?.args.slice(1).forEach((argument, i) => params.push({ localId: `p.iterator.${i}`, name: `iterator${i}`, type: argument.type }));
    params.push({ localId: "p.calleeName", name: "calleeName", type: STRING });
    const callback: IrFunction = {
      name: keyedHelperName(lowerer, "%dyn.class.callback", key), params: [params[0]!], returnType: DYN,
      locals: [{ id: "p.0", name: "receiver", type: DYN, mutable: false }],
      body: [{ kind: "return", value: dynUndefinedExpr(loc), loc }], loc,
    };
    const helper: IrFunction = {
      name: keyedHelperName(lowerer, "%dyn.class.call", key), params, returnType: DYN,
      locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
      body: [{ kind: "return", value: iterator
        ? { ...iterator, args: [varRef("p.0", DYN, loc), ...iterator.args.slice(1).map((argument, i) => varRef(`p.iterator.${i}`, argument.type, loc))] }
        : { ...invoke, calleeNameValue: varRef("p.calleeName", STRING, loc), recv: varRef("p.0", DYN, loc), args: invoke.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)) }, loc }],
      loc,
    };
    if (invoke.method === "toString" && lowerer.classes.has("%Error")) {
      const value = varRef("p.0", DYN, loc);
      helper.body.splice(helper.body.length - 1, 0, { kind: "if", cond: { kind: "dynTest", test: "error", value, type: BOOL, loc }, then: [
        { kind: "return", value: {
          kind: "dynCall", callee: errorToStringMethod(lowerer, { kind: "dynCheck", value, type: { kind: "object", className: "%Error" }, loc }),
          receiver: value, calleeName: invoke.calleeName, calleeNameValue: varRef("p.calleeName", STRING, loc), args: invoke.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc)), type: DYN, loc,
        }, loc },
      ], else_: null, loc });
    }
    const dispatch: Dispatch = { source: invoke, fn: helper, callback, classes: new Set() };
    this.dispatches.set(key, dispatch);
    this.generated.add(helper);
    this.generated.add(callback);
    lowerer.liftedFns.push(helper, callback);
    return { dispatch, created: true };
  }

  /** The value of the static `key` names on a boxed class, for a computed key: undefined when no class in its chain declares
   * it. processWave adds an arm per boxed class. */
  private declaredStaticsByKey(lowerer: Lowerer, loc: SrcLoc): IrFunction {
    if (!this.staticsByKey) {
      const params = [{ localId: "value", name: "value", type: DYN }, { localId: "key", name: "key", type: STRING }];
      this.staticsByKey = { name: "%dyn.class.staticByKey", params, returnType: DYN,
        locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
        body: [{ kind: "return", value: dynUndefinedExpr(loc), loc }], loc };
      lowerer.liftedFns.push(this.staticsByKey);
      this.generated.add(this.staticsByKey);
    }
    return this.staticsByKey;
  }

  /** The LLVM lane: an instance's property by name out of its bag, in one function. */
  private bagRead(lowerer: Lowerer, instance: IrExpr, key: IrExpr, loc: SrcLoc): IrExpr {
    const name = "%dyn.class.bagRead";
    if (!this.namedAccesses.has(name)) {
      const value = varRef("p.0", DYN, loc), params = [{ localId: "p.0", name: "value", type: DYN }, { localId: "p.key", name: "key", type: STRING }];
      const fn: IrFunction = { name, params, returnType: DYN, locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), loc,
        body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.bagGet", args: [{ kind: "call", callee: this.propertyBag!.name, args: [value], type: DYN, loc }, varRef("p.key", STRING, loc), value], type: DYN, loc }, loc }] };
      this.namedAccesses.set(name, fn);
      this.generated.add(fn);
      lowerer.liftedFns.push(fn);
    }
    return { kind: "call", callee: name, args: [instance, key], type: DYN, loc };
  }

  /** The LLVM lane: what a constant-key helper does once no class answers (and the receiver is no plain object), in one function
   * for every name, which takes the name. A large program has a helper per name it reads and one per name it writes, and most of
   * them hold nothing else. */
  private namedAccess(lowerer: Lowerer, bag: IrExpr, access: Extract<IrExpr, { kind: "dynKeyGet" | "libCall" }>, plain: IrExpr | null, loc: SrcLoc): IrExpr {
    const read = access.kind === "dynKeyGet" ? access : null;
    const name = read ? read.key : (access as Extract<IrExpr, { kind: "libCall" }>).args[1]!;
    const id = JSON.stringify([!!read, read?.optional ?? false, bag.kind === "call" && bag.callee]);
    let fn = this.namedAccesses.get(id);
    if (!fn) {
      const key = varRef("p.key", STRING, loc), stored = varRef("p.1", DYN, loc);
      const params = [{ localId: "p.0", name: "value", type: DYN }, { localId: "p.key", name: "key", type: STRING }, ...(read ? [] : [{ localId: "p.1", name: "stored", type: DYN }])];
      fn = { name: keyedHelperName(lowerer, "%dyn.class.named", id), params, returnType: read ? DYN : VOID,
        locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), loc,
        body: read
          ? [{ kind: "return", value: { kind: "ternary", cond: plain!, then: { ...read, key }, else_: { kind: "libCall", fn: "dyn.bagGet", args: [bag, key, varRef("p.0", DYN, loc)], type: DYN, loc }, type: DYN, loc }, loc }]
          : [{ kind: "exprStmt", expr: { ...(access as Extract<IrExpr, { kind: "libCall" }>), args: [bag, key, stored] }, loc }, { kind: "return", value: null, loc }] };
      if (!read) fn.body.unshift(this.instanceBagBranch(fn, (instanceBag) => [
        { kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.bagSet", args: [instanceBag, key, stored, varRef("p.0", DYN, loc)], type: VOID, loc }, loc },
        { kind: "return", value: null, loc },
      ], loc));
      this.namedAccesses.set(id, fn);
      this.generated.add(fn);
      lowerer.liftedFns.push(fn);
    }
    return { kind: "call", callee: fn.name, args: [varRef("p.0", DYN, loc), name, ...(read ? [] : [varRef("p.1", DYN, loc)])], type: fn.returnType, loc };
  }

  /** The LLVM lane: an untyped access that no class arm answered and that reaches a class instance's property bag, which is
   * an object of its own (an instance crosses as its capsule): `if (dyn.isClassInstance(p.0)) { bag = BAG(p.0); if (bag !==
   * p.0) <access(bag)> }`. The access runs on the bag with the instance as the receiver, as a class arm's bag access does
   * (`dyn.bagGet` and `dyn.bagSet` take it), so an accessor the bag's chain holds runs with the instance as `this`: one a
   * decorator helper defined on the class's prototype after the class (esbuild's lowered `accessor` fields, whose storage
   * is a WeakMap the constructor keys with the instance). Before, it ran with the bag as `this`, a different object, and
   * the WeakMap missed it ("Cannot read from private field"). An inline-cache site reads the branch as a capsule branch
   * (ir/js-ic.ts). */
  private instanceBagBranch(fn: IrFunction, access: (bag: IrExpr) => IrStmt[], loc: SrcLoc, test?: IrExpr): IrStmt {
    const local = "receiver.bag";
    if (!fn.locals.some((l) => l.id === local)) fn.locals.push({ id: local, name: "bag", type: DYN, mutable: false });
    const value = varRef("p.0", DYN, loc), bag = varRef(local, DYN, loc);
    const run: IrStmt[] = [
      { kind: "varDecl", localId: local, init: { kind: "call", callee: this.propertyBag!.name, args: [value], type: DYN, loc }, loc },
      { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "dynScalarEq", left: bag, right: value, identity: true, type: BOOL, loc }, type: BOOL, loc },
        then: access(bag), else_: null, loc },
    ];
    return { kind: "if", cond: { kind: "libCall", fn: "dyn.isClassInstance", args: [value], type: BOOL, loc },
      then: test ? [{ kind: "if", cond: test, then: run, else_: null, loc }] : run, else_: null, loc };
  }

  private constructorPropertyBag(lowerer: Lowerer, loc: SrcLoc): IrFunction {
    if (!this.staticPropertyBag) {
      // Native dyn: `if (!isClassValue(value)) return value;` first, so a value that is no class (most untyped reads that
      // reach this) skips the per-class tests.
      const value = varRef("value", DYN, loc);
      const guard: IrStmt[] = [];
      if (nativeDyn()) {
        const stmt: IrStmt = { kind: "if", cond: { kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.isClassValue", args: [value], type: BOOL, loc }, type: BOOL, loc },
          then: [{ kind: "return", value, loc }], else_: null, loc };
        classChainGuards.add(stmt);
        guard.push(stmt);
      }
      this.staticPropertyBag = { name: "%dyn.class.staticProperties", params: [{ localId: "value", name: "value", type: DYN }], returnType: DYN,
        locals: [{ id: "value", name: "value", type: DYN, mutable: false }],
        body: [...guard, { kind: "return", value, loc }], loc };
      lowerer.liftedFns.push(this.staticPropertyBag);
      this.generated.add(this.staticPropertyBag);
    }
    return this.staticPropertyBag;
  }

  /** A base capsule and a derived capsule refer to the same native object.
   * Select its actual layout once, so each member table needs one branch
   * per class rather than one per possible base/derived capsule pair. */
  private normalizeDispatches(lowerer: Lowerer): boolean {
    const entries: { capsule: ClassInfo; children: ClassInfo[] }[] = [];
    for (const name of this.boxed) {
      const capsule = lowerer.classes.get(name);
      if (!capsule || capsule.builtinEmitter || capsule.builtinStream || capsule.builtinError) continue;
      const children: ClassInfo[] = [];
      const visit = (info: ClassInfo): void => {
        for (const child of info.subclasses) {
          if (lowerer.classCanBeConstructed(child)) children.push(child);
          visit(child);
        }
      };
      visit(capsule);
      if (children.length) entries.push({ capsule, children: children.reverse() });
    }
    if (!entries.length && !this.normalization) return false;
    const key = JSON.stringify(entries.map(({ capsule, children }) => [capsule.def.name, children.map((child) => child.def.name)]));
    let changed = key !== this.normalizationKey;
    if (!this.normalization) {
      const loc = this.propertyBag!.loc;
      this.normalization = { name: "%dyn.class.normalize", params: [{ localId: "value", name: "value", type: DYN }], returnType: DYN,
        locals: [{ id: "value", name: "value", type: DYN, mutable: false }], body: [], loc };
      lowerer.liftedFns.push(this.normalization);
      this.generated.add(this.normalization);
      changed = true;
    }
    if (changed) {
      this.normalizationKey = key;
      const loc = this.normalization.loc;
      const value = varRef("value", DYN, loc);
      this.normalization.body = entries.map(({ capsule, children }): IrStmt => {
        const type: IrType = { kind: "object", className: capsule.def.name };
        const receiver: IrExpr = { kind: "dynCheck", value, type, loc };
        return { kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs", args: [value,
          { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc }, then: children.map((child): IrStmt => ({
          kind: "if", cond: { kind: "instanceOf", value: receiver, className: child.def.name, type: BOOL, loc }, then: [{
            kind: "return", value: { kind: "dynFrom", value: { kind: "downcast", value: receiver,
              type: { kind: "object", className: child.def.name }, loc }, type: DYN, loc }, loc,
          }], else_: null, loc,
        })), else_: null, loc };
      });
      // Native dyn holds a class instance as its own struct: every arm answers the value it was given (dynFrom of
      // an object and a downcast are the reference itself). The selection only prunes member tables at compile time,
      // so at run time the normalization is the identity and the dispatchers do not call it.
      if (nativeDyn()) this.normalization.body = [];
      this.normalization.body.push({ kind: "return", value, loc });
    }
    if (nativeDyn()) return changed;
    for (const fn of this.normalizedDispatches()) {
      fn.locals.find((local) => local.id === "p.0")!.mutable = true;
      fn.body.unshift({ kind: "assign", localId: "p.0", value: { kind: "call", callee: this.normalization.name,
        args: [varRef("p.0", DYN, fn.loc)], type: DYN, loc: fn.loc }, loc: fn.loc });
    }
    return changed;
  }

  /** A module recompiled against its program's seed (link/object.ts compileObject({ seed })): the classes the seed
   * gave a property bag (some untyped code in the program writes their expandos) have one here too, though this
   * lowering never lowers that code; their layout is the seed's, so the linked program agrees on it. */
  adoptSeedLayouts(lowerer: Lowerer, bagClasses: readonly string[]): void {
    for (const name of bagClasses) {
      const info = lowerer.classes.get(name);
      if (info) this.ensurePropertyBag(info);
    }
  }

  /** The hidden bag is part of the native object layout, so every capsule
   * shares it and normal class tracing/disposal owns its values. Insert it
   * at the same prefix offset throughout a hierarchy, including classes
   * collected before this untyped crossing was discovered. */
  private ensurePropertyBag(info: ClassInfo): void {
    if (info.fields.has(PROPERTY_BAG)) return;
    let root = info;
    while (root.base && !root.base.def.runtime) root = root.base;
    const index = root.def.fields.length;
    const add = (current: ClassInfo): void => {
      if (!current.fields.has(PROPERTY_BAG)) {
        current.fields.set(PROPERTY_BAG, DYN);
        current.def.fields.splice(index, 0, { name: PROPERTY_BAG, type: DYN });
      }
      current.subclasses.forEach(add);
    };
    add(root);
  }

  /** A capsule retains its static type, while its object may be a subclass.
   * Preorder insertion lets later branches test the most derived layout first. */
  private propertyReceivers(lowerer: Lowerer, streams = false, normalize = true): PropertyReceiver[] {
    const plans: PropertyReceiver[] = [];
    const seen = new Set<string>();
    for (const name of this.boxed) {
      const capsule = lowerer.classes.get(name);
      if (!capsule || (capsule.builtinEmitter || capsule.builtinStream) && !streams || capsule.builtinError) continue;
      const canonical = (normalize || boxedAsItsClass(capsule)) && !capsule.builtinStream && !capsule.builtinEmitter;
      const visit = (info: ClassInfo): void => {
        if ((!canonical || !seen.has(info.def.name)) && (info === capsule || lowerer.classCanBeConstructed(info))) {
          seen.add(info.def.name);
          plans.push({ info, capsule: canonical ? info : capsule, key: canonical ? info.def.name : JSON.stringify([name, info.def.name]) });
        }
        for (const child of info.subclasses) visit(child);
      };
      visit(capsule);
    }
    // A value is boxed under its static type, which may be any boxed ancestor of its class: each canonical arm takes
    // those keys too (the runtime class decides), and leaves its planned subclasses' instances to their own arms, so
    // the arms answer alike in any order.
    const planned = new Map(plans.filter((p) => p.info === p.capsule).map((p) => [p.info.def.name, p] as const));
    for (const plan of planned.values()) {
      if (boxedAsItsClass(plan.info)) continue;
      for (let a = plan.info.base; a; a = a.base) if (this.boxed.has(a.def.name)) (plan.ancestors ??= []).push(a);
      let nearest: PropertyReceiver | undefined;
      for (let a = plan.info.base; a && !nearest; a = a.base) nearest = planned.get(a.def.name);
      if (nearest) (nearest.descendants ??= []).push(plan.info);
    }
    return plans;
  }

  /** One class's arm of a dispatcher as a helper of its own over the dispatcher's arguments (`body` always returns), and
   * the arm calling it, marked as a class arm: a backend dispatches a run of such arms by the receiver's class. */
  /** `helper` named `prefix.<hash of key>` and registered, or the registered helper of the same structure. */
  private sharedClassHelper(lowerer: Lowerer, prefix: string, key: string, helper: Omit<IrFunction, "name">): IrFunction {
    const shape = prefix + JSON.stringify([helper.params, helper.returnType, helper.locals, helper.body],
      (k, v) => k === "loc" ? undefined : typeof v === "bigint" ? `${v}n` : v);
    const known = this.structuralHelpers.get(shape);
    if (known) return known;
    const fn: IrFunction = { ...helper, name: keyedHelperName(lowerer, prefix, key) };
    this.structuralHelpers.set(shape, fn);
    this.generated.add(fn);
    lowerer.liftedFns.push(fn);
    return fn;
  }

  /** A dispatcher's arm for a class whose branch always answers. The first stays inline (a dispatcher with one class gains
   * nothing from a helper and a table, and Babylon.js has thousands); from the second on, every arm, the first included,
   * is a class-arm helper, so a run of them dispatches by the receiver's class. */
  private classArm(lowerer: Lowerer, dispatch: { fn: IrFunction; arms?: number; firstArm?: { stmt: IrStmt; info: ClassInfo; condition: IrExpr; body: IrStmt[] } },
    prefix: string, info: ClassInfo, condition: IrExpr, body: IrStmt[], write: boolean, loc: SrcLoc): IrStmt {
    dispatch.arms = (dispatch.arms ?? 0) + 1;
    if (dispatch.arms === 1) {
      const stmt: IrStmt = { kind: "if", cond: condition, then: body, else_: null, loc };
      dispatch.firstArm = { stmt, info, condition, body };
      return stmt;
    }
    const first = dispatch.firstArm;
    if (first) {
      delete dispatch.firstArm;
      // Found by identity; a dispatcher body rebuilt since keeps its first arm inline (still exact, outside the run).
      const at = dispatch.fn.body.indexOf(first.stmt);
      if (at >= 0) dispatch.fn.body[at] = this.classArmHelper(lowerer, dispatch.fn, prefix, first.info, first.condition, first.body, write, loc);
    }
    return this.classArmHelper(lowerer, dispatch.fn, prefix, info, condition, body, write, loc);
  }

  private classArmHelper(lowerer: Lowerer, dispatcher: IrFunction, prefix: string, info: ClassInfo, condition: IrExpr, body: IrStmt[], write: boolean, loc: SrcLoc): IrStmt {
    const params = dispatcher.params;
    const helper = this.sharedClassHelper(lowerer, prefix, `${dispatcher.name}|${info.def.name}`, {
      params: [...params], returnType: dispatcher.returnType,
      locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), body, loc,
    });
    const call: IrExpr = { kind: "call", callee: helper.name, args: params.map((p) => varRef(p.localId, p.type, loc)), type: helper.returnType, loc };
    return { kind: "if", cond: condition, then: write
      ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }]
      : [{ kind: "return", value: call, loc }], else_: null, loc, classArm: { className: info.def.name, value: "p.0" } };
  }

  private propertyReceiver(plan: PropertyReceiver, loc: SrcLoc): { receiver: IrExpr; condition: IrExpr } {
    const value = varRef("p.0", DYN, loc);
    const type: IrType = { kind: "object", className: plan.capsule.def.name };
    // The arm's condition has settled the class of a value boxed under its own.
    const checked: IrExpr = { kind: "dynCheck", value, type, loc, ...(boxedAsItsClass(plan.capsule) ? { exact: true as const } : {}) };
    const matches: IrExpr = { kind: "libCall", fn: "dyn.typedRefIs", args: [value,
      { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc };
    if (plan.info === plan.capsule) {
      if (!plan.ancestors?.length && !plan.descendants?.length) return { receiver: checked, condition: matches };
      const own: IrType = { kind: "object", className: plan.info.def.name };
      const keyed = (info: ClassInfo): IrExpr => ({ kind: "libCall", fn: "dyn.typedRefIs", args: [value,
        { kind: "strLit", value: typeKey({ kind: "object", className: info.def.name }), type: STRING, loc }], type: BOOL, loc });
      const viaAncestor = (info: ClassInfo): IrExpr => ({ kind: "downcast",
        value: { kind: "dynCheck", value, type: { kind: "object", className: info.def.name }, loc }, type: own, loc });
      // Boxed under its own type, else under an ancestor's (then it is this class only when its runtime class says so).
      let receiver: IrExpr = checked;
      let condition: IrExpr = matches;
      for (const ancestor of [...(plan.ancestors ?? [])].reverse()) {
        const isOwn: IrExpr = { kind: "instanceOf", value: { kind: "dynCheck", value, type: { kind: "object", className: ancestor.def.name }, loc },
          className: plan.info.def.name, type: BOOL, loc };
        condition = { kind: "logical", op: "||", left: condition,
          right: { kind: "ternary", cond: keyed(ancestor), then: isOwn, else_: { kind: "boolLit", value: false, type: BOOL, loc }, type: BOOL, loc }, type: BOOL, loc };
      }
      if (plan.ancestors?.length) {
        const ancestors = plan.ancestors;
        let fallback: IrExpr = viaAncestor(ancestors[ancestors.length - 1]!);
        for (let i = ancestors.length - 2; i >= 0; i--) {
          fallback = { kind: "ternary", cond: keyed(ancestors[i]!), then: viaAncestor(ancestors[i]!), else_: fallback, type: own, loc };
        }
        receiver = { kind: "ternary", cond: matches, then: checked, else_: fallback, type: own, loc };
      }
      for (const sub of plan.descendants ?? []) {
        condition = { kind: "logical", op: "&&", left: condition, right: { kind: "unary", op: "!",
          operand: { kind: "instanceOf", value: receiver, className: sub.def.name, type: BOOL, loc }, type: BOOL, loc }, type: BOOL, loc };
      }
      return { receiver, condition };
    }
    return {
      receiver: { kind: "downcast", value: checked, type: { kind: "object", className: plan.info.def.name }, loc },
      condition: { kind: "ternary", cond: matches, then: { kind: "instanceOf", value: checked,
        className: plan.info.def.name, type: BOOL, loc }, else_: { kind: "boolLit", value: false, type: BOOL, loc }, type: BOOL, loc },
    };
  }

  private reflectPropertyBody(lowerer: Lowerer, dispatch: PropertyDispatch, info: ClassInfo, receiver: IrExpr): IrStmt[] {
    const { name, write } = dispatch;
    const loc = dispatch.fn.loc;
    const actualReceiver = varRef("p.reflectReceiver", DYN, loc);
    const instance = lowerer.coerceToExpected(receiver, DYN);
    const key: IrExpr = { kind: "strLit", value: name, type: STRING, loc };
    const field = info.fields.get(name);
    const member = `${write ? "set" : "get"}:${name}`;
    const accessor = field ? null : findMethodOn(lowerer, info, member);
    const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [instance], type: DYN, loc };
    const fallback: IrExpr = { kind: "libCall", fn: write ? "dyn.reflectSet" : "dyn.reflectGet",
      args: [bag, lowerer.coerceToExpected(key, DYN), ...(write ? [varRef("p.1", DYN, loc)] : []), actualReceiver], type: write ? BOOL : DYN, loc };
    if (accessor && info.decl) {
      const method = classMethodValue(lowerer, info.decl, info, member, loc);
      if (method) {
        const call: IrExpr = { kind: "libCall", fn: "dyn.reflectApply", args: [lowerer.coerceToExpected(method, DYN), actualReceiver,
          { kind: "dynArrLit", elems: write ? [varRef("p.1", DYN, loc)] : [], type: DYN, loc }], type: DYN, loc };
        return [
          { kind: "if", cond: { kind: "libCall", fn: "dyn.hasOwn", args: [bag, key], type: BOOL, loc }, then: [{ kind: "return", value: fallback, loc }], else_: null, loc },
          ...(write ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: { kind: "boolLit", value: true, type: BOOL, loc }, loc }] as IrStmt[] : [{ kind: "return", value: call, loc }] as IrStmt[]),
        ];
      }
    }
    if (write && !field) {
      if (findMethodOn(lowerer, info, `get:${name}`) && !accessor) return [{ kind: "return", value: { kind: "boolLit", value: false, type: BOOL, loc }, loc }];
      return [{ kind: "return", value: fallback, loc }];
    }
    const body = this.propertyBody(lowerer, dispatch, info, receiver);
    if (!write) return transformStmtList(body, { stmt: (statement) => statement, expr: (expression) =>
      expression.kind === "libCall" && expression.fn === "dyn.bagGet"
        ? { ...expression, fn: "dyn.reflectGet", args: [expression.args[0]!, lowerer.coerceToExpected(expression.args[1]!, DYN), actualReceiver] } : expression });
    return [
      { kind: "if", cond: { kind: "dynScalarEq", left: instance, right: actualReceiver, negated: true, type: BOOL, loc }, then: [{ kind: "return", value: {
        // OrdinarySet's last step on a foreign receiver: its own data property updated, or created.
        kind: "libCall", fn: "dyn.reflectSetData", args: [actualReceiver, lowerer.coerceToExpected(key, DYN), varRef("p.1", DYN, loc)], type: BOOL, loc,
      }, loc }], else_: null, loc },
      ...transformStmtList(body, { stmt: (statement) => statement.kind === "return" && !statement.value
        ? { ...statement, value: { kind: "boolLit", value: true, type: BOOL, loc } } : statement, expr: (expression) => expression }),
    ];
  }

  private propertyBody(lowerer: Lowerer, dispatch: PropertyDispatch, info: ClassInfo, receiver: IrExpr, named = false): IrStmt[] {
    const { name, write } = dispatch;
    const loc = dispatch.fn.loc;
    // The instance as an untyped value: on the LLVM lane the helper's own argument, where the receiver is just that unboxed.
    const self = (): IrExpr => llvmLaneTarget() && receiver.kind === "dynCheck" && receiver.exact && receiver.value.kind === "varRef" && receiver.value.localId === "p.0"
      ? receiver.value : lowerer.coerceToExpected(receiver, DYN);
    if (info.builtinStream !== undefined && streamProperty(name)) {
      if (write) return [{ kind: "runtimeFence", code: "SC2020", message: `writing stream property '${name}' through an untyped value is not supported`, loc }];
      return [{ kind: "return", value: lowerer.coerceToExpected({ kind: "libCall", fn: "stream.prop", args: [receiver, { kind: "strLit", value: name, type: STRING, loc }], type: STREAM_BOOL_PROPERTIES.has(name) ? BOOL : F64, loc }, DYN), loc }];
    }
    if ((name === "message" || name === "name") && lowerer.isSubclassOf(info.def.name, "%Error")) return write
      ? [errorPropertyWrite(lowerer, receiver, lowerer.coerceToExpected(varRef("p.1", DYN, loc), STRING), name), { kind: "return", value: null, loc }]
      : [{ kind: "return", value: errorPropertyRead(lowerer, receiver, name), loc }];
    const field = info.fields.get(name);
    const member = `${write ? "set" : "get"}:${name}`;
    const accessor = field ? null : findMethodOn(lowerer, info, member);
    const fence = (): IrStmt[] => [{ kind: "runtimeFence", code: "SC2020", message: `${write ? "writing" : "reading"} '${name}' on this native class through an untyped value is not supported yet`, loc }];
    const getRecord = (id: string) => lowerer.shapes.get(id);
    const getUnion = (id: string) => lowerer.unions.get(id);
    if (!write) {
      if (name === "constructor" && !field && !accessor && info.decl && !info.generic && !info.localClass && !info.classDecorators) {
        this.constructors.set(info.def.name, info);
        const cls = lowerer.coerceToExpected(classValueRef(lowerer, info, info.decl), DYN);
        const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [self()], type: DYN, loc };
        const key: IrExpr = { kind: "strLit", value: name, type: STRING, loc };
        // The bag's OWN entry (an instance-assigned constructor): the bag is a
        // plain object, whose inherited Object.prototype.constructor is not the class's.
        return [{ kind: "return", value: { kind: "ternary", cond: { kind: "libCall", fn: "dyn.hasOwn", args: [bag, key], type: BOOL, loc },
          then: { kind: "libCall", fn: "dyn.bagGet", args: [bag, key, self()], type: DYN, loc }, else_: cls, type: DYN, loc }, loc }];
      }
      if (name === "toString" && findMethodOn(lowerer, info, name)?.declarer.builtinError) {
        return [{ kind: "return", value: errorToStringMethod(lowerer, receiver), loc }];
      }
      // A property the class's construction defines that cannot be written: the slot's copy of the bag's value. A fixed
      // one in the form of a field every instance has from construction (rootDefinedField's arm), so a backend reads it
      // as such; a configurable one while no property of the name has been redefined or deleted anywhere
      // (dyn.definedChanged), else the bag. The receiver is the defining class's, so the subclasses' arms are one helper.
      const defined = !dispatch.reflect && !field && !accessor ? definedFieldSlot(lowerer, info, name) : null;
      if (defined) {
        const owned = (): IrExpr => ({ kind: "dynCheck", value: varRef("p.0", DYN, loc), type: { kind: "object", className: defined.owner }, loc });
        const instance = lowerer.coerceToExpected(owned(), DYN);
        const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [instance], type: DYN, loc };
        const key: IrExpr = { kind: "strLit", value: name, type: STRING, loc };
        if (defined.configurable) return [{ kind: "return", value: { kind: "ternary",
          cond: { kind: "libCall", fn: "dyn.definedChanged", args: [{ kind: "strLit", value: name, type: STRING, loc }], type: BOOL, loc },
          then: { kind: "libCall", fn: "dyn.bagGet", args: [bag, key, instance], type: DYN, loc },
          else_: { kind: "fieldGet", obj: owned(), className: defined.owner, field: defined.slot, type: DYN, loc }, type: DYN, loc }, loc }];
        const present: IrExpr = { kind: "ternary", cond: { kind: "libCall", fn: "dyn.bagDeleted", args: [], type: BOOL, loc },
          then: { kind: "libCall", fn: "dyn.hasOwn", args: [bag, key], type: BOOL, loc }, else_: { kind: "boolLit", value: true, type: BOOL, loc }, type: BOOL, loc };
        return [{ kind: "return", value: { kind: "ternary", cond: present,
          then: { kind: "fieldGet", obj: owned(), className: defined.owner, field: defined.slot, type: DYN, loc },
          else_: { kind: "libCall", fn: "dyn.bagGet", args: [bag, key, instance], type: DYN, loc }, type: DYN, loc }, loc }];
      }
      if (!field && !accessor && info.decl) {
        const declared = findMethodOn(lowerer, info, name);
        // Untyped dispatch considers native classes that may never reach
        // this lookup. Libraries cannot expose fibers or promises through
        // those speculative branches. Direct typed references still reach
        // the ordinary graph-wide async_free diagnostic.
        if (this.asyncFree && (declared?.sig.gen || declared?.sig.async)) {
          return [{ kind: "runtimeFence", code: "SC4005", message: `reading async or generator method '${name}' of ${declared.declarer.def.jsName || declared.declarer.def.name} through an untyped library lookup is not supported`, loc: memberLoc(lowerer, declared.declarer, name, loc) }];
        }
        const generic = findGenericMethodOn(lowerer, info, name);
        // A computed lookup has branches for every visible name. Generic
        // methods need a concrete specialization before they can escape;
        // refuse only if this runtime branch is selected.
        if (generic && (!generic.info.implicitParams || !generic.declarer.decl ||
            lowerer.overrideBelow(info, name) || genericOverrideBelow(lowerer, info, name)) && !erasableGenericMethod(lowerer, info, name, generic)) return fence();
        // An abstract declaration has no runtime slot (JS erases it): this arm's own instances read undefined.
        if (findMethodOn(lowerer, info, name)?.sig.abstract) return [{ kind: "return", value: dynUndefinedExpr(loc), loc }];
        const method = classMethodValue(lowerer, info.decl, info, name, loc);
        if (method && lowerer.dynConvertible(method.type)) {
          // A capsule may have the base ABI even when its native object is
          // a subclass (for example an inherited iterator returning this).
          // Select the method declaration at extraction, before detaching it.
          // One boxed under its own class is not: this arm's instances are exactly the class's.
          const overrides = boxedAsItsClass(info) ? [] : [...lowerer.classes.values()].filter((candidate) =>
            candidate !== info && lowerer.classCanBeConstructed(candidate) && lowerer.isSubclassOf(candidate.def.name, info.def.name) &&
            (candidate.methods.has(name) || candidate.genericMethods?.has(name)));
          overrides.sort((a, b) => lowerer.isSubclassOf(a.def.name, b.def.name) ? -1 : lowerer.isSubclassOf(b.def.name, a.def.name) ? 1 : 0);
          const body: IrStmt[] = [];
          const symbol = symbolMemberKey(lowerer, info, name, loc);
          if (symbol || isClassOwnEnumerableFieldName(name) && !name.startsWith("sym:")) {
            // A class with no prototype data (a generic class's instance, or one that extends it) answers with the method
            // itself: its bag never holds one.
            const prototypeMethod = lowerer.prototypeMethodAccesses.has(name) && classPrototypeData(lowerer, info, loc, receiver) !== null;
            const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name,
              args: [self()], type: DYN, loc };
            const key: IrExpr = symbol ?? { kind: "strLit", value: name, type: STRING, loc };
            // A base whose whole prototype is reflected (`Base.prototype` as a value) holds its own method of this name, which the
            // declaration here overrides: only the instance's own property comes before it.
            let reflectedBase = false;
            for (let base = info.base; base && !prototypeMethod; base = base.base) reflectedBase ||= base.prototypeReflectionReady === true;
            body.push({ kind: "if", cond: { kind: "libCall", fn: symbol ? "dyn.hasOwnComputed" : reflectedBase ? "dyn.hasOwn" : "dyn.hasKey", args: [bag, key], type: BOOL, loc },
              then: [{ kind: "return", value: { kind: "libCall", fn: symbol ? "dyn.reflectGet" : "dyn.bagGet", args: [bag, key, self()], type: DYN, loc }, loc }], else_: null, loc });
            if (prototypeMethod) {
              body.push({ kind: "return", value: dynUndefinedExpr(loc), loc });
              return body;
            }
          }
          for (const candidate of overrides) {
            const selected = classMethodValue(lowerer, info.decl, candidate, name, loc);
            const branch: IrStmt[] = selected && lowerer.dynConvertible(selected.type)
              ? [{ kind: "return", value: { kind: "dynFrom", value: selected, type: DYN, loc }, loc }]
              : fence();
            body.push({ kind: "if", cond: { kind: "instanceOf", value: receiver, className: candidate.def.name, type: BOOL, loc }, then: branch, else_: null, loc });
          }
          body.push({ kind: "return", value: { kind: "dynFrom", value: method, type: DYN, loc }, loc });
          return body;
        }
      }
      if (!field && !accessor) {
        const instance = self();
        const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [instance], type: DYN, loc };
        return [{ kind: "return", value: { kind: "libCall", fn: "dyn.bagGet", args: [bag,
          { kind: "strLit", value: name, type: STRING, loc }, instance], type: DYN, loc }, loc }];
      }
      const type = field ?? accessor!.sig.ret;
      // Native object model: a typed value enters a dyn slot as itself (records, arrays, collections, class
      // instances, functions, host values and unions of them: the emitter's toDynValue holds each by reference), so
      // reading any field through an untyped value is exact; elsewhere only dyn-convertible types cross.
      if (!lowerer.dynConvertible(type)) return fence();
      const value: IrExpr = field
        ? { kind: "fieldGet", obj: receiver, className: info.def.name, field: name, type, loc }
        : accessorCall(lowerer, info.def.name, member, receiver, [], type, loc);
      const boxed = lowerer.coerceToExpected(value, DYN);
      const mutable = (t: IrType): boolean => streamTypedRefEligible(t) ||
        (t.kind === "union" && (getUnion(t.unionId)?.arms.some(mutable) ?? false));
      if (boxed.kind === "dynFrom" && mutable(boxed.value.type)) boxed.liveRef = true;
      if (accessor) {
        const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name,
          args: [self()], type: DYN, loc };
        const key: IrExpr = { kind: "strLit", value: name, type: STRING, loc };
        return [{ kind: "if", cond: ownNonFieldProperty(lowerer, receiver, name, { kind: "libCall", fn: "dyn.hasOwn", args: [bag, key], type: BOOL, loc }, loc),
          then: [{ kind: "return", value: { kind: "libCall", fn: "dyn.bagGet", args: [bag, key, self()], type: DYN, loc }, loc }], else_: null, loc },
          { kind: "return", value: boxed, loc }];
      }
      if (field && info.def.tracksOwnFields) {
        const instance = self();
        const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name, args: [instance], type: DYN, loc };
        const symbol = symbolMemberKey(lowerer, info, name, loc);
        const key: IrExpr = symbol ?? { kind: "strLit", value: name, type: STRING, loc };
        const probe: IrExpr = { kind: "libCall", fn: symbol ? "dyn.hasOwnComputed" : "dyn.hasOwn", args: [bag, key], type: BOOL, loc };
        // A field every instance has from construction (rootDefinedField, fieldsFromConstruction): present unless a delete has run.
        const present: IrExpr = !symbol && (rootDefinedField(lowerer, info.def.name, name) !== null || !!fieldsFromConstruction(lowerer, info.def.name, loc)?.includes(name))
          ? { kind: "ternary", cond: { kind: "libCall", fn: "dyn.bagDeleted", args: [], type: BOOL, loc }, then: probe, else_: { kind: "boolLit", value: true, type: BOOL, loc }, type: BOOL, loc }
          : probe;
        const absent: IrExpr = { kind: "libCall", fn: symbol ? "dyn.reflectGet" : "dyn.bagGet", args: [bag, key, instance], type: DYN, loc };
        return [{ kind: "return", value: { kind: "ternary", cond: present,
          then: boxed, else_: !symbol && named ? this.bagRead(lowerer, instance, key, loc) : absent, type: DYN, loc }, loc }];
      }
      return [{ kind: "return", value: boxed, loc }];
    }
    // An own property named like a prototype METHOD shadows it for later calls. A method observed as a callback (its call sites consult the
    // instance bag) honours the shadow; every other method is dispatched statically, so the write is refused loudly instead of being ignored.
    if (!field && !accessor && !name.startsWith("sym:") && !name.startsWith("%") && findMethodOn(lowerer, info, name) && !isClassCallback(lowerer, info, name)) {
      return [{ kind: "throw", value: {
        kind: "libCall", fn: "error.new", args: [{
          kind: "strLit", value: methodAssignment(name, info.def.jsName ?? info.def.name).join(""), type: STRING, loc,
        }], type: { kind: "object", className: "%TypeError" }, loc,
      }, loc }];
    }
    if (!field && !accessor && isClassOwnEnumerableFieldName(name) && !name.startsWith("sym:") && !findMethodOn(lowerer, info, `get:${name}`)) {
      const bag: IrExpr = { kind: "call", callee: this.propertyBag!.name,
        args: [self()], type: DYN, loc };
      return [{ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.bagSet", args: [bag,
        { kind: "strLit", value: name, type: STRING, loc }, varRef("p.1", DYN, loc), self()], type: VOID, loc }, loc },
      { kind: "return", value: null, loc }];
    }
    if (!field && !accessor) return [{ kind: "throw", value: {
      kind: "libCall", fn: "error.new", args: [{
        kind: "strLit", value: getterAlone(name, info.def.jsName ?? info.def.name), type: STRING, loc,
      }], type: { kind: "object", className: "%TypeError" }, loc,
    }, loc }];
    const type = field ?? accessor!.sig.params[0]!.type;
    const checkable = (t: IrType): boolean => isDynTypedRefType(t) || isUnitType(t) ||
      (t.kind === "union" ? getUnion(t.unionId)?.arms.every(checkable) ?? false : lowerer.canDynCheckToMemo(t));
    // Native object model: a field whose type cannot be rebuilt from data (members with methods, class instances, collections, page
    // values) takes the written value only when it IS that typed value (it entered dyn by reference); anything else is the catchable
    // TypeError, never a copy. Types that do convert from data keep their checked conversion.
    const byReference = !checkable(type) && nativeDyn() && lowerer.dynConvertible(type);
    if (!checkable(type) && !byReference) return fence();
    const value: IrExpr = byReference ? { kind: "dynCheck", value: varRef("p.1", DYN, loc), refOnly: true, type, loc }
      : lowerer.coerceToExpected(varRef("p.1", DYN, loc), type);
    if (!typeEquals(value.type, type)) return fence();
    const store: IrStmt = field
      ? { kind: "fieldSet", obj: receiver, className: info.def.name, field: name, value, loc }
      : { kind: "exprStmt", expr: accessorCall(lowerer, info.def.name, member, receiver, [value], VOID, loc), loc };
    return [store, { kind: "return", value: null, loc }];
  }

  private methodBody(lowerer: Lowerer, dispatch: Dispatch, info: ClassInfo, receiver: IrExpr): IrStmt[] {
    const { method, loc } = dispatch.source;
    const fence = (): IrStmt[] => [{ kind: "runtimeFence", code: "SC2020", message: `calling '${method}' on this native class through an untyped value is not supported yet`, loc }];
    if (info.builtinStream || emitterRooted(lowerer, info) && EMITTER_METHODS.has(method) && !findMethodOn(lowerer, info, method)) {
      const incoming = dispatch.source.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc));
      const registering = ["on", "addListener", "once", "prependListener", "prependOnceListener"].includes(method);
      const removing = method === "off" || method === "removeListener";
      const ret = (value: IrExpr): IrStmt[] => [{ kind: "return", value: lowerer.coerceToExpected(value, DYN), loc }];
      if (method === "emit") {
        if (!incoming.length) return fence();
        return ret({ kind: "libCall", fn: "emitter.emitFlex", args: [receiver,
          lowerer.coerceToExpected(incoming[0]!, STRING), ...incoming.slice(1)], type: BOOL, loc });
      }
      if (registering || removing) {
        if (incoming.length < 2) return fence();
        const event = lowerer.coerceToExpected(incoming[0]!, STRING);
        const cb = incoming[1]!;
        return [{ kind: "exprStmt", expr: { kind: "libCall", fn: "emitter.checkListener", args: [cb], type: VOID, loc }, loc }, ...ret({ kind: "libCall", fn: registering ? info.builtinStream ? "stream.onDyn" : "emitter.onFlex" : "emitter.offDyn", args: [receiver, event, cb, ...(registering ? [
          { kind: "boolLit" as const, value: method === "once" || method === "prependOnceListener", type: BOOL, loc },
          { kind: "boolLit" as const, value: method.startsWith("prepend"), type: BOOL, loc },
        ] : [])], type: receiver.type, loc })];
      }
      if (method === "read") return ret({ kind: "libCall", fn: "readable.readDyn", args: [receiver, incoming[0] ?? dynUndefinedExpr(loc)], type: DYN, loc });
      if (method === "pause" || method === "resume" || method === "isPaused") return ret({ kind: "libCall", fn: method === "pause" ? "readable.pause" : method === "resume" ? "readable.resume" : "readable.isPaused", args: [receiver], type: method === "isPaused" ? BOOL : receiver.type, loc });
      if (method === "destroy" && (!incoming.length || incoming[0]?.kind === "unitLit")) return ret({ kind: "libCall", fn: "stream.destroy", args: [receiver], type: receiver.type, loc });
      return fence();
    }
    const methodInfo = findMethodOn(lowerer, info, method);
    if (this.asyncFree && (methodInfo?.sig.gen || methodInfo?.sig.async)) {
      return [{ kind: "runtimeFence", code: "SC4005", message: `calling async or generator method '${method}' of ${methodInfo.declarer.def.jsName || methodInfo.declarer.def.name} through an untyped library value is not supported`, loc: memberLoc(lowerer, methodInfo.declarer, method, loc) }];
    }
    if (methodInfo?.declarer.builtinError && method === "toString") {
      return [{ kind: "return", value: { kind: "dynFrom", value: errorToStringCall(lowerer, receiver), type: DYN, loc }, loc }];
    }
    const generic = methodInfo ? null : findGenericMethodOn(lowerer, info, method);
    let params: ParamShape[];
    let result: IrType;
    let callee: string;
    let virtual = false;
    let owner: ClassInfo;
    if (methodInfo) {
      owner = methodInfo.declarer;
      params = methodInfo.sig.params;
      result = methodInfo.sig.ret;
      callee = `%${owner.def.name}.${method}`;
      virtual = lowerer.overrideBelow(owner, method) || methodInfo.sig.abstract === true;
    } else if (generic?.info.implicitParams && generic.declarer.decl &&
        !lowerer.overrideBelow(info, method) && !genericOverrideBelow(lowerer, info, method)) {
      owner = generic.declarer;
      // A failed eager specialization leaves a signature in the instance
      // cache, but no body. Later dispatch arities must retain the fence
      // instead of turning that cached signature into an unresolved call.
      const instance = implicitDefaultInstance(lowerer, generic.declarer.decl, generic.info);
      if (!lowerer.implicitFns.some((fn) => fn.name === instance.name)) return fence();
      params = instance.params;
      result = instance.returnType;
      callee = instance.name;
    } else if (generic && erasableGenericMethod(lowerer, info, method, generic)) {
      // Explicit type parameters: the erased instance (each parameter at its constraint, or checked-dynamic).
      const instance = erasedGenericInstance(lowerer, generic.declarer.decl!, generic.info);
      if (!instance) return fence();
      owner = generic.declarer;
      params = instance.params;
      result = instance.returnType;
      callee = instance.name;
    } else return fence();
    const incoming = dispatch.source.args.map((_, i) => varRef(`p.${i + 1}`, DYN, loc));
    const args: IrExpr[] = [];
    let index = 0;
    for (const param of params) {
      if ((param.mode === "dynRest" || param.mode === "arguments") && param.type.kind === "dyn") {
        args.push({ kind: "dynArrLit", elems: param.mode === "arguments" ? incoming : incoming.slice(index), type: DYN, loc });
        index = incoming.length;
        continue;
      }
      if (param.mode === "rest" && param.type.kind === "array") {
        const element = param.type.elem;
        const elems = incoming.slice(index).map((value) => lowerer.coerceToExpected(value, element));
        if (elems.some((value) => !typeEquals(value.type, element))) return fence();
        args.push({ kind: "arrayLit", elems, type: param.type, loc });
        index = incoming.length;
        continue;
      }
      if (param.mode !== "required" && param.mode !== "omittable") return fence();
      const value = incoming[index++] ?? param.callDefault ?? dynUndefinedExpr(loc);
      const converted = lowerer.coerceToExpected(value, param.type);
      if (!typeEquals(converted.type, param.type)) return fence();
      args.push(converted);
    }
    const call: IrExpr = virtual
      ? { kind: "virtualCall", className: owner.def.name, method, args: [upcastTo(lowerer, receiver, owner.def.name), ...args], type: result, loc }
      : { kind: "call", callee, args: [upcastTo(lowerer, receiver, owner.def.name), ...args], type: result, loc };
    let body: IrStmt[];
    if (result.kind === "void") body = [
      { kind: "exprStmt", expr: call, loc },
      { kind: "return", value: dynUndefinedExpr(loc), loc },
    ];
    else {
      const boxed = lowerer.coerceToExpected(call, DYN);
      if (boxed.type.kind !== "dyn") return fence();
      body = [{ kind: "return", value: boxed, loc }];
    }
    if (methodInfo) {
      if (virtual) lowerer.noteVirtualEdge(owner, method);
      else lowerer.noteEdge(callee);
    }
    if (isClassCallback(lowerer, info, method)) {
      const descriptor = varRef("p.callback", DYN, loc);
      body.unshift({ kind: "if", cond: { kind: "dynTest", test: "undefined", negated: true, value: descriptor, type: BOOL, loc }, then: [
        { kind: "return", value: { kind: "dynCall", callee: { kind: "dynKeyGet", value: descriptor,
          key: { kind: "strLit", value: "value", type: STRING, loc }, type: DYN, loc }, receiver: varRef("p.0", DYN, loc),
          args: incoming, calleeName: dispatch.source.calleeName, calleeNameValue: varRef("p.calleeName", STRING, loc), type: DYN, loc }, loc },
      ], else_: null, loc });
    }
    return body;
  }
}

/** The span of `name`'s declaration in `declarer` (a method, accessor or field), else of the class, else `fallback`: a fence
 * in a synthesized dispatcher, whose own span is the dispatcher's (the entry file's first byte), names the member it
 * refuses. Distinct members keep distinct spans, so the fence receipt (keyed by span and code) lists each one. */
function memberLoc(lowerer: Lowerer, declarer: ClassInfo, name: string, fallback: SrcLoc): SrcLoc {
  const decl = declarer.decl;
  if (!decl) return fallback;
  const member = decl.members.find((m) => m.name !== undefined
    && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name) || ts.isPrivateIdentifier(m.name)) && m.name.text === name);
  // A declaration's span: the same whichever site builds the (shared) helper, so it outlives the helper's settling.
  const loc = locOf(member ?? decl);
  lowerer.declarationSpans.add(loc);
  return loc;
}
