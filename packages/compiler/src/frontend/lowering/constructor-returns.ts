// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/** Constructors that `return` a value (upstream 11c97074e2).
 *
 * JavaScript's `new C()` answers the constructor's returned value when it
 * is an object (functions included) and the constructed `this` otherwise.
 * A primitive or bare return therefore keeps the ordinary lowering, which
 * evaluates the operand and drops it.
 *
 * A return whose value is an instance of the constructor's own class keeps
 * the class representation (`if (Single.instance) return
 * Single.instance;`). The return stores that instance in a per-class
 * result slot and every construction of the class takes it from there. Any
 * other object has no representation as a `C` instance and refuses at the
 * return statement in TypeScript.
 *
 * Other objects refuse, deferred to run time in JavaScript like other
 * statement fences. A JavaScript value that is an object only at run time
 * (`any`) is tested when it returns: a primitive answers the constructed
 * instance, an instance of the class takes the result slot, and any other
 * object refuses. So is a JavaScript value the compiler holds dynamically
 * even where the checker infers an object type (a JSDoc `@return {C}`).
 *
 * `return this.m(...)`, where every `m` an instance can run answers `this`
 * on every path (`return this.set(r, g, b)`), is a bare return: it keeps
 * the ordinary lowering.
 *
 * `super()` from a subclass refuses: Node would rebind the subclass's
 * `this` to the returned instance. */
import * as ts from "../ts7/adapter.js";
import { varRef } from "../../ir/build.js";
import { BOOL, DYN, type IrExpr, type IrGlobal, type IrStmt, type IrType, STRING, UNDEFINED_T, typeKey } from "../../ir/ir.js";
import { unsupportedDiag } from "../../diagnostics/diagnostic.js";
import { isJsSourceFile, locOf } from "../program.js";
import type { ClassInfo } from "./lower-classes.js";
import type { Lowerer } from "./lowerer.js";

type ReturnKind = "instance" | "object" | "mixed";

export interface ConstructorReturnPlan {
  /** Returns whose value may be an object, by kind. Primitive and `this`
   * returns are absent: they keep the ordinary lowering. */
  returns: Map<ts.ReturnStatement, ReturnKind>;
  /** The result slot (`C | undefined`), present when some return yields an
   * instance of the class itself. */
  slot: IrGlobal | null;
  /** JavaScript: the slot for a returned object that is no instance of the class (dyn) and its set flag. Present
   * when some return may yield one; every construction of the class then answers dyn (constructedValue). */
  foreign: { value: IrGlobal; set: IrGlobal } | null;
}

const PRIMITIVE_FLAGS = ts.TypeFlags.Primitive | ts.TypeFlags.EnumLike | ts.TypeFlags.Void | ts.TypeFlags.Never;

/** Types whose values may be primitives or objects: open types, type
 * variables and intersections (a branded `string & { tag }` is a string). */
const OPEN_FLAGS = ts.TypeFlags.AnyOrUnknown | ts.TypeFlags.InstantiableNonPrimitive | ts.TypeFlags.Intersection;

function unparenthesized(node: ts.Expression): ts.Expression {
  let e = node;
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  return e;
}

/** Whether a value of this checker type can be an object. */
function objectness(type: ts.Type): "never" | "always" | "maybe" {
  const parts = type.isUnionType() ? ts.constituentTypes(type) : [type];
  let primitive = false;
  let object = false;
  for (const part of parts) {
    if ((part.flags & OPEN_FLAGS) !== 0) return "maybe";
    if ((part.flags & PRIMITIVE_FLAGS) !== 0) primitive = true;
    else object = true;
  }
  if (!object) return "never";
  return primitive ? "maybe" : "always";
}

/** The constructor's own `return <expr>` statements: nested functions,
 * arrows and classes have their own returns. */
function ownValueReturns(ctor: ts.ConstructorDeclaration): ts.ReturnStatement[] {
  const out: ts.ReturnStatement[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) || ts.isClassLikeDeclaration(node)) return;
    if (ts.isReturnStatement(node) && node.expression !== undefined) out.push(node);
    ts.forEachChild(node, visit);
  };
  if (ctor.body) ts.forEachChild(ctor.body, visit);
  return out;
}

