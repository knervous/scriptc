import * as ts from "../ts7/adapter.js";
import { DYN, isUnitType, typeEquals, type IrExpr, type IrFunction, type IrParam, type IrStmt, type IrType } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { tsUntyped } from "../browser-target.js";
import { isJsSourceFile, locOf } from "../program.js";
import type { ClassMethodSignature } from "./lower-classes.js";
import type { ParamShape } from "./lower-calls.js";
import type { Lowerer } from "./lowerer.js";
import { checkedDowncast } from "./shared-type-params.js";
import { untypedVariablesOf } from "./untyped-slots.js";

/* experimentalTsUntyped: overrides whose types differ from the method they override.
 *
 * TypeScript lets `run(editor: Editor, args: Options): void` override `run(editor: Editor, args: unknown): void | Promise<void>`.
 * A vtable slot has one calling convention, so the override keeps the base's: a parameter converts to the override's own type
 * where the body starts, a result where it returns, and a call through the subclass takes its result back to the narrower type.
 * Where the override takes more than the base can pass (a wider parameter, another parameter, a result over `void`), the base's
 * slot is untyped from the start. An async method on either side runs its body in a function of its own. */

interface Needs { wider: Set<number>; arity: number; value: boolean }
const needs = new WeakMap<ts.Node, Needs>();
const asyncOverrides = new WeakSet<ts.Node>();

const isAsync = (m: ts.MethodDeclaration): boolean => m.modifiers?.some((x) => x.kind === ts.SyntaxKind.AsyncKeyword) === true;

function returnsValue(m: ts.MethodDeclaration): boolean {
  if (m.type) return m.type.kind !== ts.SyntaxKind.VoidKeyword;
  if (isAsync(m) || m.asteriskToken) return true;
  let found = false;
  const scan = (n: ts.Node): void => {
    if (found || n !== m && ts.isFunctionLike(n)) return;
    if (ts.isReturnStatement(n) && n.expression) found = true;
    else n.forEachChild(scan);
  };
  scan(m);
  return found;
}

/** Records what `member` asks of the method `base` it overrides. Called for every pair before any signature is mapped. */
export function noteOverride(lowerer: Lowerer, member: ts.MethodDeclaration, base: ts.MethodDeclaration): void {
  if (!tsUntyped() || isJsSourceFile(member.getSourceFile()) || isJsSourceFile(base.getSourceFile()) || member.typeParameters || base.typeParameters) return;
  if (isAsync(member) || isAsync(base)) for (const m of [member, base]) if (isAsync(m) && !m.asteriskToken) asyncOverrides.add(m);
  const own = member.parameters, theirs = base.parameters, need = needs.get(base) ?? { wider: new Set<number>(), arity: 0, value: false };
  if (!theirs.some((p) => p.dotDotDotToken) && !own.some((p) => p.dotDotDotToken)) need.arity = Math.max(need.arity, own.length);
  for (let i = 0; i < Math.min(own.length, theirs.length); i++) {
    const p = own[i]!, q = theirs[i]!;
    if (p.dotDotDotToken || q.dotDotDotToken) break;
    if (need.wider.has(i) || (p.questionToken || p.initializer ? q.questionToken || q.initializer : true) && p.type?.getText() === q.type?.getText() && p.type) continue;
    if (!lowerer.checker.isTypeAssignableTo(lowerer.typeOf(p), lowerer.typeOf(q))) need.wider.add(i);
  }
  if (!returnsValue(base) && returnsValue(member)) need.value = true;
  needs.set(base, need);
}

/** An async method that overrides or is overridden: its slot holds an ordinary function that starts the body. */
export const entersAsync = (member: ts.Node): boolean => asyncOverrides.has(member);

/** The base method's own slots, untyped where an override needs more than its types. Answers the result type. */
export function widenForOverrides(member: ts.MethodDeclaration, shapes: ParamShape[], ret: IrType): IrType {
  const need = needs.get(member);
  if (!need) return ret;
  for (const i of need.wider) {
    const own = shapes[i];
    if (own && own.type.kind !== "dyn" && (own.mode === "required" || own.mode === "omittable")) shapes[i] = { type: DYN, mode: own.mode, own };
  }
  while (shapes.length < need.arity) shapes.push({ type: DYN, mode: "omittable" });
  return need.value && ret.kind === "void" ? DYN : ret;
}

