import * as ts from "../ts7/adapter.js";
import { DYN, F64, isUnitType, typeEquals, type IrExpr, type IrFunction, type IrParam, type IrStmt, type IrType } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { tsUntyped } from "../browser-target.js";
import { isJsSourceFile, locOf } from "../program.js";
import type { ClassMethodSignature } from "./lower-classes.js";
import type { ParamShape } from "./call-signatures.js";
import type { Lowerer } from "./lowerer.js";
import { checkedDowncast } from "./shared-type-params.js";
import { untypedVariablesOf } from "./untyped-slots.js";

/* experimentalTsUntyped: overrides whose types differ from the method they override.
 *
 * TypeScript lets `run(editor: Editor, args: Options): void` override `run(editor: Editor, args: unknown): void | Promise<void>`.
 * A vtable slot has one calling convention, so the override keeps the base's: a parameter converts to the override's own type
 * where the body starts, a result where it returns, and a call through the subclass takes its result back to the narrower type.
 * Where the override takes more than the base can pass (a wider parameter, another parameter, a result over `void`), the base's
 * slot is untyped from the start. An async method on either side runs its body in a function of its own.
 *
 * A field declared again with another type and no value (`declare model: TreeModel`, `constructor(protected override filter:
 * Filter)`) is the inherited one: a read converts to the new type. */

interface Needs { wider: Set<number>; arity: number; value: boolean }
const needs = new WeakMap<ts.Node, Needs>();
const asyncOverrides = new WeakSet<ts.Node>();
const erased = new WeakSet<ts.Node>();

/** A generic method that overrides or is overridden: one body, its type parameters untyped, called through the class like
 * any other method (`getValue<T>(key)`, which a class below answers for some keys). */
export const isErasedOverride = (member: ts.Node): boolean => erased.has(member);

const isAsync = (m: ts.MethodDeclaration): boolean => m.modifiers?.nodes.some((x) => x.kind === ts.SyntaxKind.AsyncKeyword) === true;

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
  if (!tsUntyped() || isJsSourceFile(member.getSourceFile()) || isJsSourceFile(base.getSourceFile())) return;
  if (member.typeParameters || base.typeParameters) for (const m of [member, base]) if (m.typeParameters) erased.add(m);
  if (isAsync(member) || isAsync(base)) for (const m of [member, base]) if (isAsync(m) && !m.asteriskToken) asyncOverrides.add(m);
  const own = member.parameters, theirs = base.parameters, need = needs.get(base) ?? { wider: new Set<number>(), arity: 0, value: false };
  if (!theirs.nodes.some((p) => p.dotDotDotToken) && !own.nodes.some((p) => p.dotDotDotToken)) need.arity = Math.max(need.arity, own.nodes.length);
  for (let i = 0; i < Math.min(own.nodes.length, theirs.nodes.length); i++) {
    const p = own.nodes[i]!, q = theirs.nodes[i]!;
    if (p.dotDotDotToken || q.dotDotDotToken) break;
    if (need.wider.has(i) || (p.questionToken || p.initializer ? q.questionToken || q.initializer : true) && p.type?.getText() === q.type?.getText() && p.type) continue;
    if (!lowerer.checker.isTypeAssignableTo(lowerer.typeOf(p), lowerer.typeOf(q))) need.wider.add(i);
  }
  if (!returnsValue(base) && returnsValue(member)) need.value = true;
  needs.set(base, need);
}

/* JavaScript async methods and what they override (native dyn). A JavaScript method in an override chain takes and answers
 * checked values, so its overrides may add parameters and return anything. Async methods join such a chain when their own types
 * would not fit one slot: other parameters, a default, another result, or a plain method that answers no promise.
 *
 *   class Backend { async read() {}  dispose() {} }
 *   class GpuBackend extends Backend { async read(buffer, offset = 0) { ... }  async dispose() { ... } }
 *
 * Where every method of a chain answers a promise, the slot does too. Otherwise its result is untyped, and an async body moves
 * to a function of its own. */
export class JsAsyncOverrides {
  private readonly pairs: [base: ts.MethodDeclaration, derived: ts.MethodDeclaration][] = [];
  private readonly joined = new Set<ts.MethodDeclaration>();
  /** The methods whose slot's result is untyped. */
  readonly untyped = new Set<ts.MethodDeclaration>();

  constructor(private readonly lowerer: Lowerer) {}

  /** Notes a pair with an async method on either side. */
  note(base: ts.MethodDeclaration, derived: ts.MethodDeclaration): void {
    this.pairs.push([base, derived]);
    const [over, own] = [this.result(base), this.result(derived)];
    const mixed = !isAsync(base) && over?.getSymbol()?.name !== "Promise" || !isAsync(derived) && own?.getSymbol()?.name !== "Promise";
    if (mixed) this.untyped.add(base);
    if (mixed || over !== own || base.parameters.nodes.length !== derived.parameters.nodes.length || [...base.parameters.nodes, ...derived.parameters.nodes].some((p) => p.initializer)) this.joined.add(base);
  }

  private result(m: ts.MethodDeclaration): ts.Type | undefined {
    const signature = this.lowerer.checker.getSignatureFromDeclaration(m);
    return signature && this.lowerer.checker.getReturnTypeOfSignature(signature);
  }

