import * as ts from "../ts7/adapter.js";
import { constituentTypes } from "../ts7/checker.js";
import { DYN, typeEquals, typeKey, type IrExpr, type IrType } from "../../ir/ir.js";
import type { Lowerer } from "./lowerer.js";
import { keyedHelperName } from "./stable-names.js";

/* Type parameters that all instantiations of a generic class share.
 *
 * A generic class is compiled once per type argument, so `Mesh<Plane>` and
 * `Mesh<Geometry>` are unrelated classes and a value of one cannot go where
 * the other is expected. A type parameter bounded by a program class is
 * compiled at its bound instead, once, when
 *  - the program names two instantiations of which one can go where the other
 *    is expected (otherwise the copies stay: their calls are direct), and
 *  - what other code sees of the class uses the parameter only as a whole
 *    value: the type of a field or accessor, of a method's parameter or
 *    result, possibly `| null | undefined`. `T[]` or `(item: T) => void` has
 *    another representation per argument.
 * Storage then has the bound's type. A read whose declared type is narrower
 * is a checked downcast (checkedDowncast), because TypeScript
 * lets a Geometry into a Mesh<Plane> through a Mesh<Geometry> variable. */

/** ts.TypeFormatFlags.NoTruncation. */
const NO_TRUNCATION = 1;

type ObjectType = IrType & { kind: "object" };

/** Per compilation and class: the bounds of the shared parameters, and which could be shared. */
const answers = new WeakMap<Lowerer, { shared: Map<ts.ClassLikeDeclaration, ReadonlyArray<ObjectType | null>>; sharable: Map<ts.ClassLikeDeclaration, readonly boolean[]> }>();
function answersOf(lowerer: Lowerer) {
  let known = answers.get(lowerer);
  if (!known) answers.set(lowerer, known = { shared: new Map(), sharable: new Map() });
  return known;
}

const isUnion = (type: ts.Type): boolean => (type.flags & ts.TypeFlags.Union) !== 0;
const same = (a: ts.Symbol | undefined, b: ts.Symbol | undefined): boolean => a !== undefined && a === b;

/** A value of a class whose declared type is a class below it, as that class; a value of another class throws the
 * catchable TypeError. The same for an arm of a union (`T | null`). Any other pair of types: the value as it is. */
export function checkedDowncast(lowerer: Lowerer, value: IrExpr, declared: IrType | null): IrExpr {
  if (value.type.kind === "union" && declared?.kind === "union" && value.type.unionId !== declared.unionId) {
    const { unionId } = declared, arms = lowerer.unions.get(unionId)?.arms ?? [];
    const wider = lowerer.unions.get(value.type.unionId)?.arms.some((arm) => arm.kind === "object" && lowerer.armTag(unionId, arm) < 0 &&
      arms.some((to) => to.kind === "object" && lowerer.isSubclassOf(to.className, arm.className)));
    const helper = wider ? lowerer.unionRetagHelper(value.type.unionId, unionId, value.loc, undefined, true) : null;
    return helper ? { kind: "call", callee: helper, args: [value], type: declared, loc: value.loc } : value;
  }
  if (value.type.kind !== "object" || declared?.kind !== "object" || declared.className === value.type.className || !lowerer.isSubclassOf(declared.className, value.type.className)) return value;
  return { kind: "call", callee: lowerer.downcastHelper(value.type, declared, value.loc), args: [value], type: declared, loc: value.loc };
}

/** A method read as a value whose result the declared type narrows (`const pick = mesh.pick`): its result is a checked
 * downcast, as it is for a call. */