/** A return inside a `try` with a `finally` block: the finally block runs
 * after the result is stored and may throw past it. */
/** Every method `name` that `this.name(...)` or `super.name(...)` can run in an object a constructor of `info` builds: the one
 * its class has or inherits, and each subclass's own. Null where one is no plain method, or unknown. */
function methodsRun(info: ClassInfo, name: string): ts.MethodDeclaration[] | null {
  const found: ts.MethodDeclaration[] = [];
  const own = (c: ClassInfo): boolean | null => {
    if (c.decl === null) return null;
    const members = c.decl.members.filter((m) => m.name !== undefined && ts.isIdentifier(m.name) && m.name.text === name &&
      !(ts.canHaveModifiers(m) && (ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword) ?? false)));
    for (const m of members) {
      if (!ts.isMethodDeclaration(m) || m.asteriskToken !== undefined || (ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.AsyncKeyword) ?? false)) return null;
      if (m.body !== undefined) found.push(m);
    }
    return members.length > 0;
  };
  const below = (c: ClassInfo): boolean => c.subclasses.every((sub) => own(sub) !== null && below(sub));
  if (!below(info)) return null;
  for (let c: ClassInfo | null = info; c !== null; c = c.base) {
    const has = own(c);
    if (has === null) return null;
    if (has) break;
  }
  return found.length > 0 ? found : null;
}

/** `this.m(...)` where every `m` it can run answers `this` (or undefined) on every path: each return is bare, `this`, or such a
 * call in turn, of `this` or `super`. A constructor returning it answers the constructed instance, as a bare return would. */
function answersThis(info: ClassInfo, value: ts.Expression, asked = new Set<ts.MethodDeclaration>()): boolean {
  if (value.kind === ts.SyntaxKind.ThisKeyword) return true;
  if (!ts.isCallExpression(value) || !ts.isPropertyAccessExpression(value.expression) ||
      value.expression.questionDotToken !== undefined ||
      value.expression.expression.kind !== ts.SyntaxKind.ThisKeyword && value.expression.expression.kind !== ts.SyntaxKind.SuperKeyword ||
      !ts.isIdentifier(value.expression.name)) return false;
  const methods = methodsRun(info, value.expression.name.text);
  return methods !== null && methods.every((method) => {
    if (asked.has(method)) return true;
    asked.add(method);
    let ok = true;
    const visit = (node: ts.Node): void => {
      if (!ok || ts.isFunctionLike(node) || ts.isClassLikeDeclaration(node)) return;
      if (ts.isReturnStatement(node) && node.expression !== undefined && !answersThis(info, unparenthesized(node.expression), asked)) ok = false;
      ts.forEachChild(node, visit);
    };
    ts.forEachChild(method.body!, visit);
    return ok;
  });
}

function insideFinallyTry(node: ts.Node, ctor: ts.ConstructorDeclaration): boolean {
  for (let p = node.parent; p !== undefined && p !== ctor; p = p.parent) {
    if (ts.isTryStatement(p) && p.finallyBlock !== undefined &&
        !(node.pos >= p.finallyBlock.pos && node.end <= p.finallyBlock.end)) return true;
  }
  return false;
}

function instanceType(info: ClassInfo): IrType {
  return { kind: "object", className: info.def.name };
}

function isInstanceOf(lowerer: Lowerer, info: ClassInfo, type: IrType | null): boolean {
  if (type === null) return false;
  if (type.kind === "object") return type.className === info.def.name;
  if (type.kind !== "union") return false;
  const arms = lowerer.unions.get(type.unionId)?.arms ?? [];
  return arms.length === 2 &&
    arms.some((arm) => arm.kind === "object" && arm.className === info.def.name) &&
    arms.some((arm) => arm.kind === "undefinedT");
}