  /** The pairs whose chain needs checked values. A pair that shares a method with such a chain is part of it; `plain` are the
   * pairs without an async method, which have checked values already. */
  chains(plain: readonly [ts.MethodDeclaration, ts.MethodDeclaration][]): readonly (readonly [ts.MethodDeclaration, ts.MethodDeclaration])[] {
    if (this.joined.size === 0) return [];
    for (const set of [this.joined, this.untyped]) for (let size = -1; size !== set.size;) {
      size = set.size;
      for (const pair of [...this.pairs, ...plain]) if (pair.some((m) => set.has(m))) for (const m of pair) set.add(m);
    }
    for (const m of this.untyped) if (isAsync(m)) asyncOverrides.add(m);
    return this.pairs.filter(([base]) => this.joined.has(base));
  }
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
  const last = base.params.length - 1, rest = base.params[last];
  // `run(accessor, a: number, b?: string)` over `run(accessor, ...args: unknown[])`: the last slot holds the list.
  const spread = rest && (rest.mode === "rest" || rest.mode === "dynRest") && shapes.length > last && shapes.slice(last).every(plain) ? shapes.slice(last).map((p) => p.own ?? p) : null;
  if (!spread && shapes.length > base.params.length || ret.kind !== "void" && base.ret.kind === "void" || ret.kind === "void" && !(base.ret.kind === "void" || missing(base.ret))) return null;
  const out: ParamShape[] = [];
  for (const [i, slot] of base.params.entries()) {
    const own = shapes[i];
    if (spread && i === last) out.push({ type: slot.type, mode: slot.mode, spread });
    else if (!own) out.push({ type: slot.type, mode: slot.mode });
    else if (typeEquals(own.type, slot.type) && (plain(own) ? plain(slot) : own.mode === slot.mode)) out.push(own);
    else if (!plain(own) || !plain(slot) || own.mode === "omittable" && !missing(slot.type)) return null;
    else out.push({ type: slot.type, mode: own.mode, own: own.own ?? own });
  }
  shapes.splice(0, shapes.length, ...out);
  return base.ret;
}

/** Whether a value of type `from` is the same object as a `to`: no conversion that builds a new list or record. */
export function keepsObject(lowerer: Lowerer, from: IrType, to: IrType): boolean {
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

const redeclaredFields = new WeakMap<Lowerer, Map<string, Set<ts.Node>>>();
/** A field or parameter property that stands for an inherited field of another type. False without experimentalTsUntyped. */
export function noteRedeclaredField(lowerer: Lowerer, declaration: ts.PropertyDeclaration | ts.ParameterDeclaration): boolean {
  if (!tsUntyped() || isJsSourceFile(declaration.getSourceFile()) || !ts.isIdentifier(declaration.name)) return false;
  const known = redeclaredFields.get(lowerer) ?? new Map<string, Set<ts.Node>>(), name = declaration.name.text;
  redeclaredFields.set(lowerer, known.set(name, (known.get(name) ?? new Set()).add(declaration)));
  return true;
}

/** A parameter's value as it is stored in the inherited field its property stands for. */
export function intoInheritedField(lowerer: Lowerer, node: ts.Node, value: IrExpr, slot: IrType): IrExpr {
  if (!keepsObject(lowerer, value.type, slot)) lowerer.unsupported("SC1090", node, "a parameter property over an inherited field whose type has another layout");
  return lowerer.coerceInto(node, value, slot);
}

/** A read of such a field, at the type it was declared again with; null for any other read. */
export function redeclaredRead(lowerer: Lowerer, node: ts.PropertyAccessExpression, value: IrExpr): IrExpr | null {
  const declarations = redeclaredFields.get(lowerer)?.get(node.name.text), symbol = declarations && lowerer.checker.getSymbolAtLocation(node.name);
  const declaration = symbol && lowerer.checker.valueDeclarationOf(symbol), type = declaration && declarations.has(declaration) ? lowerer.mapTypeOf(lowerer.typeOf(node)) : null;
  return type && (fromBaseAbi(lowerer, node, value, type) ?? lowerer.unsupported("SC1090", node, `reading the inherited field '${node.name.text}' at the type it was declared again with, which would copy it`));
}

/** The function in an async or generator method's slot: it starts the body, which moves to a function of its own. */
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
  bind: Bind,
): void {
  const incoming = lowerer.declareHiddenLocal("%slot", slot.type);
  params.push({ localId: incoming.id, name: "%slot", type: slot.type });
  bindFrom(lowerer, decl, varRef(incoming.id, slot.type, locOf(decl)), own, prologue, bind);
}

type Bind = (decl: ts.ParameterDeclaration, shape: ParamShape, params: IrParam[], prologue: IrStmt[]) => void;

/** The parameters an override declares where its base has a rest parameter, from that list. */
export function bindSpreadParams(lowerer: Lowerer, decls: readonly ts.ParameterDeclaration[], slot: ParamShape, params: IrParam[], prologue: IrStmt[], bind: Bind): void {
  const loc = locOf(decls[0]!), incoming = lowerer.declareHiddenLocal("%rest", slot.type);
  params.push({ localId: incoming.id, name: "%rest", type: slot.type });
  const list = lowerer.declareHiddenLocal("%restList", DYN);
  prologue.push({ kind: "varDecl", localId: list.id, init: lowerer.coerceInto(decls[0]!, varRef(incoming.id, slot.type, loc), DYN), loc });
  decls.forEach((decl, i) => bindFrom(lowerer, decl,
    { kind: "libCall", fn: "dyn.arrAt", args: [varRef(list.id, DYN, loc), { kind: "numLit", value: i, type: F64, loc }], type: DYN, loc }, slot.spread![i]!, prologue, bind));
}

function bindFrom(lowerer: Lowerer, decl: ts.ParameterDeclaration, read: IrExpr, own: ParamShape, prologue: IrStmt[], bind: Bind): void {
  const loc = locOf(decl);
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