export function checkedMethodValue(lowerer: Lowerer, value: IrExpr, declared: IrType | null): IrExpr {
  const { loc } = value, from = value.type;
  if (from.kind !== "func" || declared?.kind !== "func" || from.rest || declared.rest || from.params.length !== declared.params.length || typeEquals(from.ret, declared.ret)) return value;
  const { params, ret } = declared;
  if (!params.every((p, i) => lowerer.coercibleValue(p, from.params[i]!))) return value;
  const key = `fnresult:${typeKey(from)}:${typeKey(declared)}`;
  let name = lowerer.retagHelpers.get(key);
  if (!name) {
    const args = params.map((type, i) => lowerer.coerceToExpected({ kind: "varRef", localId: `a.${i}`, type, loc }, from.params[i]!));
    const result = checkedDowncast(lowerer, { kind: "callValue", callee: { kind: "varRef", localId: "f.0", type: from, loc }, receiver: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc }, args, type: from.ret, loc }, ret);
    if (!typeEquals(result.type, ret)) return value;
    name = keyedHelperName(lowerer, "%fn.result", key);
    lowerer.retagHelpers.set(key, name);
    lowerer.freshClosureAdapters.add(name);
    const f = { id: "f.0", name: "f", type: from, mutable: false, boxed: true as const }, taken = { localId: "f.0", name: "f", type: from };
    lowerer.liftedFns.push({ name: `${name}.impl`, params: params.map((type, i) => ({ localId: `a.${i}`, name: `a${i}`, type })), returnType: ret, captures: [taken],
      locals: [f, ...params.map((type, i) => ({ id: `a.${i}`, name: `a${i}`, type, mutable: false }))], body: [{ kind: "return", value: result, loc }], loc });
    lowerer.liftedFns.push({ name, params: [taken], returnType: declared, locals: [f],
      body: [{ kind: "return", value: { kind: "closure", fnName: `${name}.impl`, captures: ["f.0"], adapts: true, type: declared, loc }, loc }], loc });
  }
  return { kind: "call", callee: name, args: [value], type: declared, loc };
}

/** The type parameters' bounds where they are shared, by position. */
export function sharedTypeParams(lowerer: Lowerer, decl: ts.ClassLikeDeclaration): ReadonlyArray<ObjectType | null> {
  let shared = answersOf(lowerer).shared.get(decl);
  if (!shared) {
    const params = decl.typeParameters ?? [];
    // Pieces compiled apart each see a part of the program.
    const open = lowerer.objectUnit ? [] : sharable(lowerer, decl);
    if (open.includes(true)) {
      const mixed = mixedArguments(lowerer, decl, params.length);
      shared = params.map((p, i) => {
        if (!open[i] || !mixed[i]) return null;
        const bound = lowerer.mapTypeOf(lowerer.checker.getTypeFromTypeNode(p.constraint!));
        return bound?.kind === "object" ? bound : null;
      });
    } else shared = params.map(() => null);
    answersOf(lowerer).shared.set(decl, shared);
  }
  return shared;
}

/** Whether a type argument is the bound or a class below it (all arms of a union, too). `any` is taken for the bound. */
export function underBound(lowerer: Lowerer, type: ts.Type, mapped: IrType | null, bound: ObjectType): boolean {
  if (type.flags & ts.TypeFlags.Any) return true;
  // A type parameter with nothing bound to it, by its own bound.
  const param = mapped === null && type.flags & ts.TypeFlags.TypeParameter ? lowerer.checker.declarationsOf(type.getSymbol()!).find(ts.isTypeParameterDeclaration) : undefined;
  if (param) return param.constraint !== undefined && underBound(lowerer, lowerer.checker.getTypeFromTypeNode(param.constraint), null, bound);
  if (mapped?.kind === "object" && (typeEquals(mapped, bound) || lowerer.classes.has(mapped.className) && lowerer.isSubclassOf(mapped.className, bound.className))) return true;
  const arms = isUnion(type) ? constituentTypes(type) : [type];
  return arms.every((arm) => ancestors(lowerer, arm).some((t) => { const m = lowerer.mapTypeOf(t); return m !== null && typeEquals(m, bound); }));
}

/** The arguments of an `extends` clause that stand for a parameter the base class shares. */
export function sharedHeritageArguments(lowerer: Lowerer, node: ts.ExpressionWithTypeArguments): ts.TypeNode[] {
  if (!node.typeArguments) return [];
  const base = programClassOf(lowerer, lowerer.checker.getTypeAtLocation(node));
  const shared = base ? sharedTypeParams(lowerer, base) : [];
  return node.typeArguments.filter((arg, i) => shared[i] && ts.isTypeReferenceNode(arg) && !arg.typeArguments);
}