/** Gives an override the calling convention of `base`. Answers the result type, or null when it can't take it. */
export function takeBaseAbi(lowerer: Lowerer, shapes: ParamShape[], ret: IrType, base: ClassMethodSignature): IrType | null {
  const plain = (p: ParamShape): boolean => p.mode === "required" || p.mode === "omittable";
  const missing = (t: IrType): boolean => t.kind === "dyn" || t.kind === "union" && lowerer.unions.get(t.unionId)?.arms.some((a) => a.kind === "undefinedT") === true;
  if (shapes.length > base.params.length || ret.kind !== "void" && base.ret.kind === "void" || ret.kind === "void" && !(base.ret.kind === "void" || missing(base.ret))) return null;
  const out: ParamShape[] = [];
  for (const [i, slot] of base.params.entries()) {
    const own = shapes[i];
    if (!own) out.push({ type: slot.type, mode: slot.mode });
    else if (typeEquals(own.type, slot.type) && (plain(own) ? plain(slot) : own.mode === slot.mode)) out.push(own);
    else if (!plain(own) || !plain(slot) || own.mode === "omittable" && !missing(slot.type)) return null;
    else out.push({ type: slot.type, mode: own.mode, own: own.own ?? own });
  }
  shapes.splice(0, shapes.length, ...out);
  return base.ret;
}

/** Whether a value of type `from` is the same object as a `to`: no conversion that builds a new list or record. */
function keepsObject(lowerer: Lowerer, from: IrType, to: IrType): boolean {
  if (typeEquals(from, to) || from.kind === "dyn" || to.kind === "dyn" || isUnitType(from)) return true;
  const arms = (t: IrType): readonly IrType[] => t.kind === "union" ? lowerer.unions.get(t.unionId)?.arms ?? [] : [t];
  const same = (a: IrType, b: IrType): boolean => typeEquals(a, b) || a.kind === "object" && b.kind === "object" && (lowerer.isSubclassOf(a.className, b.className) || lowerer.isSubclassOf(b.className, a.className));
  return arms(to).every((t) => arms(from).some((f) => same(f, t))) || arms(from).every((f) => arms(to).some((t) => same(f, t)));
}

/** A value that crossed the base's calling convention, at the type the source gives it; null where that would copy it. */
export function fromBaseAbi(lowerer: Lowerer, node: ts.Node, value: IrExpr, type: IrType): IrExpr | null {
  if (typeEquals(value.type, type)) return value;
  if (type.kind === "void" || !keepsObject(lowerer, value.type, type)) return null;
  const down = checkedDowncast(lowerer, value, type);
  if (typeEquals(down.type, type)) return down;
  if (value.type.kind === "union" && type.kind !== "union" && type.kind !== "dyn") {
    const helper = lowerer.narrowedArmHelper(value.type.unionId, type, value.loc);
    if (helper) return { kind: "call", callee: helper, args: [value], type, loc: value.loc };
  }
  if (value.type.kind === "dyn" || type.kind === "dyn" || lowerer.coercibleValue(value.type, type)) return lowerer.coerceInto(node, value, type);
  return lowerer.dynConvertible(value.type) ? lowerer.coerceInto(node, lowerer.coerceInto(node, value, DYN), type) : null;
}

/** The function in an async method's slot: it starts the body, which moves to a function of its own. */
export function asyncSlotEntry(lowerer: Lowerer, body: IrFunction, ret: IrType, promise: IrType, node: ts.Node): IrFunction {
  const loc = locOf(node), name = body.name;
  body.name = `${name}%async`;
  lowerer.liftedFns.push(body);
  const call: IrExpr = { kind: "call", callee: body.name, args: body.params.map((p) => varRef(p.localId, p.type, loc)), type: promise, loc };
  const stmts: IrStmt[] = ret.kind === "void" ? [{ kind: "exprStmt", expr: call, loc }] : [{ kind: "return", value: lowerer.coerceInto(node, call, ret), loc }];
  return { name, params: body.params, returnType: ret, locals: body.params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), body: stmts, loc, ...(body.paramModes ? { paramModes: body.paramModes } : {}) };
}

/** Declares a parameter whose slot has the base's type: the source's variable starts from the converted value. One that
 * would be copied on the way stays untyped, so the body writes into the caller's object. */
export function bindOverriddenParam(
  lowerer: Lowerer, decl: ts.ParameterDeclaration, slot: ParamShape, own: ParamShape, params: IrParam[], prologue: IrStmt[],
  bind: (decl: ts.ParameterDeclaration, shape: ParamShape, params: IrParam[], prologue: IrStmt[]) => void,
): void {
  const loc = locOf(decl), incoming = lowerer.declareHiddenLocal("%slot", slot.type);
  params.push({ localId: incoming.id, name: "%slot", type: slot.type });
  const read = varRef(incoming.id, slot.type, loc);
  const symbol = ts.isIdentifier(decl.name) && !decl.initializer ? lowerer.checker.getSymbolAtLocation(decl.name) : undefined;
  let shape = own, value = symbol && untypedVariablesOf(lowerer).has(symbol) ? null : fromBaseAbi(lowerer, decl, read, own.type);
  if (!value) {
    value = lowerer.coerceInto(decl, read, DYN);
    if (symbol) { untypedVariablesOf(lowerer).add(symbol); shape = { type: DYN, mode: own.mode }; }
    else value = lowerer.coerceInto(decl, value, own.type);
  }
  const bound: IrParam[] = [], after: IrStmt[] = [];
  bind(decl, shape, bound, after);
  prologue.push({ kind: "varDecl", localId: bound[0]!.localId, init: value, loc }, ...after);
}