export function constructorReturnPlan(lowerer: Lowerer, info: ClassInfo): ConstructorReturnPlan | null {
  const known = lowerer.constructorReturnPlans.get(info.def.name);
  if (known !== undefined) return known;
  const ctor = info.ctor;
  let plan: ConstructorReturnPlan | null = null;
  if (ctor?.body !== undefined && info.decl !== null) {
    const returns = new Map<ts.ReturnStatement, ReturnKind>();
    for (const stmt of ownValueReturns(ctor)) {
      const value = unparenthesized(stmt.expression!);
      if (value.kind === ts.SyntaxKind.ThisKeyword) continue;
      // `return this.set(r, g, b)` where set answers `this`: the ordinary
      // lowering (evaluate, drop, answer the instance) is exact.
      if (answersThis(info, value)) continue;
      const type = lowerer.typeOf(value);
      const shape = objectness(type);
      if (shape === "never") continue;
      // Local classes construct through their own environment, which has
      // no result slot.
      let mapped: IrType | null = null;
      try { mapped = lowerer.mapTypeOf(type); } catch { mapped = null; }
      const instance = info.localClass === undefined && !insideFinallyTry(stmt, ctor) && isInstanceOf(lowerer, info, mapped);
      // A JavaScript value the compiler holds dynamically (a JSDoc-typed
      // `@return {C}` method result) is tested when it returns, whatever
      // the checker infers: it may be the instance itself.
      const runtimeTyped = mapped?.kind === "dyn" && isJsSourceFile(ctor.getSourceFile());
      // In JavaScript an object return of another type is tested at run time too: `new` can answer it (foreign).
      const foreignOk = info.localClass === undefined && isJsSourceFile(ctor.getSourceFile()) && !insideFinallyTry(stmt, ctor);
      returns.set(stmt, instance ? "instance" : shape === "always" && !runtimeTyped && !foreignOk ? "object" : "mixed");
    }
    if (returns.size > 0) {
      let slot: IrGlobal | null = null;
      // A JavaScript value typed only at run time may hold an instance of
      // the class too (`if (C.instance) return C.instance;`).
      const runtimeInstance = info.localClass === undefined && isJsSourceFile(ctor.getSourceFile()) &&
        [...returns].some(([stmt, kind]) => kind === "mixed" && !insideFinallyTry(stmt, ctor));
      if ([...returns.values()].includes("instance") || runtimeInstance) {
        slot = {
          id: `%g.${info.def.name}.%constructorResult`,
          name: `${info.def.name}.%constructorResult`,
          type: lowerer.withUndefinedArm(instanceType(info)),
          mutable: true,
        };
        lowerer.globalsList.push(slot);
      }
      let foreign: ConstructorReturnPlan["foreign"] = null;
      if (runtimeInstance) {
        foreign = {
          value: { id: `%g.${info.def.name}.%constructorForeign`, name: `${info.def.name}.%constructorForeign`, type: DYN, mutable: true },
          set: { id: `%g.${info.def.name}.%constructorForeignSet`, name: `${info.def.name}.%constructorForeignSet`, type: BOOL, mutable: true },
        };
        lowerer.globalsList.push(foreign.value, foreign.set);
      }
      plan = { returns, slot, foreign };
    }
  }
  lowerer.constructorReturnPlans.set(info.def.name, plan);
  return plan;
}

/** `return <expr>` inside a class constructor whose value may be an
 * object. Null when the statement keeps the ordinary lowering. */