/** A class type and the classes it extends. */
function ancestors(lowerer: Lowerer, type: ts.Type): ts.Type[] {
  const chain: ts.Type[] = [];
  for (let t: ts.Type | undefined = type; t && programClassOf(lowerer, t) && chain.length < 100; t = baseOf(lowerer, t)) chain.push(t);
  return chain;
}

function baseOf(lowerer: Lowerer, type: ts.Type): ts.Type | undefined {
  const own = type.isTypeReference() ? type.getTarget() : type;
  return own?.isClassOrInterface() ? lowerer.checker.getBaseTypes(own)[0] : undefined;
}

function programClassOf(lowerer: Lowerer, type: ts.Type): ts.ClassLikeDeclaration | null {
  const symbol = type.getSymbol();
  const decl = symbol && lowerer.checker.declarationsOf(symbol).find((d): d is ts.ClassDeclaration => ts.isClassDeclaration(d));
  return decl && lowerer.fileTag.has(decl.getSourceFile()) ? decl : null;
}

/** Per type parameter: its bound is a program class, and other code sees it only as a whole value. */
function sharable(lowerer: Lowerer, decl: ts.ClassLikeDeclaration): readonly boolean[] {
  const known = answersOf(lowerer).sharable.get(decl);
  if (known) return known;
  const params = decl.typeParameters ?? [], result = params.map(() => false);
  // A cycle of generic classes: not shared.
  answersOf(lowerer).sharable.set(decl, result);
  if (!ts.isClassDeclaration(decl) || !decl.name) return result;
  params.forEach((param, i) => {
    if (!param.constraint) return;
    const bound = lowerer.checker.getTypeFromTypeNode(param.constraint);
    result[i] = !isUnion(bound) && programClassOf(lowerer, bound) !== null && !leaks(lowerer, decl, i);
  });
  return result;
}

