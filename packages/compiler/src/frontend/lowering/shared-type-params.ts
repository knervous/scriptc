import type { UnionClassRoute } from "./union-retag.js";
import * as ts from "../ts7/adapter.js";
import { constituentTypes } from "../ts7/checker.js";
import { DYN, typeEquals, typeKey, type IrExpr, type IrType } from "../../ir/ir.js";
import type { Lowerer } from "./lowerer.js";
import { tsUntyped } from "../browser-target.js";
import { ERASED } from "../type-mapper.js";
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

/** experimentalTsUntyped: a generic class with more different type arguments than this is compiled once, what its type
 * parameter names untyped. Each copy costs its methods, its helpers and the types built from it (an editor's `Emitter` had 349). */
const MANY_ARGUMENTS = Number(process.env["SCRIPTC_MANY_ARGUMENTS"] ?? 4);

type ObjectType = IrType & { kind: "object" };
/** What a shared parameter is compiled as: its bound, or an untyped value (InterfaceArmsTable.erasesParam). */
type Shared = IrType & { kind: "object" | "dyn" };

/** Per compilation and class: the bounds of the shared parameters, and which could be shared. */
const answers = new WeakMap<Lowerer, { shared: Map<ts.ClassLikeDeclaration, ReadonlyArray<Shared | null>>; sharable: Map<ts.ClassLikeDeclaration, readonly boolean[]> }>();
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
  if (value.type.kind === "dyn" && declared && declared.kind !== "dyn" && declared.kind !== "void" && tsUntyped()) return lowerer.coerceToExpected(value, declared);
  if (value.type.kind === "union" && declared?.kind === "union" && value.type.unionId !== declared.unionId) {
    const { unionId } = declared, arms = lowerer.unions.get(unionId)?.arms ?? [];
    const wider = lowerer.unions.get(value.type.unionId)?.arms.some((arm) => arm.kind === "object" && lowerer.armTag(unionId, arm) < 0 &&
      arms.some((to) => to.kind === "object" && lowerer.isSubclassOf(to.className, arm.className)));
    // The wider class arms downcast into the declared union's subclass arms,
    // the runtime class test picking each (upstream's classRoutes; the
    // fork's downcasting re-tag).
    const fromId = value.type.unionId;
    const classRoutes = new Map<number, UnionClassRoute[]>();
    (lowerer.unions.get(fromId)?.arms ?? []).forEach((arm, tag) => {
      if (arm.kind !== "object" || lowerer.armTag(unionId, arm) >= 0) return;
      const routes = arms.flatMap((to, toTag) =>
        to.kind === "object" && to.className !== arm.className && lowerer.isSubclassOf(to.className, arm.className)
          ? [{ tag: toTag, arm: to }]
          : [],
      );
      if (routes.length > 0) classRoutes.set(tag, routes);
    });
    const helper = wider ? lowerer.unionRetagHelper(fromId, unionId, value.loc, undefined, classRoutes) : null;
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
  let name = lowerer.coercions.retags.get(key);
  if (!name) {
    const args = params.map((type, i) => lowerer.coerceToExpected({ kind: "varRef", localId: `a.${i}`, type, loc }, from.params[i]!));
    const result = checkedDowncast(lowerer, { kind: "callValue", callee: { kind: "varRef", localId: "f.0", type: from, loc }, receiver: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc }, args, type: from.ret, loc }, ret);
    if (!typeEquals(result.type, ret)) return value;
    name = keyedHelperName(lowerer, "%fn.result", key);
    lowerer.coercions.retags.set(key, name);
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
export function sharedTypeParams(lowerer: Lowerer, decl: ts.ClassLikeDeclaration): ReadonlyArray<Shared | null> {
  let shared = answersOf(lowerer).shared.get(decl);
  if (!shared) {
    const params = decl.typeParameters?.nodes ?? [], arms = tsUntyped() ? lowerer.interfaceArms : null;
    const many = (i: number): boolean => arms != null && arms.argumentCount(decl, i) > MANY_ARGUMENTS;
    // Pieces compiled apart each see a part of the program.
    const open = lowerer.objectUnit ? [] : sharable(lowerer, decl);
    if (open.includes(true)) {
      const mixed = mixedArguments(lowerer, decl, params.length);
      shared = params.map((p, i) => {
        if (!open[i] || !mixed[i]) return null;
        const constraint = lowerer.checker.getTypeFromTypeNode(p.constraint!);
        // `class Edit<E extends Edit<E>>`: its bound is one of the copies.
        if (many(i) && programClassOf(lowerer, constraint) === decl) return null;
        const bound = lowerer.mapTypeOf(constraint);
        return bound?.kind === "object" ? bound : null;
      });
    } else shared = params.map(() => null);
    if (arms) shared = shared.map((bound, i) => arms.erasesParam(decl, i) || !bound && unseen(lowerer, decl, i) ? DYN as Shared : bound ?? (many(i) || arms.mixesArguments(decl, i) || leftUnknown(lowerer).get(decl)?.has(i) ? ERASED as Shared : null));
    answersOf(lowerer).shared.set(decl, shared);
  }
  return shared;
}

/** Whether a class is the one instantiation of a generic class that all type arguments share. */
export function allInstancesShared(lowerer: Lowerer, className: string): boolean {
  const info = lowerer.classes.get(className);
  return info?.genericInstance !== undefined && info.decl != null && sharedTypeParams(lowerer, info.decl).every((bound) => bound !== null);
}

/** Whether a type argument is the bound or a class below it (all arms of a union, too). `any` is taken for the bound. */
export function underBound(lowerer: Lowerer, type: ts.Type, mapped: IrType | null, bound: Shared): boolean {
  if (type.flags & ts.TypeFlags.Any || bound.kind === "dyn") return true;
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
  return node.typeArguments.nodes.filter((arg, i) => shared[i] && ts.isTypeReferenceNode(arg) && !arg.typeArguments);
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
  const params = decl.typeParameters?.nodes ?? [], result = params.map(() => false);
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

/** A type parameter that no member of an instance mentions, only the constructor's parameters and the bodies
 * (`class Descriptor<T> { readonly make: any; constructor(make: new () => T) {…} }`): all instances are alike, and code
 * that keeps them untyped asks for one under any argument. */
/** experimentalTsUntyped: the type parameters that a `new` leaves to TypeScript's `unknown`, and those of the generic bases
 * they are handed to.
 *
 * `new VerticalViewItem(container, view, size)`, where `class VerticalViewItem<C, V extends IView<C>> extends ViewItem<C,
 * V>` and nothing the constructor takes names C: TypeScript gives C `unknown`, and the instance goes into a
 * `ViewItem<C, V>[]` of the SplitView around it. As two instantiations, `ViewItem<unknown, V>` and `ViewItem<C, V>` are
 * unrelated classes; with the parameter erased they are one. A class's own parameter is erased where a `new` of it
 * written without type arguments answers `unknown` for it and its `extends` clause hands it to a generic base, and so is
 * each base parameter it is handed to. A class with no such base keeps its copies (`new Renderer()` answering unknown). */
const leftUnknownByLowerer = new WeakMap<Lowerer, Map<ts.ClassLikeDeclaration, Set<number>>>();
function leftUnknown(lowerer: Lowerer): Map<ts.ClassLikeDeclaration, Set<number>> {
  let found = leftUnknownByLowerer.get(lowerer);
  if (found) return found;
  leftUnknownByLowerer.set(lowerer, found = new Map());
  const { checker } = lowerer;
  /** The positions of the generic base that a class's `extends` clause hands its parameter to. */
  const handed = (decl: ts.ClassLikeDeclaration, at: number): { base: ts.ClassLikeDeclaration; positions: number[] } | null => {
    const name = decl.typeParameters!.nodes[at]!.name.text;
    const clause = decl.heritageClauses?.nodes.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0];
    const base = clause?.typeArguments ? programClassOf(lowerer, checker.getTypeAtLocation(clause)) : null;
    const positions = (clause?.typeArguments?.nodes ?? []).flatMap((arg, i) =>
      base?.typeParameters?.nodes[i] && ts.isTypeReferenceNode(arg) && ts.isIdentifier(arg.typeName) && arg.typeName.text === name && !arg.typeArguments ? [i] : []);
    return base && positions.length > 0 ? { base, positions } : null;
  };
  const erase = (decl: ts.ClassLikeDeclaration, at: number): void => {
    const known = found!.get(decl) ?? new Set<number>();
    if (known.has(at)) return;
    found!.set(decl, known.add(at));
    const to = handed(decl, at);
    for (const i of to?.positions ?? []) erase(to!.base, i);
  };
  for (const file of lowerer.program.getSourceFiles()) {
    if (file.isDeclarationFile || !lowerer.fileTag.has(file) || !file.text.includes("new ")) continue;
    ts.walkPreorder(file, (node) => {
      if (!ts.isNewExpression(node) || node.typeArguments) return undefined;
      const type = checker.getTypeAtLocation(node), decl = programClassOf(lowerer, type);
      const count = decl?.typeParameters?.nodes.length ?? 0;
      if (decl && count > 0 && (type.flags & ts.TypeFlags.Object) !== 0) {
        // Only a parameter handed to a generic base: there the instantiations are classes beside each other (generic-bases.ts).
        checker.getTypeArguments(type as ts.TypeReference).slice(0, count).forEach((arg, i) => { if ((arg.flags & ts.TypeFlags.Unknown) !== 0 && handed(decl, i)) erase(decl, i); });
      }
      return undefined;
    });
  }
  return found;
}

function unseen(lowerer: Lowerer, decl: ts.ClassLikeDeclaration, at: number): boolean {
  const { checker } = lowerer, name = decl.typeParameters!.nodes[at]!.name.text;
  if (!ts.isClassDeclaration(decl) || decl.heritageClauses) return false;
  const word = new RegExp(`(^|[^\\w$])${name.replace(/\$/g, "\\$")}($|[^\\w$])|\\.\\.\\.`);
  const free = (node: { type?: ts.TypeNode | undefined }, type: () => ts.Type | undefined): boolean => {
    if (node.type) return !word.test(node.type.getText().replaceAll("...", ""));
    const own = type();
    return own !== undefined && !word.test(checker.typeToString(own, decl, NO_TRUNCATION));
  };
  return decl.typeParameters!.nodes.every((p) => !p.constraint || !word.test(p.constraint.getText())) && decl.members.nodes.every((member) => {
    if (ts.isConstructorDeclaration(member)) return member.parameters.nodes.every((p) => !ts.getModifiers(p)?.length || free(p, () => checker.getTypeAtLocation(p.name)));
    if (ts.isClassStaticBlockDeclaration(member) || ts.canHaveModifiers(member) && ts.getModifiers(member)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword)) return true;
    if (ts.isPropertyDeclaration(member)) return free(member, () => checker.getTypeAtLocation(member.name));
    if (ts.isMethodDeclaration(member) || ts.isGetAccessor(member) || ts.isSetAccessor(member)) {
      return !member.typeParameters?.nodes.length && member.parameters.nodes.every((p) => free(p, () => checker.getTypeAtLocation(p.name))) &&
        (ts.isSetAccessor(member) || free(member, () => { const s = checker.getSignatureFromDeclaration(member); return s && checker.getReturnTypeOfSignature(s); }));
    }
    return false;
  });
}