export function lowerConstructorReturn(lowerer: Lowerer, stmt: ts.ReturnStatement): IrStmt | null {
  const info = lowerer.currentClass;
  if (info === null || info.ctor === null || stmt.expression === undefined) return null;
  let fn: ts.Node | undefined = stmt.parent;
  while (fn !== undefined && !ts.isFunctionLike(fn) && !ts.isClassLikeDeclaration(fn)) fn = fn.parent;
  if (fn !== info.ctor) return null;
  const plan = constructorReturnPlan(lowerer, info);
  const kind = plan?.returns.get(stmt);
  if (!plan || kind === undefined) return null;
  const loc = locOf(stmt);
  if (kind === "instance") {
    const value = lowerer.coerceInto(stmt.expression, lowerer.lowerExpr(stmt.expression), plan.slot!.type);
    return {
      kind: "block",
      body: [
        { kind: "assign", localId: plan.slot!.id, value, loc },
        { kind: "return", value: null, loc },
      ],
      loc,
    };
  }
  const display = info.def.name.replace(/^%(m\d+\.)?/, "");
  const feature = `returning an object other than an instance of the class from a constructor (Node's 'new ${display}()' answers the returned object, which has no representation as a '${display}' instance)`;
  if (kind === "object" || !isJsSourceFile(stmt.getSourceFile())) lowerer.unsupported("SC1090", stmt, feature);
  // A JavaScript value that is an object only sometimes: a primitive
  // still answers the constructed instance, an object refuses.
  const value = lowerer.coerceToExpected(lowerer.lowerExpr(stmt.expression), DYN);
  if (value.type.kind !== "dyn") lowerer.unsupported("SC1090", stmt, feature);
  const held = lowerer.declareHiddenLocal("%returned", DYN);
  const read = varRef(held.id, DYN, loc);
  const typeOf: IrExpr = { kind: "libCall", fn: "dyn.typeof", args: [read], type: STRING, loc };
  const typeIs = (name: string): IrExpr => ({
    kind: "strEq", negated: false, left: typeOf, right: { kind: "strLit", value: name, type: STRING, loc }, type: BOOL, loc,
  });
  const slot = plan.slot;
  // A foreign object (no instance of the class): `new` answers it (the foreign slot, which constructedValue reads).
  const foreign = plan.foreign !== null && slot !== null && !insideFinallyTry(stmt, info.ctor) ? plan.foreign : null;
  const diag = unsupportedDiag("SC1090", loc, feature);
  if (foreign === null) lowerer.runtimeFences.push(diag);
  const line = ts.getLineAndCharacterOfPosition(stmt.getSourceFile(), loc.start).line + 1;
  const adopt: IrStmt[] = slot !== null && !insideFinallyTry(stmt, info.ctor) ? [{
    kind: "if",
    cond: { kind: "libCall", fn: "dyn.typedRefIs", args: [read, { kind: "strLit", value: typeKey(instanceType(info)), type: STRING, loc }], type: BOOL, loc },
    then: [
      { kind: "assign", localId: slot.id, value: lowerer.coerceToExpected(lowerer.coerceToExpected(read, instanceType(info)), slot.type), loc },
      { kind: "return", value: null, loc },
    ],
    else_: null,
    loc,
  }] : [];
  return {
    kind: "block",
    body: [
      { kind: "varDecl", localId: held.id, init: value, loc },
      {
        kind: "if",
        // null answers "object" and is falsy; every object is truthy.
        cond: {
          kind: "logical", op: "||", left: typeIs("function"),
          right: { kind: "logical", op: "&&", left: typeIs("object"), right: lowerer.ensureBool(read, stmt.expression), type: BOOL, loc },
          type: BOOL, loc,
        },
        then: [...adopt, ...(foreign !== null ? [
          { kind: "assign", localId: foreign.value.id, value: read, loc } as IrStmt,
          { kind: "assign", localId: foreign.set.id, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc } as IrStmt,
          { kind: "return", value: null, loc } as IrStmt,
        ] : [{ kind: "runtimeFence", code: diag.code, message: `${diag.message} [${diag.code} at ${loc.file}:${line}]`, loc } as IrStmt])],
        else_: null,
        loc,
      },
      { kind: "return", value: null, loc },
    ],
    loc,
  };
}

/** The value of a construction of exactly class `C`: the constructed
 * instance, or the instance the constructor returned. Unchanged for
 * classes without a result slot. The slot is read and cleared by a
 * per-class helper, so every construction site shares one protocol. */