function leaks(lowerer: Lowerer, decl: ts.ClassDeclaration, at: number): boolean {
  const { checker } = lowerer, name = decl.typeParameters![at]!.name, symbol = checker.getSymbolAtLocation(name);
  const isParam = (node: ts.Node): boolean => ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === name.text && same(checker.getSymbolAtLocation(node.typeName), symbol);
  /** The parameter somewhere in a type, other than as a class's argument that is shared itself. */
  const mentions = (node: ts.Node): boolean => {
    if (isParam(node)) return true;
    const args = ts.isTypeReferenceNode(node) || ts.isExpressionWithTypeArguments(node) ? node.typeArguments : undefined;
    if (args?.some((arg) => isParam(arg))) {
      const target = programClassOf(lowerer, checker.getTypeFromTypeNode(node)), open = target === null ? [] : target === decl ? null : sharable(lowerer, target);
      return args.some((arg, i) => (isParam(arg) ? !(open === null ? i === at : open[i] === true) : mentions(arg)));
    }
    return ts.forEachChild(node, (child) => mentions(child) || undefined) ?? false;
  };
  const whole = (node: ts.TypeNode): boolean => {
    if (ts.isParenthesizedTypeNode(node)) return whole(node.type);
    if (isParam(node)) return true;
    if (ts.isUnionTypeNode(node) && node.types.some(isParam)) {
      return node.types.every((arm) => isParam(arm) || arm.kind === ts.SyntaxKind.UndefinedKeyword || ts.isLiteralTypeNode(arm) && arm.literal.kind === ts.SyntaxKind.NullKeyword);
    }
    return !mentions(node);
  };
  const word = new RegExp(`(^|[^\\w$])${name.text.replace(/\$/g, "\\$")}($|[^\\w$])|\\.\\.\\.`);
  /** An inferred type, by its text. The class itself with its own parameters (`copy()`) is the same for every argument. */
  const itself = `${decl.name!.text}<${decl.typeParameters!.map((p) => p.name.text).join(", ")}>`;
  const inferred = (type: ts.Type): boolean => {
    const text = checker.typeToString(type, decl, NO_TRUNCATION).replaceAll(itself, "this");
    return text === name.text || text === `${name.text} | null` || text === `${name.text} | undefined` || !word.test(text);
  };
  const typed = (node: { type?: ts.TypeNode | undefined }, type: () => ts.Type): boolean => (node.type ? whole(node.type) : inferred(type()));
  const taken = (parameters: readonly ts.ParameterDeclaration[]): boolean =>
    parameters.every((p) => (p.dotDotDotToken ? p.type !== undefined && !mentions(p.type) : typed(p, () => checker.getTypeAtLocation(p.name))));
  for (const clause of decl.heritageClauses ?? []) {
    if (clause.token === ts.SyntaxKind.ExtendsKeyword && clause.types.some(mentions)) return true;
  }
  return !decl.members.every((member) => {
    if (ts.isConstructorDeclaration(member)) return taken(member.parameters);
    const modifiers = ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined;
    if (modifiers?.some((m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.StaticKeyword)) return true;
    if (member.name && ts.isPrivateIdentifier(member.name)) return true;
    if (ts.isPropertyDeclaration(member)) return typed(member, () => checker.getTypeAtLocation(member.name));
    if (ts.isSetAccessor(member)) return taken(member.parameters);
    if (ts.isMethodDeclaration(member) || ts.isGetAccessor(member)) {
      if (member.typeParameters?.some(mentions) || !taken(member.parameters)) return false;
      const signature = checker.getSignatureFromDeclaration(member);
      return member.type !== undefined || signature !== undefined ? typed(member, () => checker.getReturnTypeOfSignature(signature!)) : false;
    }
    return !mentions(member);
  });
}

/** Per type parameter: whether the program names an instantiation that can take another's values: two arguments of which
 * one extends the other, `any`, or a type parameter of other code, which can stand for either. */
function mixedArguments(lowerer: Lowerer, decl: ts.ClassLikeDeclaration, count: number): boolean[] {
  const { checker } = lowerer, name = decl.name!.text, symbol = checker.getSymbolAtLocation(decl.name!);
  const seen = Array.from({ length: count }, () => new Map<ts.Symbol, ts.Type>()), mixed = seen.map(() => false);
  const own = (arg: ts.Type): boolean => checker.declarationsOf(arg.getSymbol()!).some((d) => d.parent === decl);
  const add = (type: ts.Type): void => {
    if (!same(type.getSymbol(), symbol)) return;
    checker.getTypeArguments(type as ts.TypeReference).slice(0, count).forEach((arg, i) => {
      // The class's own body names it with its own parameters.
      if (arg.flags & ts.TypeFlags.TypeParameter && own(arg)) return;
      for (const arm of isUnion(arg) ? constituentTypes(arg) : [arg]) {
        const cls = arm.getSymbol();
        if (isUnion(arg) || arm.flags & (ts.TypeFlags.Any | ts.TypeFlags.TypeParameter) || !cls) mixed[i] = true;
        else seen[i]!.set(cls, arm);
      }
    });
  };
  for (const file of lowerer.fileTag.keys()) {
    if (!file.text.includes(name)) continue;
    const names = new Set([name]);
    const last = (node: ts.Node): string => (ts.isIdentifier(node) ? node.text : ts.isQualifiedName(node) ? node.right.text : ts.isPropertyAccessExpression(node) ? node.name.text : "");
    const visit = (node: ts.Node): void => {
      if (ts.isImportSpecifier(node) && node.propertyName?.text === name) names.add(node.name.text);
      else if (ts.isTypeReferenceNode(node) && names.has(last(node.typeName))) add(checker.getTypeFromTypeNode(node));
      else if (ts.isExpressionWithTypeArguments(node) && names.has(last(node.expression))) add(checker.getTypeAtLocation(node));
      else if (ts.isNewExpression(node) && names.has(last(node.expression))) add(checker.getTypeAtLocation(node));
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return mixed.map((m, i) => {
    const bound = decl.typeParameters![i]!.constraint, root = bound && checker.getTypeFromTypeNode(bound).getSymbol();
    const chains = [...seen[i]!.values()].map((type) => ancestors(lowerer, type).map((t) => t.getSymbol()!));
    // An argument that only looks like the bound needs its own copy.
    return chains.every((chain) => chain.some((s) => same(s, root))) && (m || chains.some((chain) => chain.slice(1).some((s) => seen[i]!.has(s))));
  });
}