function leaks(lowerer: Lowerer, decl: ts.ClassDeclaration, at: number): boolean {
  const { checker } = lowerer, name = decl.typeParameters!.nodes[at]!.name, symbol = checker.getSymbolAtLocation(name);
  const isParam = (node: ts.Node): boolean => ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === name.text && same(checker.getSymbolAtLocation(node.typeName), symbol);
  /** The parameter somewhere in a type, other than as a class's argument that is shared itself. */
  const mentions = (node: ts.Node): boolean => {
    if (isParam(node)) return true;
    const args = ts.isTypeReferenceNode(node) || ts.isExpressionWithTypeArguments(node) ? node.typeArguments : undefined;
    if (args?.nodes.some((arg) => isParam(arg))) {
      const target = programClassOf(lowerer, checker.getTypeFromTypeNode(node)), open = target === null ? [] : target === decl ? null : sharable(lowerer, target);
      return args.nodes.some((arg, i) => (isParam(arg) ? !(open === null ? i === at : open[i] === true) : mentions(arg)));
    }
    return ts.forEachChild(node, (child) => mentions(child) || undefined) ?? false;
  };
  const whole = (node: ts.TypeNode): boolean => {
    if (ts.isParenthesizedTypeNode(node)) return whole(node.type);
    if (isParam(node)) return true;
    if (ts.isUnionTypeNode(node) && node.types.nodes.some(isParam)) {
      return node.types.nodes.every((arm) => isParam(arm) || arm.kind === ts.SyntaxKind.UndefinedKeyword || ts.isLiteralTypeNode(arm) && arm.literal.kind === ts.SyntaxKind.NullKeyword);
    }
    return !mentions(node);
  };
  const word = new RegExp(`(^|[^\\w$])${name.text.replace(/\$/g, "\\$")}($|[^\\w$])|\\.\\.\\.`);
  /** An inferred type, by its text. The class itself with its own parameters (`copy()`) is the same for every argument. */
  const itself = `${decl.name!.text}<${decl.typeParameters!.nodes.map((p) => p.name.text).join(", ")}>`;
  const inferred = (type: ts.Type): boolean => {
    const text = checker.typeToString(type, decl, NO_TRUNCATION).replaceAll(itself, "this");
    return text === name.text || text === `${name.text} | null` || text === `${name.text} | undefined` || !word.test(text);
  };
  const typed = (node: { type?: ts.TypeNode | undefined }, type: () => ts.Type): boolean => (node.type ? whole(node.type) : inferred(type()));
  const taken = (parameters: readonly ts.ParameterDeclaration[]): boolean =>
    parameters.every((p) => (p.dotDotDotToken ? p.type !== undefined && !mentions(p.type) : typed(p, () => checker.getTypeAtLocation(p.name))));
  for (const clause of decl.heritageClauses?.nodes ?? []) {
    if (clause.token === ts.SyntaxKind.ExtendsKeyword && clause.types.nodes.some(mentions)) return true;
  }
  return !decl.members.nodes.every((member) => {
    if (ts.isConstructorDeclaration(member)) return taken(member.parameters.nodes);
    const modifiers = ts.canHaveModifiers(member) ? ts.getModifiers(member) : undefined;
    if (modifiers?.some((m) => m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.StaticKeyword)) return true;
    if (member.name && ts.isPrivateIdentifier(member.name)) return true;
    if (ts.isPropertyDeclaration(member)) return typed(member, () => checker.getTypeAtLocation(member.name));
    if (ts.isSetAccessor(member)) return taken(member.parameters.nodes);
    if (ts.isMethodDeclaration(member) || ts.isGetAccessor(member)) {
      if (member.typeParameters?.nodes.some(mentions) || !taken(member.parameters.nodes)) return false;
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
    const bound = decl.typeParameters!.nodes[i]!.constraint, root = bound && checker.getTypeFromTypeNode(bound).getSymbol();
    const chains = [...seen[i]!.values()].map((type) => ancestors(lowerer, type).map((t) => t.getSymbol()!));
    // An argument that only looks like the bound needs its own copy.
    return chains.every((chain) => chain.some((s) => same(s, root))) && (m || chains.some((chain) => chain.slice(1).some((s) => seen[i]!.has(s))));
  });
}