export function constructedValue(lowerer: Lowerer, info: ClassInfo, constructed: IrExpr): IrExpr {
  const plan = constructorReturnPlan(lowerer, info);
  const slot = plan?.slot;
  if (!slot) return constructed;
  const foreign = plan!.foreign;
  if (foreign === null) return constructedInstance(lowerer, info, slot, constructed);
  // The constructor may have returned an object that is no instance of the class: `new` answers it, so every
  // construction of the class is dyn.
  const loc = constructed.loc;
  const name = `%${info.def.name}.%constructedAny`;
  if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
    const type = instanceType(info);
    const instance = { id: "instance.0", name: "instance", type, mutable: false };
    const returned = { id: "returned.0", name: "returned", type: DYN, mutable: false };
    const undef: IrExpr = { kind: "dynFrom", value: { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, type: DYN, loc };
    lowerer.liftedFns.push({
      name,
      params: [{ localId: instance.id, name: instance.name, type }],
      returnType: DYN,
      locals: [instance, returned],
      body: [
        {
          kind: "if", cond: varRef(foreign.set.id, BOOL, loc),
          then: [
            { kind: "varDecl", localId: returned.id, init: varRef(foreign.value.id, DYN, loc), loc },
            { kind: "assign", localId: foreign.set.id, value: { kind: "boolLit", value: false, type: BOOL, loc }, loc },
            { kind: "assign", localId: foreign.value.id, value: undef, loc },
            { kind: "return", value: varRef(returned.id, DYN, loc), loc },
          ],
          else_: null, loc,
        },
        { kind: "return", value: lowerer.coerceToExpected(constructedInstance(lowerer, info, slot, varRef(instance.id, type, loc)), DYN), loc },
      ],
      loc,
    });
  }
  return { kind: "call", callee: name, args: [constructed], type: DYN, loc };
}

/** The constructed instance, or the instance of the class its constructor returned (the result slot). */
function constructedInstance(lowerer: Lowerer, info: ClassInfo, slot: IrGlobal, constructed: IrExpr): IrExpr {
  const loc = constructed.loc;
  const type = instanceType(info);
  const name = `%${info.def.name}.%constructed`;
  if (!lowerer.liftedFns.some((fn) => fn.name === name)) {
    const instance = { id: "instance.0", name: "instance", type, mutable: false };
    const returned = { id: "returned.0", name: "returned", type: slot.type, mutable: false };
    lowerer.liftedFns.push({
      name,
      params: [{ localId: instance.id, name: instance.name, type }],
      returnType: type,
      locals: [instance, returned],
      body: [
        { kind: "varDecl", localId: returned.id, init: varRef(slot.id, slot.type, loc), loc },
        { kind: "assign", localId: slot.id, value: lowerer.wrappedUndefined(slot.type, loc)!, loc },
        {
          kind: "return",
          value: { kind: "orDefault", left: varRef(returned.id, slot.type, loc), right: varRef(instance.id, type, loc), type, loc },
          loc,
        },
      ],
      loc,
    });
  }
  return { kind: "call", callee: name, args: [constructed], type, loc };
}

/** A construction through a class value whose static class is `info`: the
 * value holds `info` itself or a descendant. Descendants of a class with a
 * result slot refuse at their `super()`, so only `info`'s own slot can
 * apply; a descendant with its own slot has no static home here. */
export function constructedFromValue(lowerer: Lowerer, info: ClassInfo, constructed: IrExpr, blame: ts.Node): IrExpr {
  const pending = [...info.subclasses];
  while (pending.length > 0) {
    const sub = pending.pop()!;
    pending.push(...sub.subclasses);
    if (constructorReturnPlan(lowerer, sub)?.slot) {
      const display = sub.def.name.replace(/^%(m\d+\.)?/, "");
      lowerer.unsupported("SC1090", blame,
        `constructing through a class value that may hold '${display}', whose constructor can return an existing instance`);
    }
  }
  return constructedValue(lowerer, info, constructed);
}

/** `super()` into a class with a result slot: Node rebinds the subclass's
 * `this` to the returned instance, which has no representation. */
export function refuseSuperIntoResultSlot(lowerer: Lowerer, base: ClassInfo, blame: ts.Node): void {
  if (!constructorReturnPlan(lowerer, base)?.slot) return;
  const display = base.def.name.replace(/^%(m\d+\.)?/, "");
  lowerer.unsupported("SC1090", blame,
    `extending a class whose constructor can return an existing instance ('super()' would rebind 'this' to the instance '${display}' returns)`);
}
