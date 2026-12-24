import * as ts from "../ts7/adapter.js";
import { constituentTypes } from "../ts7/checker.js";
import { BOOL, DYN, F64, STRING, type IrType } from "../../ir/ir.js";
import type { Lowerer } from "./lowerer.js";
import type { FileParts } from "./lower-modules.js";
import { nativePageWithoutEngine, tsUntyped, wasmGcLaneTarget } from "../browser-target.js";
import { isJsSourceFile } from "../program.js";
import { forEachLiveChild } from "./switched-off.js";
import { literalValues } from "../literal-values.js";
import { interfacesBehindAnApi, interfacesGivenMappedValues, interfacesJavaScriptImplements, proxiedInterfaces } from "./proxied-interfaces.js";
import { interfacesMadeEmpty } from "./untyped-slots.js";
import { isolatedFromContext, mapType, RecentMappings, ShapeRegistry, UnionRegistry, type TypeMapperCtx } from "../type-mapper.js";

/* Structural types that accept classes and narrower records by reference
 * (option `interfaceClassArms`).
 *
 * TypeScript lets a class instance or a wider record flow into a structural
 * type it satisfies (a Vector3 into `{ x; y; z }`, a Standard material into
 * `Material`). A record here is a monomorphic struct, so such a value has no
 * record form of the narrower type without a copy, and a copy breaks the
 * reference semantics TS code relies on (the callee mutates the vector; a
 * material bumps its version through the base type).
 *
 * Before any type is mapped for lowering, this scan walks every expression
 * the checker gives a contextual (target) type, and records two kinds of
 * flow: a program class into a record shape, and one record shape into a
 * different one (width subtyping). It maps types on a mapper of its own with
 * no arms anywhere, so a shape's id here is stable: it does not depend on
 * what the arms make of the types nested in it. The lowering's mapper asks
 * the table for a record type's arms by that stable key, and maps the arms
 * itself (lowerer.resolveInterfaceArms), so the union a type maps to is built
 * from the same mapping as everything around it, recursive types included. */

type ObjectType = IrType & { kind: "object" };

/** A reached shape (keyed by its scan id). */
export interface InterfaceArmsEntry {
  /** Program classes flowing in, subclasses folded into their ancestors. */
  classArms: ObjectType[];
  /** Instantiations of generic program classes flowing in (`Observable<Vec3>`
   * into `{ add(cb): unknown }`): the checker types, mapped by the lowering's
   * own mapper (an instantiation's class name is assigned there). */
  genericArms: ts.Type[];
  /** Narrower record shapes flowing in by value, transitively (scan ids),
   * each one the program builds. Whether one can stand in for this shape by
   * reference is decided when both are mapped for lowering. */
  sources: string[];
  /** The program builds a record of this shape itself: a literal of it, or
   * untyped data cast or passed into it. */
  record: boolean;
}

export interface InterfaceArmsTable {
  entries: Map<string, InterfaceArmsEntry>;
  /** Scan shape id → the checker types seen with that shape. */
  typesOf: Map<string, ts.Type[]>;
  /** The same without a limit: what `fitsTags` asks about. */
  allTypesOf: Map<string, Set<ts.Type>>;
  /** Types that only mark a primitive (`type Length = { _brand: "Length" }`): what their values are (experimentalTsUntyped). */
  brands: Map<ts.Symbol, IrType>;
  /** The types seen that name a generic interface or alias and whose shape has an entry. */
  typesNaming(symbol: ts.Symbol): readonly ts.Type[];
  /** Class arm name → its instance type and those of the classes below it. */
  classTypesOf(className: string): readonly ts.Type[];
  /** Scan shape id of a record that flows by value into wider record types →
   * those types' optional fields it does not declare (transitively). */
  extraFields: Map<string, Array<{ name: string; type: ts.Type }>>;
  /** Class arm name → the optional fields of the shapes it is an arm of that
   * the class does not declare (own or inherited, as any member kind). */
  classExtraFields: Map<string, Array<{ name: string; type: ts.Type }>>;
  /** The same for generic arms, keyed by the generic family's class name. */
  genericExtraFields: Map<string, Array<{ name: string; type: ts.Type }>>;
  /** experimentalTsUntyped: generic interfaces into which generic code puts an instance of a program class (`filter:
   * ITreeFilter<T> = new FindFilter<T>()` in a `Tree<T>`) → those classes, each with its ancestors. No flow says which instantiations that makes. */
  openInterfaces: Map<ts.Symbol, Map<string, string[]>>;
  /** experimentalTsUntyped: whether a generic class is one class whatever this type argument is: `new Box<any>()` makes an
   * instance that goes where a `Box<string>` is expected. */
  erasesParam(decl: ts.ClassLikeDeclaration, index: number): boolean;
  /** experimentalTsUntyped: how many different type arguments the program's expressions give a generic class here. */
  argumentCount(decl: ts.ClassLikeDeclaration, index: number): number;
  /** Whether a type parameter bounded by an interface gets an argument that another of its arguments extends (`Rendered<Hover>`
   * and `Rendered<Part>`): the one instantiation goes where the other is expected. */
  mixesArguments(decl: ts.ClassLikeDeclaration, index: number): boolean;
  /** The scan's own mapper: arms-free, with its own registries and memo. */
  ctx: TypeMapperCtx;
}

/** In `openInterfaces`: a literal with getters or a built-in collection, rather than a class. */
const ACCESSORS = "%accessors";

/** Whether generic code may put a class into `type` that its arms lack. */
export function isOpenInterface(table: InterfaceArmsTable, type: ts.Type, entry: InterfaceArmsEntry | undefined, nameOf: (decl: ts.ClassLikeDeclaration) => string, checker: ts.TypeChecker): boolean {
  if (table.openInterfaces.size > 0 && type.isIntersectionType()) return ts.constituentTypes(type).some((part) => table.openInterfaces.get(part.getSymbol()!)?.has(ACCESSORS));
  const symbol = table.openInterfaces.size > 0 ? type.getSymbol() : undefined, classes = symbol && table.openInterfaces.get(symbol);
  if (!classes) return false;
  const known = new Set(entry?.classArms.map((arm) => arm.className));
  for (const arm of entry?.genericArms ?? []) {
    const decl = checker.declarationsOf(arm.getSymbol()!).find((d) => ts.isClassDeclaration(d) || ts.isClassExpression(d));
    if (decl) known.add(nameOf(decl as ts.ClassLikeDeclaration));
  }
  return [...classes.values()].some((names) => !names.some((name) => known.has(name)));
}

/** The scan's key for a checker type: its arms-free record shape id.
 *
 * The key is a function of the CHECKER type, in the scan's own registry. The
 * scan's mapper copies the lowerer's type-parameter hooks, whose answers are
 * IR types of the LOWERER's registry (a bound `T` is a record with a lowerer
 * shape id): consulted while an instance body lowers, they would hand back an
 * id of the wrong registry, and `T`'s bound record would take the arms of
 * whatever unrelated shape the scan numbered the same. So the key maps with
 * type parameters bound only through their checker types (`tsBinding`), mapped
 * here in the scan's registry; a parameter with no checker binding is no key. */
export function interfaceArmsKey(
  table: InterfaceArmsTable,
  type: ts.Type,
  tsBinding?: (param: ts.Type) => ts.Type | null,
): string | null {
  try {
    const keyCtx: TypeMapperCtx = {
      ...table.ctx,
      resolveTypeParam: (param) => {
        const bound = tsBinding?.(param);
        return bound && bound !== param ? mapType(bound, keyCtx) : null;
      },
      resolveTypeParamTs: (param) => tsBinding?.(param) ?? null,
    };
    const mapped = isolatedFromContext(() => mapType(type, keyCtx));
    return mapped?.kind === "record" ? mapped.shapeId : null;
  } catch {
    return null;
  }
}

const tagsOfTypes = new WeakMap<ts.Type, { name: string; values: Set<string> }[]>();
/** The properties of a type that can hold only certain literals (`type: "ready"`). */
export function tagsOfType(type: ts.Type, checker: ts.TypeChecker): readonly { name: string; values: Set<string> }[] {
  let tags = tagsOfTypes.get(type);
  if (!tags) {
    tags = [];
    for (const prop of checker.getPropertiesOfType(type)) {
      if (prop.name.startsWith("__@") || (prop.flags & ts.SymbolFlags.Optional) !== 0) continue;
      const values = literalValues(checker.getTypeOfSymbol(prop));
      // `boolean` is both of its literals.
      if (values && !(values.includes(true) && values.includes(false))) tags.push({ name: prop.name, values: new Set(values.map((v) => JSON.stringify(v))) });
    }
    tagsOfTypes.set(type, tags);
  }
  return tags;
}

/** Can a value of the source type be one with these tags? The scan knows flows by layout, where `{ type: "ready" }` and
 * `{ type: string }` are one: a `{ type: "lost"; zone }` that flows into the second is no value of the first. */
export function fitsTags(source: ts.Type, tags: readonly { name: string; values: Set<string> }[], checker: ts.TypeChecker): boolean {
  return tags.every(({ name, values }) => {
    const prop = checker.getPropertyOfType(source, name);
    if (!prop) return true;
    const type = checker.getTypeOfSymbol(prop);
    const own = literalValues(type);
    return own ? own.some((v) => values.has(JSON.stringify(v))) : (type.flags & (ts.TypeFlags.String | ts.TypeFlags.Number)) === 0;
  });
}

/** SCRIPTC_ICA_COUNTS=1: the scan's checker queries counted per method (calls, distinct arguments or argument pairs,
 * milliseconds), printed with the scan's own counters when it ends, to choose what to make cheaper. */
function countingChecker(inner: ts.TypeChecker): { checker: ts.TypeChecker; report(): Record<string, { calls: number; distinct: number; ms: number }> } {
  const stats = new Map<string, { calls: number; ms: number; distinct: Set<unknown>; pairs: Map<unknown, Set<unknown>> }>();
  const wrapped = new Map<string, (...args: unknown[]) => unknown>();
  const checker = new Proxy(inner, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown;
      if (typeof value !== "function" || typeof prop !== "string") return value;
      let wrapper = wrapped.get(prop);
      if (!wrapper) {
        const fn = value as (...args: unknown[]) => unknown;
        const s = { calls: 0, ms: 0, distinct: new Set<unknown>(), pairs: new Map<unknown, Set<unknown>>() };
        stats.set(prop, s);
        wrapper = (...args: unknown[]): unknown => {
          s.calls++;
          if (args.length >= 2 && args[1] !== undefined) {
            let seconds = s.pairs.get(args[0]);
            if (!seconds) s.pairs.set(args[0], (seconds = new Set()));
            seconds.add(args[1]);
          } else s.distinct.add(args[0]);
          const t = performance.now();
          try { return fn.apply(target, args); } finally { s.ms += performance.now() - t; }
        };
        wrapped.set(prop, wrapper);
      }
      return wrapper;
    },
  });
  const report = () => Object.fromEntries([...stats].sort(([, a], [, b]) => b.ms - a.ms).map(([name, s]) => [name, {
    calls: s.calls, distinct: s.distinct.size + [...s.pairs.values()].reduce((n, seconds) => n + seconds.size, 0), ms: Math.round(s.ms),
  }]));
  return { checker, report };
}

/** The type parameter a parameter's declared type takes a value of (`o: T`, `o: T | undefined`, `os: T[]`, `...os: T[]`). */
function typeParameterTaken(type: ts.TypeNode | undefined, names: ReadonlySet<string>): { name: string; element: boolean } | null {
  if (!type) return null;
  if (ts.isParenthesizedTypeNode(type) || ts.isTypeOperatorNode(type)) return typeParameterTaken(type.type, names);
  if (ts.isUnionTypeNode(type)) {
    for (const part of type.types.nodes) {
      const taken = typeParameterTaken(part, names);
      if (taken) return taken;
    }
    return null;
  }
  if (ts.isArrayTypeNode(type)) {
    const taken = typeParameterTaken(type.elementType, names);
    return taken && !taken.element ? { name: taken.name, element: true } : null;
  }
  return ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && names.has(type.typeName.text) ? { name: type.typeName.text, element: false } : null;
}

/** Names of the program's functions and methods with a constrained type parameter (`add<T extends IDisposable>(o: T)`): the
 * scan asks the checker about calls of these only. */
function constrainedCallables(parts: readonly FileParts[]): Set<string> {
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && node.typeParameters?.nodes.some((t) => t.constraint)) {
      const named = (node as { name?: ts.Node }).name ?? (node.parent as { name?: ts.Node } | undefined)?.name;
      if (named && (ts.isIdentifier(named) || ts.isPrivateIdentifier(named))) names.add(named.text);
    }
    ts.forEachChild(node, visit);
  };
  for (const fp of parts) visit(fp.sf);
  return names;
}

/** Types without call signatures, or with members beside them (a string's are String's): no function type, whatever the checker answers. */
const NEVER_CALLABLE = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never | ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void |
  ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.ESSymbolLike | ts.TypeFlags.NonPrimitive;

export function scanInterfaceArms(lowerer: Lowerer, parts: readonly FileParts[]): InterfaceArmsTable {
  const counting = process.env["SCRIPTC_ICA_COUNTS"] === "1" ? countingChecker(lowerer.checker) : null;
  const checker = counting?.checker ?? lowerer.checker;
  const icaStart = performance.now();
  const ica = { visits: 0, records: 0, deepFlowCalls: 0, deepFlowMemoSkips: 0, deepFlowParts: 0, phases: {} as Record<string, number> };
  // Arms-free, registry-separate mapping. Hooks that would register classes
  // in the lowerer as a side effect (generic, local and mixin class
  // instances) answer nothing here: such classes do not take part in the
  // scan. The scan's registries are its own, so are its memos: the lowerer's
  // binding-scope and shared memos (typeMemoFor, typeMemoShared) hold types
  // whose shape and union ids only the lowerer's registries know.
  const {
    armsFor: _armsFor,
    noteArmsUnion: _noteArmsUnion,
    extraRecordFields: _extraRecordFields,
    typeMemoFor: _typeMemoFor,
    typeMemoShared: _typeMemoShared,
    ...base
  } = lowerer.typeCtx;
  const ctx: TypeMapperCtx = {
    ...base,
    ...(counting ? { checker: counting.checker } : {}),
    shapes: new ShapeRegistry(),
    unions: new UnionRegistry(),
    typeMemo: new Map(),
    // An instantiation of a generic program class names a stable stand-in
    // keyed by the checker type, so a structural type mentioning one (`drain(
    // arena: Arena<Item>)`) still has a scan shape. The class never takes part
    // as an arm (programClassOf declines generic classes) and registers nothing.
    genericClassInstance: (decl, ref) => ({ kind: "object", className: `%scan.${lowerer.classNamer(decl)}.${(ref as { id?: number }).id ?? lowerer.checker.typeToString(ref)}` }),
    // experimentalTsUntyped: a class declared inside a function takes part the same way.
    localClassInstance: (decl) => tsUntyped() ? { kind: "object", className: `%scan.${lowerer.classNamer(decl)}` } : null,
    mixinClassInstance: () => null,
    mixinIntersectionInstance: () => null,
  };
  // The scan maps in its own registries, under no generic bindings, and lowers nothing: a type that maps to nothing, or whose
  // mapping asks a type parameter, has one answer for as long as it runs.
  const recent = new RecentMappings(() => ctx, () => [lowerer.diags.length]);
  ctx.recentMappings = recent;
  recent.enter();
  const classArms = new Map<string, Map<string, ObjectType>>();
  // Record shapes flowing into a wider shape BY VALUE (not a literal, which
  // builds the wider shape directly): source shapes by destination.
  const recordSources = new Map<string, Set<string>>();
  // Assertions across shapes TS cannot relate by assignability (`cam as
  // Provider`, where Cam lacks Provider's members but its classes carry
  // them): the source shape's class arms that ARE the destination's flow
  // in, resolved after the scan once every shape's arms are known.
  const asserted: Array<{ from: string; into: string; dst: ts.Type; guarded?: true }> = [];
  const typesOf = new Map<string, ts.Type[]>();
  const allTypesOf = new Map<string, Set<ts.Type>>();
  const built = new Set<string>();
  const markBuilt = (shape: string, node: ts.Node, why: string): void => {
    if (process.env.SCRIPTC_DEBUG_ICA && !built.has(shape)) {
      console.error(`ICA-BUILT ${shape} ${why} ${node.getSourceFile().fileName.split("/").slice(-2).join("/")}: ${node.getText().slice(0, 60).replace(/\s+/g, " ")}`);
    }
    built.add(shape);
  };
  const diagsBefore = lowerer.diags.length;

  const mapQuietly = (t: ts.Type): IrType | null => {
    try {
      return mapType(t, ctx);
    } catch {
      return null;
    }
  };
  /** A function type: call signatures and nothing else. It maps to a function value or to nothing, never to a record, so
   * it has no scan shape, and the scan does not map it. The scan meets one at every method read (`xs.find` before its
   * call), and the mapping is not free since the front-end rebase: a generic or overloaded signature held as a value
   * erases (erasedGenericSignatureType), and the erasure's overload join walks the checked-dynamic domain of every type
   * the signature mentions. On the browser target that walk answers a recursive record inductively and forgets its
   * successes at each refusal, so Array's `find` and `filter` over a large app's render types took about 225 s of the render
   * piece's 300. The fork's mapping had no erasure and answered at once. */
  const functionOnly = (t: ts.Type): boolean =>
    (t.flags & NEVER_CALLABLE) === 0 && !t.isUnionType() && !t.isIntersectionType() && checker.getCallSignatures(t).length > 0 &&
    checker.getPropertiesOfType(t).length === 0 && checker.getConstructSignatures(t).length === 0 &&
    checker.getIndexInfosOfType(t).length === 0;
  const recordShapeOf = (t: ts.Type): string | null => {
    if (functionOnly(t)) return null;
    const mapped = mapQuietly(t);
    if (mapped?.kind !== "record") return null;
    const shape = ctx.shapes.get(mapped.shapeId);
    if (!shape || shape.tuple || shape.indexValue || shape.fields.length === 0 ||
      shape.fields.some((f) => f.name.startsWith("%") && !/^%[gs]et:/.test(f.name))) return null;
    const seen = typesOf.get(mapped.shapeId) ?? [];
    if (!seen.includes(t) && seen.length < 16) seen.push(t);
    const all = allTypesOf.get(mapped.shapeId);
    if (all) all.add(t); else allTypesOf.set(mapped.shapeId, new Set([t]));
    typesOf.set(mapped.shapeId, seen);
    return mapped.shapeId;
  };
  // Each class arm's declaration, for the ancestry check below.
  const declOf = new Map<string, ts.ClassLikeDeclaration>();
  /** Stand-in class name of a generic instantiation arm → its checker type. */
  const genericInstanceOf = new Map<string, ts.Type>();
  const instanceOf = new Map<string, ts.Type>();
  const programClassOf = (t: ts.Type): ObjectType | null => {
    const symbol = t.getSymbol();
    if (!symbol || (symbol.flags & ts.SymbolFlags.Class) === 0) return null;
    const decl = checker.declarationsOf(symbol).find((d) => ts.isClassDeclaration(d) || ts.isClassExpression(d)) as
      ts.ClassLikeDeclaration | undefined;
    if (!decl || !lowerer.typeCtx.isProgramFile?.(decl.getSourceFile())) return null;
    const mapped = mapQuietly(t);
    if (mapped?.kind !== "object") return null;
    // A generic class takes part as an INSTANTIATION arm: the scan's stand-in
    // name keys the flow, the lowering maps the checker type to the real class.
    if (decl.typeParameters && !mapped.className.startsWith("%scan.")) return null;
    if (mapped.className.startsWith("%scan.")) genericInstanceOf.set(mapped.className, t);
    declOf.set(mapped.className, decl);
    instanceOf.set(mapped.className, t);
    return mapped;
  };
  /** The program classes `decl` extends, nearest first. */
  const ancestorsOf = (decl: ts.ClassLikeDeclaration): string[] => {
    const names: string[] = [];
    let at: ts.ClassLikeDeclaration | undefined = decl;
    for (let depth = 0; at && depth < 32; depth++) {
      const base = at.heritageClauses?.nodes.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0]?.expression;
      if (!base) break;
      let symbol = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(base) ? base.name : base);
      if (symbol && (symbol.flags & ts.SymbolFlags.Alias) !== 0) symbol = checker.getAliasedSymbol(symbol);
      const next = symbol ? checker.declarationsOf(symbol).find((d) => ts.isClassDeclaration(d) || ts.isClassExpression(d)) as
        ts.ClassLikeDeclaration | undefined : undefined;
      if (!next) break;
      names.push(lowerer.classNamer(next));
      at = next;
    }
    return names;
  };
  // tsgo's API can panic serializing some union constituents (a tuple
  // reference among them); its handler recovers, and such a type is skipped.
  const partsOf = (t: ts.Type): readonly ts.Type[] => {
    if ((t.flags & ts.TypeFlags.Union) === 0) return [t];
    try {
      return constituentTypes(t);
    } catch {
      return [];
    }
  };
  const present = (t: ts.Type): readonly ts.Type[] =>
    partsOf(t).filter((part) => (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)) === 0);

  /** The arms of a union, the parts of an intersection (`NonNullable<T["value"]>`). */
  const within = (t: ts.Type): readonly ts.Type[] => t.isIntersectionType() ? ts.constituentTypes(t) : present(t);

  // Flows through type parameters. `add<T extends IDisposable>(o: T)` takes a class that only fits IDisposable, with no
  // expression the checker types at the interface: the argument's contextual type is the class itself, and inside `add` the
  // value is a `T`. So an argument flows into its type parameter's constraint, a generic class's type arguments flow into
  // theirs, and a `T` flows on as its constraint.
  const constraintOf = (t: ts.Type): ts.Type | null => {
    if ((t.flags & ts.TypeFlags.TypeParameter) === 0) return null;
    const symbol = t.getSymbol();
    const decl = symbol && (symbol.flags & ts.SymbolFlags.TypeParameter) !== 0 ? checker.declarationsOf(symbol).find(ts.isTypeParameterDeclaration) : undefined;
    return decl?.constraint ? checker.getTypeAtLocation(decl.constraint) : null;
  };
  /** Whether a literal's type goes where `dst` is expected. (The checker refuses a fresh literal with members of its own.) */
  const literalFits = (literal: ts.Type, dst: ts.Type): boolean => checker.getPropertiesOfType(dst).every((prop) => {
    const own = checker.getPropertyOfType(literal, prop.name);
    return own ? checker.isTypeAssignableTo(checker.getTypeOfSymbol(own), checker.getTypeOfSymbol(prop)) : (prop.flags & ts.SymbolFlags.Optional) !== 0;
  });
  const valueFlow = (src: ts.Type, dst: ts.Type): void => {
    for (const d of present(dst)) {
      if (programClassOf(d)) continue;
      const dstShape = recordShapeOf(d);
      if (!dstShape) continue;
      for (const s of present(src)) {
        const cls = programClassOf(s);
        const srcShape = cls ? null : recordShapeOf(s);
        const literal = !cls && nativePageWithoutEngine() && ((s.getSymbol()?.flags ?? 0) & ts.SymbolFlags.ObjectLiteral) !== 0;
        if ((!cls && !srcShape) || srcShape === dstShape || !(literal ? literalFits(s, d) : checker.isTypeAssignableTo(s, d))) continue;
        if (cls) addClassArm(dstShape, outerClassOf(cls, d));
        // Records only on native pages: elsewhere every message type that a `View<T extends { type: string }>` is made for
        // would become a layout of each `{ type: "..." }` in the program. A literal's own type holds no class instance: it
        // keeps the layout its instantiation gives it, and goes on as a record of the constraint's.
        else if (!nativePageWithoutEngine()) continue;
        else if (literal) built.add(dstShape);
        else recordSources.set(dstShape, (recordSources.get(dstShape) ?? new Set<string>()).add(srcShape!));
      }
    }
  };
  const constrained = constrainedCallables(parts);
  const argumentsIntoConstraints = (call: ts.CallExpression): void => {
    const callee = ts.isPropertyAccessExpression(call.expression) ? call.expression.name : call.expression;
    if (!(ts.isIdentifier(callee) || ts.isPrivateIdentifier(callee)) || !constrained.has(callee.text) || call.arguments.nodes.length === 0) return;
    const signature = checker.getResolvedSignature(call);
    const decl = signature ? checker.signatureDeclaration(signature) : undefined;
    if (!decl || !ts.isFunctionLike(decl) || !decl.typeParameters) return;
    const constraints = new Map(decl.typeParameters.nodes.flatMap((t) => t.constraint ? [[t.name.text, t.constraint] as const] : []));
    const names = new Set(constraints.keys());
    decl.parameters.nodes.forEach((parameter, i) => {
      const taken = typeParameterTaken(parameter.type, names);
      if (!taken) return;
      const dst = checker.getTypeAtLocation(constraints.get(taken.name)!);
      for (const arg of parameter.dotDotDotToken ? call.arguments.nodes.slice(i) : call.arguments.nodes.slice(i, i + 1)) {
        const type = checker.getTypeAtLocation(arg);
        const src = taken.element && !parameter.dotDotDotToken ? elementOf(type) : type;
        if (src) valueFlow(src, dst);
      }
    });
  };
  /** Where a generic class's own `this` flows, for each of its instantiations. */
  const selfFlows = new Map<ts.ClassLikeDeclaration, ts.Type[]>();
  const noteSelfFlow = (node: ts.Expression): void => {
    const symbol = checker.getTypeAtLocation(node).getSymbol();
    const decl = symbol && (symbol.flags & ts.SymbolFlags.Class) !== 0
      ? checker.declarationsOf(symbol).find((d) => ts.isClassDeclaration(d) || ts.isClassExpression(d)) as ts.ClassLikeDeclaration | undefined : undefined;
    const target = decl?.typeParameters ? checker.getContextualType(node) : undefined;
    if (decl && target) selfFlows.set(decl, [...(selfFlows.get(decl) ?? []), target]);
  };

  // Native page programs: types that values from outside the program take (untyped data; a page object seen through an
  // interface of the program's). What such a value holds is from outside too, so each shape below it may be a record, also
  // where only classes of the program are seen to flow in (`(navigator as Nav).gpu`, with a class that implements `Gpu`).
  const outside: Array<{ type: ts.Type; methods: boolean; node: ts.Node }> = [];
  const outsideKinds = nativePageWithoutEngine();
  // A class whose module never runs has a page type too, and no instances from outside: code that makes or passes one
  // does not run (an unused loader's `Object.assign(new Stream(), { engine })`) or holds an object of the program's.
  const neverRuns = (t: ts.Type): boolean => t.isIntersectionType() ? ts.constituentTypes(t).some(neverRuns)
    : ((t.getSymbol()?.flags ?? 0) & ts.SymbolFlags.Class) !== 0 && checker.declarationsOf(t.getSymbol()!).some((d) => ts.isClassDeclaration(d) && lowerer.neverRunClassFiles.has(d.getSourceFile()));
  const isPageType = (t: ts.Type): boolean => present(t).some((part) => !isUntyped(part) && mapQuietly(part)?.kind === "jsval" && !neverRuns(part));
  const uncast = (node: ts.Expression): ts.Expression => {
    let at = node;
    while (ts.isAsExpression(at) || ts.isParenthesizedExpression(at) || ts.isNonNullExpression(at)) at = at.expression;
    return at;
  };

  /** An untyped expression taken as `type`: from outside unless it is a value the program typed, cast through `unknown`. */
  const fromOrigin = (type: ts.Type, node: ts.Expression): void => {
    if (!outsideKinds) return;
    const origin = checker.getTypeAtLocation(uncast(node));
    if (isPageType(origin)) outside.push({ type, methods: true, node });
    else if (present(origin).some(isUntyped)) outside.push({ type, methods: false, node });
  };
  /** Type guards over an untyped parameter, by name: a page value that reaches one (`const context: unknown =
   * canvas.getContext(kind)`, then `isContext(context)`) has the guarded type. */
  const guards = new Map<string, Array<{ at: number; type: ts.TypeNode }>>();
  if (outsideKinds) {
    const collectGuards = (node: ts.Node): void => {
      if (ts.isTypePredicateNode(node) && node.type && ts.isIdentifier(node.parameterName)) {
        const name = node.parameterName.text;
        const fn = node.parent as ts.FunctionLikeDeclaration;
        const at = fn.parameters?.nodes.findIndex((p) => ts.isIdentifier(p.name) && p.name.text === name) ?? -1;
        const declared = fn.parameters.nodes?.[at]?.type?.kind;
        const named = fn.name ?? (fn.parent as { name?: ts.Node }).name;
        if ((declared === ts.SyntaxKind.UnknownKeyword || declared === ts.SyntaxKind.AnyKeyword) && named && ts.isIdentifier(named)) {
          guards.set(named.text, [...(guards.get(named.text) ?? []), { at, type: node.type }]);
        }
      }
      ts.forEachChild(node, collectGuards);
    };
    for (const fp of parts) collectGuards(fp.sf);
  }
  const guardedPageValues = (call: ts.CallExpression): void => {
    const callee = ts.isPropertyAccessExpression(call.expression) ? call.expression.name : call.expression;
    for (const { at, type } of (ts.isIdentifier(callee) && guards.get(callee.text)) || []) {
      if (!call.arguments.nodes[at]) continue;
      let origin = uncast(call.arguments.nodes[at]);
      if (ts.isIdentifier(origin)) {
        const symbol = checker.getSymbolAtLocation(origin);
        const decl = symbol && checker.declarationsOf(symbol).find(ts.isVariableDeclaration);
        if (decl?.initializer) origin = uncast(decl.initializer);
      }
      if (isPageType(checker.getTypeAtLocation(origin))) outside.push({ type: checker.getTypeAtLocation(type), methods: true, node: call });
    }
  };

  const visit = (node: ts.Node): void => {
    ica.visits++;
    if (ts.isTypeNode(node)) return;
    if (ts.isExpression(node) && !ts.isParenthesizedExpression(node)) {
      // A node kind the checker API cannot answer for (tsgo can panic
      // serializing some types) is not a flow this scan can see.
      try {
        record(node);
        if (ts.isCallExpression(node)) {
          argumentsIntoConstraints(node);
          if (guards.size > 0) guardedPageValues(node);
        }
        else if (node.kind === ts.SyntaxKind.ThisKeyword) noteSelfFlow(node);
      } catch {
        // skipped
      }
    }
    forEachLiveChild(checker, node, visit);
  };
  const isUntyped = (t: ts.Type): boolean => (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0;
  /** `null as any`, `undefined as unknown as T`: untyped, but never a record. */
  const isUnitLiteral = (node: ts.Expression): boolean => {
    let at: ts.Expression = node;
    while (ts.isAsExpression(at) || ts.isSatisfiesExpression(at) || ts.isParenthesizedExpression(at) || ts.isNonNullExpression(at)) at = at.expression;
    return at.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(at) && at.text === "undefined") || ts.isVoidExpression(at);
  };
  const elementOf = (t: ts.Type): ts.Type | null => {
    try {
      if (!checker.isArrayType(t)) return null;
      return checker.getTypeArguments(t as ts.TypeReference)[0] ?? null;
    } catch {
      return null;
    }
  };
  /** The nearest class above a class declared inside a function that fits `dst` and is declared outside one: such a class
   * is an arm by its name, whatever the function makes of the class below it. */
  const outerClassOf = (cls: ObjectType, dst: ts.Type): ObjectType => {
    if (!tsUntyped() || !cls.className.startsWith("%scan.")) return cls;
    for (let decl = declOf.get(cls.className), depth = 0; decl && !decl.typeParameters && depth < 32; depth++) {
      const base = decl.heritageClauses?.nodes.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0];
      const type = base && checker.getTypeAtLocation(base), above = type && programClassOf(type);
      if (!type || !above) break;
      if (!above.className.startsWith("%scan.") && checker.isTypeAssignableTo(type, dst)) return above;
      decl = declOf.get(above.className);
    }
    return cls;
  };
  const addClassArm = (dstShape: string, cls: ObjectType): void => {
    const arms = classArms.get(dstShape) ?? new Map<string, ObjectType>();
    arms.set(cls.className, cls);
    classArms.set(dstShape, arms);
  };
  /** Flows between the parts of two types TypeScript relates, below the
   * expression the checker typed: array elements, and the fields of records
   * that stand in for a wider record. */
  // The same pair of types reaches deepFlow from many expressions (every call site of a function passes its arguments into
  // the same parameter types): a pair already followed from this depth or shallower is not followed again. Its effects
  // (arms added, shapes and classes noted) are idempotent, and a shallower walk reaches everything a deeper one would; the
  // top level is its own case (it skips a part flowing into its own shape). A walk that threw is not remembered, so a
  // repeat throws where it did. (On a large program's modules: ~160k getPropertyOfType round trips per piece without this.)
  // A source's properties by name, from one getPropertiesOfType (cached per type) instead of a getPropertyOfType round
  // trip per destination property (~160k per large module, most of them names the source lacks). The same symbols: both
  // read the type's resolved members (an intersection's merged ones from the same property cache). Beyond that list,
  // getPropertyOfType answers only the global Object and Function interfaces' members, so a missing name is asked about
  // only when it is one of theirs (all of them, whatever the names, when the program augments either interface).
  const augmentsObjectOrFunction = lowerer.program.getSourceFiles().some((sf) =>
    !/[\\/]lib\.[^\\/]*\.d\.ts$/.test(sf.fileName) && /\binterface\s+(?:Object|Function)\s*[<{]/.test(sf.text));
  const OBJECT_AND_FUNCTION_MEMBERS = new Set(["constructor", "toString", "toLocaleString", "valueOf", "hasOwnProperty",
    "isPrototypeOf", "propertyIsEnumerable", "apply", "call", "bind", "prototype", "length", "arguments", "caller", "name"]);
  const mayInherit = (name: string): boolean => augmentsObjectOrFunction || OBJECT_AND_FUNCTION_MEMBERS.has(name);
  const ownPropertiesOf = new Map<ts.Type, Map<string, ts.Symbol>>();
  const ownProperties = (t: ts.Type): Map<string, ts.Symbol> => {
    let byName = ownPropertiesOf.get(t);
    if (!byName) {
      byName = new Map();
      for (const prop of checker.getPropertiesOfType(t)) if (!byName.has(prop.name)) byName.set(prop.name, prop);
      ownPropertiesOf.set(t, byName);
    }
    return byName;
  };
  const followed = new Map<ts.Type, Map<ts.Type, number>>();
  /** The expression whose flow deepFlow follows (what a nested flow it finds is reported against). */
  let flowNode: ts.Expression | undefined;
  const followedTop = new Map<ts.Type, Set<ts.Type>>();
  const deepFlow = (src: ts.Type, dst: ts.Type, depth: number): void => {
    ica.deepFlowCalls++;
    if (depth > 4 || src === dst) return;
    if (depth === 0 ? followedTop.get(src)?.has(dst) : (followed.get(src)?.get(dst) ?? Infinity) <= depth) { ica.deepFlowMemoSkips++; return; }
    ica.deepFlowParts++;
    deepFlowParts(src, dst, depth);
    if (depth === 0) {
      let into = followedTop.get(src);
      if (!into) followedTop.set(src, (into = new Set()));
      into.add(dst);
    } else {
      let into = followed.get(src);
      if (!into) followed.set(src, (into = new Map()));
      into.set(dst, Math.min(into.get(dst) ?? Infinity, depth));
    }
  };
  /** The members that some code assigns, through an interface's type, and their declarations: `item.when = ...` where `item`
   * is one of two interfaces, or a member of an intersection, names a symbol made for the pair, which declares what both do. */
  let assigned: Set<ts.Symbol | ts.Node> | undefined;
  /** The record shapes some code assigns a member of: two types written out alike in two places are one layout. */
  const assignedShapes = new Set<string>();
  const isAssigned = (member: ts.Symbol): boolean => {
    if (!assigned) {
      assigned = new Set();
      for (const { sf } of parts) ts.walkPreorder(sf, (node) => {
        const target = ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind) ? node.left
          : (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken) ? node.operand : undefined;
        const symbol = target && ts.isPropertyAccessExpression(target) && target.expression.kind !== ts.SyntaxKind.ThisKeyword ? checker.getSymbolAtLocation(target.name) : undefined;
        if (symbol) { assigned!.add(symbol); for (const declared of symbol.declarations ?? []) assigned!.add(declared); }
        if (symbol && target && ts.isPropertyAccessExpression(target)) for (const part of present(checker.getTypeAtLocation(target.expression))) {
          const shape = programClassOf(part) || isUntyped(part) ? null : recordShapeOf(part);
          if (shape) assignedShapes.add(shape);
        }
        return undefined;
      });
    }
    return assigned.has(member) || (member.declarations ?? []).some((declared) => assigned!.has(declared));
  };
  /** `normalize(data.lines)` with `lines: Line[]` and `normalize(points: Point[])`, which writes to each point: the elements
   * are the same records, so Line is a layout of Point, as it is where one record is passed. */
  const writtenElements = (src: ts.Type, dst: ts.Type): void => {
    for (const d of present(dst)) for (const s of present(src)) {
      // Instances in a list (`setVisible(ranges)` with Range[] given for `{ start: number; end: number }[]`).
      const cls = s === d || isUntyped(s) || isUntyped(d) || programClassOf(d) ? null : programClassOf(s), shape = cls && recordShapeOf(d);
      if (cls && shape && checker.isTypeAssignableTo(s, d)) addClassArm(shape, outerClassOf(cls, d));
      if (s === d || isUntyped(s) || isUntyped(d) || programClassOf(s) || programClassOf(d) || ((s.getSymbol()?.flags ?? 0) & ts.SymbolFlags.ObjectLiteral) !== 0) continue;
      const into = recordShapeOf(d), from = recordShapeOf(s);
      if (!into || !from || into === from || !checker.getPropertiesOfType(d).some(isAssigned) || !checker.isTypeAssignableTo(s, d)) continue;
      recordSources.set(into, (recordSources.get(into) ?? new Set<string>()).add(from));
      // (The narrower record itself can come from outside, through an API or untyped data.)
      built.add(into);
    }
  };
  /** A function used where one of another type is expected (`read: () => Mark = readPass`, `passes.forEach(bump)` with
   * `bump(m: Mark)`): what it answers flows into the expected result, and what it is given into its own parameters, as
   * one value given for that type does. No expression has the wider type there, and without an arm the adapted function
   * copied the record: another identity, and writes on either side unseen by the other. */
  const functionFlow = (src: ts.Type, dst: ts.Type, depth: number): void => {
    const from = checker.getCallSignatures(src), to = checker.getCallSignatures(dst);
    if (from.length !== 1 || to.length !== 1) return;
    slotFlow(checker.getReturnTypeOfSignature(from[0]!), checker.getReturnTypeOfSignature(to[0]!), depth);
    const given = to[0]!.getParameters();
    from[0]!.getParameters().forEach((parameter, i) => { if (given[i]) slotFlow(checker.getTypeOfSymbol(given[i]), checker.getTypeOfSymbol(parameter), depth); });
  };
  const slotFlow = (src: ts.Type, dst: ts.Type, depth: number): void => {
    if (src === dst || depth > 4) return;
    for (const d of present(dst)) for (const s of present(src)) {
      if (s === d || isUntyped(s) || isUntyped(d)) continue;
      const ps = promiseOf(s), pd = promiseOf(d);
      if (ps && pd) { slotFlow(ps, pd, depth + 1); continue; }
      const se = elementOf(s), de = elementOf(d);
      if (se && de) { writtenElements(se, de); continue; }
      if (functionOnly(d)) { if (functionOnly(s)) functionFlow(s, d, depth + 1); continue; }
      if (programClassOf(d)) continue;
      const dstShape = recordShapeOf(d), cls = dstShape && programClassOf(s), srcShape = dstShape && !cls ? recordShapeOf(s) : null;
      if (!dstShape || (!cls && (!srcShape || srcShape === dstShape)) || !checker.isTypeAssignableTo(s, d)) continue;
      if (cls) addClassArm(dstShape, outerClassOf(cls, d));
      else recordSources.set(dstShape, (recordSources.get(dstShape) ?? new Set<string>()).add(srcShape!));
    }
  };
  const promiseOf = (t: ts.Type): ts.Type | null => {
    if (t.getSymbol()?.name !== "Promise") return null;
    try {
      return checker.getTypeArguments(t as ts.TypeReference)[0] ?? null;
    } catch {
      return null;
    }
  };
  /** Whether a function-valued expression can have a type of its own beside the expected one: a literal without
   * annotations takes its types from there. */
  const annotatesItself = (node: ts.Expression): boolean => {
    let bare: ts.Expression = node;
    while (ts.isParenthesizedExpression(bare)) bare = bare.expression;
    return !(ts.isArrowFunction(bare) || ts.isFunctionExpression(bare)) || bare.type !== undefined || bare.parameters.nodes.some((p) => p.type !== undefined);
  };
  const deepFlowParts = (src: ts.Type, dst: ts.Type, depth: number): void => {
    for (const d of present(dst)) {
      for (const s of present(src)) {
        if (isUntyped(s) || isUntyped(d)) continue;
        const se = elementOf(s);
        const de = elementOf(d);
        if (se && de) {
          if (tsUntyped()) writtenElements(se, de);
          deepFlow(se, de, depth + 1);
          continue;
        }
        if (se || de) continue;
        if (functionOnly(d)) {
          if (functionOnly(s)) functionFlow(s, d, depth + 1);
          continue;
        }
        const dstShape = programClassOf(d) ? null : recordShapeOf(d);
        // experimentalTsUntyped: an instance that generic code puts in a list or a field of its generic interface (`renderers.map((r)
        // => new Wrapping(r))` handed on as a `Renderer<Node<T>, unknown>[]`) opens the interface, as one assigned to it does (record).
        if (tsUntyped() && depth > 0 && flowNode && !programClassOf(d)) {
          const instance = programClassOf(s);
          if (instance && (!dstShape || genericInstanceOf.has(instance.className)) && checker.isTypeAssignableTo(s, d)) noteOpenInterface(d, [instance], flowNode);
          else if (!instance && !dstShape) noteRecordInto(s, d, flowNode);
        }
        if (!dstShape) continue;
        const cls = programClassOf(s);
        const srcShape = cls ? null : recordShapeOf(s);
        if (!cls && !srcShape) continue;
        if (srcShape === dstShape && depth === 0) continue;
        if (!checker.isTypeAssignableTo(s, d)) continue;
        // Only instantiations of generic classes are arms found this way:
        // they reach a slot through a wrapper the checker typed without the
        // slot (their instantiations cannot be told apart by name). Plain
        // classes and records keep to the direct flows.
        if (cls) {
          if (genericInstanceOf.has(cls.className)) addClassArm(dstShape, outerClassOf(cls, d));
          continue;
        }
        if (srcShape === null) continue;
        const own = ownProperties(s);
        for (const prop of checker.getPropertiesOfType(d)) {
          if (prop.name.startsWith("__@")) continue;
          const sp = own.get(prop.name) ?? (mayInherit(prop.name) ? checker.getPropertyOfType(s, prop.name) : undefined);
          if (sp) deepFlow(checker.getTypeOfSymbol(sp), checker.getTypeOfSymbol(prop), depth + 1);
        }
      }
    }
  };
  /** Whether some code adds to, removes from or reorders a list of these elements (`list.push(b)`, `list[0] = b`): the list
   * a narrower one is given for must then be that list, and its elements the same records (writtenMembers). */
  let grownLists: Set<string> | null = null;
  const GROWS = new Set(["push", "unshift", "splice", "pop", "shift", "sort", "reverse", "fill", "copyWithin"]);
  const isGrown = (elem: ts.Type): boolean => {
    if (!grownLists) {
      const grown = (grownLists = new Set<string>());
      const note = (list: ts.Expression): void => {
        for (const part of present(checker.getTypeAtLocation(list))) for (const held of present(elementOf(part) ?? part)) {
          const shape = held === part || programClassOf(held) ? null : recordShapeOf(held);
          if (shape) grown.add(shape);
        }
      };
      for (const { sf } of parts) ts.walkPreorder(sf, (node) => {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && GROWS.has(node.expression.name.text)) note(node.expression.expression);
        else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
          if (ts.isElementAccessExpression(node.left)) note(node.left.expression);
          else if (ts.isPropertyAccessExpression(node.left) && node.left.name.text === "length") note(node.left.expression);
        }
        return undefined;
      });
    }
    return present(elem).some((part) => { const shape = programClassOf(part) ? null : recordShapeOf(part); return shape !== null && grownLists!.has(shape); });
  };
  const membersFollowed = new Map<ts.Type, Map<ts.Type, number>>();
  /** `keep(held)` with `held: { base: { id: string; size: number } }` and `keep(h: Holder)`, where `Holder.base` is a wider
   * record that some code assigns to: the member is the caller's own record, so its shape is a layout of the wider one, as it
   * is where the record is passed itself. Without it the holder's conversion copied the member, and a write through what the
   * callee kept of it never reached the caller's. Lists below a member the same. `src` is the type of a value that exists
   * already: a literal written in place is built as the type expected of it, with all that is written in it. */
  const writtenMembers = (src: ts.Type, dst: ts.Type, depth: number, grown = false): void => {
    if (depth > 4 || src === dst || !grown && (membersFollowed.get(src)?.get(dst) ?? Infinity) <= depth) return;
    let followedInto = membersFollowed.get(src);
    if (!followedInto) membersFollowed.set(src, (followedInto = new Map()));
    followedInto.set(dst, depth);
    for (const d of present(dst)) for (const s of present(src)) {
      if (s === d || isUntyped(s) || isUntyped(d)) continue;
      const se = elementOf(s), de = elementOf(d);
      if (se && de) { writtenMembers(se, de, depth + 1, isGrown(de)); continue; }
      if (se || de || functionOnly(d) || programClassOf(s) || programClassOf(d)) continue;
      const into = recordShapeOf(d), from = recordShapeOf(s);
      // (`patch(options: Options & Required)`: an intersection can have no shape of its own; its members are looked at all the same.)
      if (!from || !into && !d.isIntersectionType() || !checker.isTypeAssignableTo(s, d)) continue;
      if (depth > 0 && into && into !== from && (grown || checker.getPropertiesOfType(d).some(isAssigned) || assignedShapes.has(into))) {
        recordSources.set(into, (recordSources.get(into) ?? new Set<string>()).add(from));
        // (As in writtenElements: a record of the wider shape itself can come from elsewhere, and nothing may build one here.)
        built.add(into);
      }
      const own = ownProperties(s);
      for (const prop of checker.getPropertiesOfType(d)) {
        const held = prop.name.startsWith("__@") ? undefined : own.get(prop.name);
        if (held) writtenMembers(checker.getTypeOfSymbol(held), checker.getTypeOfSymbol(prop), depth + 1);
      }
    }
  };
  /** Whether some part of `t` is a list. */
  const elementOfList = (t: ts.Type): boolean => present(t).some((part) => elementOf(part) !== null);
  /** A list asserted to the type of another list (record()): its elements flow into the asserted element type as one
   * value given for that type does, through nested lists too. A program class is an arm of the element shape; a
   * structural element type (`readonly (Item | undefined)[]`, whose classes implement Item) flows in by value, so its
   * classes are arms there too. */
  const assertedElements = (src: ts.Type, dst: ts.Type, depth: number): void => {
    for (const d of present(dst)) {
      for (const s of present(src)) {
        if (isUntyped(s) || isUntyped(d)) continue;
        const se = elementOf(s), de = elementOf(d);
        if (se && de) {
          if (depth < 4) assertedElements(se, de, depth + 1);
          continue;
        }
        if (se || de || depth === 0 || programClassOf(d)) continue;
        const dstShape = recordShapeOf(d);
        if (!dstShape || !checker.isTypeAssignableTo(s, d)) continue;
        const cls = programClassOf(s), srcShape = cls ? null : recordShapeOf(s);
        if (cls) addClassArm(dstShape, outerClassOf(cls, d));
        else if (srcShape && srcShape !== dstShape) recordSources.set(dstShape, (recordSources.get(dstShape) ?? new Set<string>()).add(srcShape));
      }
    }
  };
  /** `x as unknown as T` (or `as any`): the value's flow into `T`, which the checker's contextual type (`unknown`) hides.
   * Null for any other position. */
  const castThroughTopTarget = (node: ts.Expression): ts.Type | null => {
    let inner: ts.Node | undefined = node.parent;
    while (inner && ts.isParenthesizedExpression(inner)) inner = inner.parent;
    if (!inner || !ts.isAsExpression(inner)) return null;
    const top = checker.getTypeAtLocation(inner);
    if ((top.flags & (ts.TypeFlags.Unknown | ts.TypeFlags.Any)) === 0) return null;
    let outer: ts.Node | undefined = inner.parent;
    while (outer && ts.isParenthesizedExpression(outer)) outer = outer.parent;
    if (!outer || !ts.isAsExpression(outer)) return null;
    return checker.getTypeAtLocation(outer);
  };
  const brands = new Map<ts.Symbol, IrType>();
  /** `0 as any as Length` where `type Length = { _brand: "Length" }`: the type only marks a number (or a text, a boolean),
   * so its values are that. */
  const noteBrand = (own: readonly ts.Type[], target: ts.Type): void => {
    const symbol = target.getSymbol();
    if (!symbol || own.length === 0 || (target.flags & ts.TypeFlags.Object) === 0) return;
    const all = (flags: ts.TypeFlags): boolean => own.every((part) => (part.flags & flags) !== 0);
    const kind = all(ts.TypeFlags.NumberLike) ? F64 : all(ts.TypeFlags.StringLike) ? STRING : all(ts.TypeFlags.BooleanLike) ? BOOL : null;
    const [mark, ...more] = kind ? checker.getPropertiesOfType(target) : [];
    if (!kind || !mark || more.length > 0) return;
    if ((checker.getTypeOfSymbol(mark).flags & (ts.TypeFlags.Literal | ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Never | ts.TypeFlags.UniqueESSymbol)) === 0) return;
    const known = brands.get(symbol);
    brands.set(symbol, known && known.kind !== kind.kind ? DYN : kind);
  };
  /** A class that has every member a type asks for, whatever the members' types. */
  const hasMembersOf = (instance: ts.Type, dst: ts.Type): boolean => {
    const own = ownProperties(instance);
    return checker.getPropertiesOfType(dst).every((prop) => (prop.flags & ts.SymbolFlags.Optional) !== 0 || prop.name.startsWith("__@") || own.has(prop.name)) && fitsTags(instance, tagsOfType(dst, checker), checker);
  };
  /** `hasModel(): this is Active`, `isActive(x: Editor): x is Active`: an Editor that passes goes on as an Active, also when
   * its class does not fit that type (its own `getModel` still answers `| null`). */
  const guardedFlow = (node: ts.TypePredicateNode): void => {
    if (!node.type) return;
    const fn = node.parent as ts.FunctionLikeDeclaration, name = ts.isIdentifier(node.parameterName) ? node.parameterName.text : null;
    const owner = name === null && (ts.isClassDeclaration(fn.parent) || ts.isInterfaceDeclaration(fn.parent)) && fn.parent.name ? checker.getSymbolAtLocation(fn.parent.name) : undefined;
    const parameter = name === null ? undefined : fn.parameters?.nodes.find((p) => ts.isIdentifier(p.name) && p.name.text === name);
    const src = owner ? checker.getDeclaredTypeOfSymbol(owner) : parameter?.type && checker.getTypeAtLocation(parameter.type);
    for (const dst of src ? present(checker.getTypeAtLocation(node.type)) : []) {
      const into = programClassOf(dst) ? null : recordShapeOf(dst);
      for (const part of into ? present(src!) : []) {
        const cls = programClassOf(part), from = cls ? null : recordShapeOf(part);
        if (cls && hasMembersOf(part, dst)) addClassArm(into!, outerClassOf(cls, dst));
        else if (from && from !== into) asserted.push({ from, into: into!, dst, guarded: true });
      }
    }
  };
  /** Generic classes that generic code makes with a type parameter of its own (`new Post<T>(value)` in a `Manager<T>`): the
   * program's text does not name their instantiations, so the whole class is the arm of what one goes into. */
  const madeInGenericCode = new Set<ts.ClassLikeDeclaration>();
  const namesForeignParameter = (t: ts.Type, decl: ts.ClassLikeDeclaration, depth = 0): boolean =>
    (t.flags & ts.TypeFlags.TypeParameter) !== 0 ? !checker.declarationsOf(t.getSymbol()!).some((d) => d.parent === decl || d === decl) : (t.flags & ts.TypeFlags.Instantiable) !== 0 ||
      depth < 3 && (within(t).some((part) => part !== t && namesForeignParameter(part, decl, depth + 1)) ||
        (t.flags & ts.TypeFlags.Object) !== 0 && checker.getTypeArguments(t as ts.TypeReference).some((arg) => namesForeignParameter(arg, decl, depth + 1)));
  /** The type arguments that generic code made each class with, by position. */
  const madeWith = new Map<ts.ClassLikeDeclaration, Set<ts.Type>[]>();
  const noteMade = (type: ts.Type, extended = false): void => {
    const cls = programClassOf(type), decl = cls && genericInstanceOf.has(cls.className) ? declOf.get(cls.className) : undefined;
    const args = decl?.typeParameters ? checker.getTypeArguments(type as ts.TypeReference).slice(0, decl.typeParameters.nodes.length) : [];
    if (!decl || !args.some((arg) => namesForeignParameter(arg, decl))) return;
    const made = madeWith.get(decl) ?? args.map(() => new Set<ts.Type>());
    args.forEach((arg, i) => { if (namesForeignParameter(arg, decl)) made[i]!.add(arg); });
    madeWith.set(decl, made);
    // A subclass that nothing makes only counts.
    if (extended || madeInGenericCode.has(decl)) return;
    if (process.env.SCRIPTC_DEBUG_ICA) console.error(`ICA-MADE ${lowerer.classNamer(decl)} ${checker.typeToString(type).slice(0, 80)}`);
    madeInGenericCode.add(decl);
    // What its base class passes on, the base's whole class does too.
    const base = decl.heritageClauses?.nodes.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0];
    if (base?.typeArguments) noteMade(checker.getTypeAtLocation(base));
  };
  const counts = new Map<ts.ClassLikeDeclaration, number[]>();
  let closedArguments: Map<ts.ClassLikeDeclaration, Set<ts.Type>[]> | undefined;
  /** How many different type arguments a generic class gets, by position: those the program's expressions name, and for each
   * way generic code makes it (`new List<Node<T>>` in a `Tree<T>`, a subclass) those of the class around it. A generic
   * function's own parameter can be anything. */
  const argumentCounts = (decl: ts.ClassLikeDeclaration): readonly number[] => {
    const known = counts.get(decl);
    if (known) return known;
    if (!closedArguments) {
      closedArguments = new Map();
      for (const [name, type] of genericInstanceOf) {
        const owner = declOf.get(name)!, seen = closedArguments.get(owner) ?? (owner.typeParameters?.nodes ?? []).map(() => new Set<ts.Type>());
        checker.getTypeArguments(type as ts.TypeReference).slice(0, seen.length).forEach((arg, i) => { if (!mentionsTypeParameter(arg)) seen[i]!.add(arg); });
        closedArguments.set(owner, seen);
      }
    }
    const result = (decl.typeParameters?.nodes ?? []).map((_, i) => closedArguments!.get(decl)?.[i]?.size ?? 0);
    // A cycle of classes that make each other counts what is known of it.
    counts.set(decl, result);
    const around = (t: ts.Type, depth = 0): number => {
      if ((t.flags & ts.TypeFlags.TypeParameter) !== 0) {
        const param = checker.declarationsOf(t.getSymbol()!).find(ts.isTypeParameterDeclaration), owner = param?.parent;
        if (owner === decl) return 0;
        return owner && ts.isClassDeclaration(owner) ? argumentCounts(owner)[owner.typeParameters!.nodes.indexOf(param!)] ?? 0 : Infinity;
      }
      if ((t.flags & ts.TypeFlags.Instantiable) !== 0) return Infinity;
      const parts = depth < 3 ? [...within(t).filter((part) => part !== t), ...((t.flags & ts.TypeFlags.Object) !== 0 ? checker.getTypeArguments(t as ts.TypeReference) : [])] : [];
      return Math.max(0, ...parts.map((part) => around(part, depth + 1)));
    };
    madeWith.get(decl)?.forEach((made, i) => { for (const arg of made) result[i]! += Math.max(1, around(arg)); });
    if (process.env.SCRIPTC_DEBUG_ICA) console.error(`ICA-ARGUMENTS ${lowerer.classNamer(decl)} ${result.join(" ")}`);
    return result;
  };
  const openInterfaces = new Map<ts.Symbol, Map<string, string[]>>();
  const mentionsTypeParameter = (t: ts.Type, depth = 0): boolean => (t.flags & ts.TypeFlags.Instantiable) !== 0 ||
    depth < 3 && (within(t).some((part) => part !== t && mentionsTypeParameter(part, depth + 1)) ||
      (t.flags & ts.TypeFlags.Object) !== 0 && checker.getTypeArguments(t as ts.TypeReference).some((arg) => mentionsTypeParameter(arg, depth + 1)));
  /** Whether the program's own sources declare this: a module the program runs, or a TypeScript module that only types import
   * (`import type { ISpliceable } from "./sequence"`, whose module never runs). Declaration files describe an API. */
  const ownSource = (d: ts.Node): boolean => {
    const sf = d.getSourceFile();
    return (lowerer.typeCtx.isProgramFile?.(sf) ?? false) || !sf.isDeclarationFile && !isJsSourceFile(sf) && !lowerer.typeCtx.isStdlibFile(sf);
  };
  const noteOpenInterface = (dst: ts.Type, classes: readonly ObjectType[], node: ts.Node): void => {
    const symbol = dst.getSymbol();
    if (!symbol || (symbol.flags & ts.SymbolFlags.Interface) === 0 || !mentionsTypeParameter(dst)) return;
    if (!checker.declarationsOf(symbol).some((d) => ts.isInterfaceDeclaration(d) && d.typeParameters && ownSource(d))) return;
    const into = openInterfaces.get(symbol) ?? new Map<string, string[]>();
    for (const { className } of classes) {
      const decl = declOf.get(className)!, name = lowerer.classNamer(decl);
      if (process.env.SCRIPTC_DEBUG_ICA && !into.has(name)) console.error(`ICA-OPEN ${symbol.name} ${name} ${node.getSourceFile().fileName.split("/").slice(-2).join("/")}: ${node.getText().slice(0, 60).replace(/\s+/g, " ")}`);
      if (!into.has(name)) into.set(name, [name, ...ancestorsOf(decl)]);
    }
    openInterfaces.set(symbol, into);
  };
  /** A literal with getters in generic code (`return { get value() { ... } }` as an `Inspect<V>`) where the interface has data,
   * or a Set or Map where the program's own interface is expected (`history: IHistory<string> = new Set()`): no record can
   * hold it, so the interface is untyped. */
  const noteForeignInto = (dst: ts.Type, value: ts.Expression): void => {
    for (const symbol of (dst.isIntersectionType() ? ts.constituentTypes(dst) : [dst]).flatMap((part) => part.getSymbol() ?? [])) {
      if ((symbol.flags & ts.SymbolFlags.Interface) === 0 || !checker.declarationsOf(symbol).some((d) => ts.isInterfaceDeclaration(d) && (d.typeParameters || !ts.isObjectLiteralExpression(value)) && ownSource(d))) continue;
      if (process.env.SCRIPTC_DEBUG_ICA) console.error(`ICA-FOREIGN ${symbol.name} ${value.getSourceFile().fileName.split("/").slice(-2).join("/")}`);
      openInterfaces.set(symbol, (openInterfaces.get(symbol) ?? new Map<string, string[]>()).set(ACCESSORS, []));
    }
  };
  /** experimentalTsUntyped: a value of one generic interface of the program that generic code hands on where another is expected
   * (`super(..., options)` in VS Code's TreeNodeList, its `ITreeNodeListOptions<T, F, R>` given for List's `IListOptions<ITreeNode<T,
   * F>>`). Neither type has a shape there, so no flow says which records reach the destination, and a record of the destination would
   * be a copy without the value's other fields (`options.tree`, which TreeNodeList's override of a List method reads back) and with
   * an identity of its own. The destination is untyped, as where generic code puts an instance of a class in it. */
  const noteRecordInto = (src: ts.Type, dst: ts.Type, node: ts.Node): void => {
    const from = src.getSymbol(), into = dst.getSymbol();
    if (!from || !into || from === into || (from.flags & ts.SymbolFlags.Interface) === 0 || (into.flags & ts.SymbolFlags.Interface) === 0) return;
    if (!mentionsTypeParameter(src) || !mentionsTypeParameter(dst) || recordShapeOf(src) || recordShapeOf(dst)) return;
    if (!checker.declarationsOf(into).some((d) => ts.isInterfaceDeclaration(d) && d.typeParameters && ownSource(d))) return;
    if (!checker.declarationsOf(from).some((d) => ts.isInterfaceDeclaration(d) && ownSource(d)) || !checker.isTypeAssignableTo(src, dst)) return;
    if (process.env.SCRIPTC_DEBUG_ICA && !openInterfaces.get(into)?.has(ACCESSORS)) console.error(`ICA-OPEN-RECORD ${into.name} ${from.name} ${node.getSourceFile().fileName.split("/").slice(-2).join("/")}: ${node.getText().slice(0, 60).replace(/\s+/g, " ")}`);
    openInterfaces.set(into, (openInterfaces.get(into) ?? new Map<string, string[]>()).set(ACCESSORS, []));
  };
  const isCollection = (type: ts.Type): boolean => {
    const symbol = (type.flags & ts.TypeFlags.Object) !== 0 ? type.getSymbol() : undefined;
    return symbol !== undefined && (symbol.name === "Set" || symbol.name === "Map") && checker.declarationsOf(symbol).some((d) => lowerer.typeCtx.isStdlibFile(d.getSourceFile()));
  };
  /** Values of a generic interface that name a type parameter (`option: IOption<V>` in a generic function) where a closed
   * type is expected (`IOption<unknown>`): what any `IOption<...>` of the program holds can be there. */
  const openSources: Array<{ symbol: ts.Symbol; dst: ts.Type; into: string }> = [];
  const noteOpenSource = (src: ts.Type, target: ts.Type): void => {
    const symbol = src.getSymbol();
    if (!symbol || (symbol.flags & ts.SymbolFlags.Interface) === 0 || !mentionsTypeParameter(src)) return;
    // `list[option.id] = option` expects `IOption<unknown>[][K]`.
    for (const dst of present(target).flatMap((t) => present((t.isIndexedAccessType() ? t.getObjectType() && elementOf(t.getObjectType()!) : constraintOf(t)) ?? t))) {
      const into = programClassOf(dst) || !checker.isTypeAssignableTo(src, dst) ? null : recordShapeOf(dst);
      if (into && !openSources.some((known) => known.symbol === symbol && known.dst === dst)) openSources.push({ symbol, dst, into });
    }
  };
  const openlyMade = new Map<ts.ClassLikeDeclaration, Set<number>>(), openlyTaken = new Map<ts.ClassLikeDeclaration, Set<number>>();
  const isOpen = (t: ts.Type): boolean => (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never)) !== 0;
  /** The type parameters for which an instance of a generic class has `any`, `unknown` or `never`: those `new` makes, and
   * those that go where another argument is expected (`const all: Box<string> = Box.empty`). */
  const noteOpenInstance = (src: ts.Type, dst: ts.Type | null, node: ts.Node): void => {
    const cls = programClassOf(src), decl = cls && declOf.get(cls.className);
    if (!decl?.typeParameters || dst && dst.getSymbol() !== src.getSymbol()) return;
    const args = checker.getTypeArguments(src as ts.TypeReference), wanted = dst && checker.getTypeArguments(dst as ts.TypeReference), into = dst ? openlyTaken : openlyMade;
    decl.typeParameters.nodes.forEach((_, i) => {
      if (!args[i] || !isOpen(args[i]!) || wanted && (!wanted[i] || (wanted[i]!.flags & ts.TypeFlags.Any) !== 0 || wanted[i] === args[i])) return;
      into.set(decl, (into.get(decl) ?? new Set()).add(i));
      if (process.env.SCRIPTC_DEBUG_ICA) console.error(`ICA-ERASED ${dst ? "taken" : "made"} ${lowerer.classNamer(decl)} ${i} ${checker.typeToString(src).slice(0, 80)} as ${dst ? checker.typeToString(dst).slice(0, 80) : ""} ${node.getSourceFile().fileName.split("/").slice(-2).join("/")}: ${node.getText().slice(0, 60).replace(/\s+/g, " ")}`);
    });
  };
  const bareOf = (node: ts.Expression): ts.Expression => {
    let bare = node;
    while (ts.isAsExpression(bare) || ts.isSatisfiesExpression(bare) || ts.isParenthesizedExpression(bare)) bare = bare.expression;
    return bare;
  };
  /** The expressions whose value `node` answers: the branches of `c ? a : b`, the operands of `a ?? b` and `a || b`, the
   * right one of `a && b` and `(a, b)`. The checker gives each the type expected of `node`. */
  const answersOf = (node: ts.Expression): readonly ts.Expression[] => {
    let at = node;
    while (ts.isParenthesizedExpression(at)) at = at.expression;
    if (ts.isConditionalExpression(at)) return [...answersOf(at.whenTrue), ...answersOf(at.whenFalse)];
    if (ts.isBinaryExpression(at)) {
      const op = at.operatorToken.kind;
      if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken) return [...answersOf(at.left), ...answersOf(at.right)];
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.CommaToken) return answersOf(at.right);
    }
    return [at];
  };
  /** The name in `{ options: { hidden: true } }` or `<Row options={...}>`. It is no value: the checker answers the literal's own
   * type for it and the type expected of the value, which looked like a record of another shape on its way into that type. */
  const isMemberName = (node: ts.Expression): boolean => {
    const parent = node.parent as (ts.Node & { name?: ts.Node }) | undefined;
    return parent !== undefined && (ts.isPropertyAssignment(parent) || ts.isJsxAttribute(parent)) && parent.name === node;
  };
  /** SCRIPTC_LITERAL_ARMS=1: literals below another literal or in a branch count as layouts of the type they are built as, as they did. */
  const literalArms = process.env["SCRIPTC_LITERAL_ARMS"] === "1";
  const record = (node: ts.Expression): void => {
    if (!literalArms && isMemberName(node)) return;
    ica.records++;
    const ownType = checker.getTypeAtLocation(node);
    const own = present(ownType);
    if (tsUntyped() && ts.isNewExpression(node)) noteOpenInstance(ownType, null, node);
    if (tsUntyped() && (ts.isNewExpression(node) || ts.isCallExpression(node) && node.arguments.nodes.some((arg) => arg.kind === ts.SyntaxKind.ExpressionWithTypeArguments))) for (const part of own) noteMade(part);
    if (tsUntyped() && own.length > 0 && (own[0]!.flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.StringLike | ts.TypeFlags.BooleanLike)) !== 0) {
      const marked = castThroughTopTarget(node);
      if (marked) noteBrand(own, marked);
    }
    // Record origins: an object literal builds its own shape; untyped data
    // asserted or passed into a shape may be a record of it.
    if (ts.isObjectLiteralExpression(node)) {
      for (const part of own) {
        const shape = recordShapeOf(part);
        if (shape) markBuilt(shape, node, "literal");
      }
    }
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
      if (present(checker.getTypeAtLocation(node.expression)).some(isUntyped) && !isUnitLiteral(node.expression)) {
        for (const part of own) {
          const shape = recordShapeOf(part);
          if (shape) markBuilt(shape, node, "cast");
        }
        fromOrigin(ownType, node);
      } else if (outsideKinds && isPageType(checker.getTypeAtLocation(node.expression))) outside.push({ type: ownType, methods: true, node });
    }
    if (own.some(isUntyped) && !isUnitLiteral(node)) {
      const target = checker.getContextualType(node);
      if (target) {
        for (const dst of present(target)) {
          const shape = recordShapeOf(dst);
          if (shape) markBuilt(shape, node, "untyped");
        }
        fromOrigin(target, node);
      }
    } else if (outsideKinds && own.some(isPageType)) {
      const target = checker.getContextualType(node);
      if (target) outside.push({ type: target, methods: true, node });
    }
    const sources: Array<{ type: ts.Type; cls: ObjectType | null; shape: string | null }> = [];
    // `f(c ? { hidden: true } : { hidden: true, into })`: each literal is built as the shape it flows into, on its own
    // visit, as one that stands there alone is. The type of the whole names their own shapes, which nothing here has: as
    // arms they made every read of the type choose between layouts (an interface runtime's attributes, one such call in it).
    const answers = literalArms || ts.isObjectLiteralExpression(bareOf(node)) ? [] : answersOf(node), others = answers.filter((e) => !ts.isObjectLiteralExpression(bareOf(e)));
    const given = others.length === answers.length || castThroughTopTarget(node) ? own : others.flatMap((e) => present(checker.getTypeAtLocation(e)));
    for (const part of given.flatMap((t) => present(constraintOf(t) ?? t))) {
      const cls = programClassOf(part);
      const shape = cls ? null : recordShapeOf(part);
      if (cls || shape) sources.push({ type: part, cls, shape });
      else if (tsUntyped()) {
        const closed = checker.getContextualType(node);
        if (closed) noteOpenSource(part, closed);
        if (closed) for (const dst of present(closed)) noteRecordInto(part, dst, node);
      }
    }
    // An EMPTY literal (`options = {}`, `{} as Opts`) has no record shape of
    // its own to flow in, but it builds the record of the shape it fills.
    if (sources.length === 0 && ts.isObjectLiteralExpression(node) && node.properties.nodes.length === 0) {
      const filled = checker.getContextualType(node);
      if (filled) {
        for (const dst of present(filled)) {
          if (programClassOf(dst)) continue;
          const dstShape = recordShapeOf(dst);
          if (dstShape) markBuilt(dstShape, node, "empty-literal-into");
        }
      }
    }
    // Flows nested in arrays and record fields: an array of fresh records
    // (`xs.flatMap(x => [{ part: x, changed: x.onMove }])`) assigned to an
    // array of a wider record type is not an expression the checker gives a
    // contextual type per element, yet each class in a field is an arm of the
    // wider field's shape.
    {
      const nestedTarget = checker.getContextualType(node);
      flowNode = node;
      if (nestedTarget && annotatesItself(node)) deepFlow(ownType, nestedTarget, 0);
      if (nestedTarget) for (const answer of isMemberName(node) ? [] : answersOf(node)) {
        const bare = bareOf(answer);
        if (!ts.isObjectLiteralExpression(bare) && !ts.isArrayLiteralExpression(bare)) writtenMembers(checker.getTypeAtLocation(answer), nestedTarget, 0);
      }
    }
    // A list of class instances asserted to a list of a structural type (`(nodes as readonly (View | undefined)[] |
    // undefined) ?? []`): the assertion keeps the list and its elements, so each class is an arm of the element type, as
    // a direct flow of one instance makes it. The nested flows above take plain classes from direct flows only, and
    // without an arm the asserted list's elements had no representation: its checked re-tag threw on a present list.
    // WasmGC and page programs only (the fork's checked re-tag, narrowing.ts).
    if (wasmGcLaneTarget()) {
      let operand: ts.Expression = node, at: ts.Node | undefined = node.parent;
      while (at && ts.isParenthesizedExpression(at)) { operand = at; at = at.parent; }
      if (at && (ts.isAsExpression(at) || ts.isTypeAssertion(at)) && at.expression === operand && elementOfList(ownType))
        assertedElements(ownType, checker.getTypeAtLocation(at), 0);
    }
    if (tsUntyped() && ts.isObjectLiteralExpression(node) && node.properties.nodes.some((p) => ts.isGetAccessorDeclaration(p) || ts.isSetAccessorDeclaration(p))) {
      for (const dst of present(checker.getContextualType(node) ?? ownType)) if (!programClassOf(dst) && mentionsTypeParameter(dst) && !recordShapeOf(dst)) noteForeignInto(dst, node);
    }
    if (tsUntyped() && isCollection(ownType)) for (const dst of present(checker.getContextualType(node) ?? ownType)) if (dst !== ownType && !isCollection(dst)) noteForeignInto(dst, node);
    if (sources.length === 0) return;
    const target = castThroughTopTarget(node) ?? checker.getContextualType(node);
    if (!target) return;
    // An object literal (or one asserted to its type) is built as the shape
    // it flows into; it is a record of that shape, never an arm of it.
    const literal = ts.isObjectLiteralExpression(bareOf(node));
    for (const dst of present(target)) {
      if (programClassOf(dst)) {
        if (tsUntyped()) for (const src of sources) if (src.cls) noteOpenInstance(src.type, dst, node);
        continue;
      }
      const dstShape = recordShapeOf(dst);
      if (!dstShape) {
        const classes = tsUntyped() ? sources.flatMap((src) => src.cls && checker.isTypeAssignableTo(src.type, dst) ? [src.cls] : []) : [];
        if (classes.length > 0) noteOpenInterface(dst, classes, node);
        continue;
      }
      if (tsUntyped()) {
        const classes = sources.flatMap((src) => src.cls && genericInstanceOf.has(src.cls.className) && checker.isTypeAssignableTo(src.type, dst) ? [src.cls] : []);
        if (classes.length > 0) noteOpenInterface(dst, classes, node);
      }
      for (const src of sources) {
        if (src.shape === dstShape) continue;
        if (!checker.isTypeAssignableTo(src.type, dst)) {
          if (src.shape && node.parent && (ts.isAsExpression(node.parent) || ts.isTypeAssertion(node.parent)) &&
              node.parent.expression === node) {
            asserted.push({ from: src.shape, into: dstShape, dst });
          }
          continue;
        }
        if (src.cls) addClassArm(dstShape, outerClassOf(src.cls, dst));
        else if (src.shape) {
          // A literal whose get/set accessors stand for the destination's DATA
          // fields cannot be built as that shape (the slot would freeze one
          // answer): it stays its own record and flows in by reference, an arm.
          const dstFields = ctx.shapes.get(dstShape)?.fields ?? [];
          const accessorForData = literal && (ctx.shapes.get(src.shape)?.fields ?? []).some((f) => {
            const m = /^%[gs]et:(.+)$/.exec(f.name);
            return m !== null && dstFields.some((d) => d.name === m[1]);
          });
          if (literal && !accessorForData) {
            markBuilt(dstShape, node, "literal-into");
          } else {
            if (accessorForData) markBuilt(src.shape, node, "literal");
            const from = recordSources.get(dstShape) ?? new Set<string>();
            from.add(src.shape);
            recordSources.set(dstShape, from);
          }
        }
      }
    }
  };
  // experimentalTsUntyped: `setMarkers: <any>setMarkers` in a literal of an API's type. The callers give the function records
  // of the API's own types, so its data types (`markers: MarkerData[]`) are records too, whatever else the program gives for them.
  if (tsUntyped()) for (const { sf } of parts) if (/<any>\s*\w|\bas any\b/.test(sf.text)) ts.walkPreorder(sf, (node) => {
    if (!ts.isAsExpression(node) && !ts.isTypeAssertion(node) || node.type.kind !== ts.SyntaxKind.AnyKeyword || !ts.isIdentifier(node.expression) || !ts.isPropertyAssignment(node.parent)) return undefined;
    for (const signature of checker.getCallSignatures(checker.getTypeAtLocation(node.expression))) for (const parameter of signature.getParameters()) {
      const type = checker.getTypeOfSymbol(parameter);
      for (const part of present(type).flatMap((t) => present(elementOf(t) ?? t))) {
        const shape = programClassOf(part) ? null : recordShapeOf(part);
        if (shape && checker.getPropertiesOfType(part).every((member) => (member.flags & ts.SymbolFlags.Method) === 0 && checker.getCallSignatures(checker.getTypeOfSymbol(member)).length === 0)) markBuilt(shape, node, "api");
      }
    }
    return undefined;
  });
  // The visit asks the checker for the type of every expression below: one batched request per chunk instead of one IPC
  // round trip per node (the per-node path was ~10 s of the scan on a large program).
  {
    const expressions: ts.Node[] = [], declarations: ts.Node[] = [];
    const collectExpressions = (node: ts.Node): void => {
      if (ts.isTypeNode(node)) return;
      if (ts.isFunctionLike(node)) declarations.push(node);
      if (ts.isExpression(node) && !ts.isParenthesizedExpression(node)) expressions.push(node);
      ts.forEachChild(node, collectExpressions);
    };
    for (const fp of parts) collectExpressions(fp.sf);
    checker.prefetchExpressionTypes(expressions);
    // record() asks every expression it visits for its contextual type (the nested flows deepFlow follows), one IPC per
    // node (~265k on a large program). One batched request per chunk instead; a prefetch only fills the memo the direct
    // queries read, and tsgo, which has no batch method, keeps the per-node queries.
    checker.prefetchContextualTypes(expressions);
    // The per-type queries the scan's mapping asks of each of those types (properties, signatures, index infos, ...),
    // pipelined into the checker's memo.
    const seenTypes: ts.Type[] = [];
    for (const node of expressions) {
      const own = checker.memoizedTypeAtLocation(node);
      if (own) seenTypes.push(own);
      const contextual = checker.memoizedContextualType(node);
      if (contextual) seenTypes.push(contextual);
    }
    checker.prefetchShapeQueries(seenTypes.flatMap((t) => (t.flags & ts.TypeFlags.Union) ? present(t) : [t]));
    // Collecting the program's signatures asks these next, and lowering its function expressions later.
    checker.prefetchDeclaredSignatures(declarations);
  }
  ica.phases["prefetch"] = Math.round(performance.now() - icaStart);
  const visitStart = performance.now();
  for (const fp of parts) visit(fp.sf);
  if (tsUntyped()) {
    const visitGuards = (node: ts.Node): void => {
      if (ts.isTypePredicateNode(node)) try { guardedFlow(node); } catch { /* a type the checker API cannot answer for is no flow */ }
      ts.forEachChild(node, visitGuards);
    };
    for (const fp of parts) visitGuards(fp.sf);
  }
  ica.phases["visit"] = Math.round(performance.now() - visitStart);
  const implementsStart = performance.now();

  // A class that `implements` a structural type flows into it: its instances
  // reach code typed by the interface through factories the checker types at
  // the interface (`device.createTexture()` is a GPUTexture to the caller, a
  // CoreGpuTexture to the class arm that answers it), so no expression of the
  // program shows the flow. Each class arm then carries its members' own
  // types into the shape's member types: a method's narrower return (or the
  // value its Promise settles with) and a property's narrower type are flows
  // too, to a fixed point.
  {
    const classDecls: ts.ClassLikeDeclaration[] = [];
    const collect = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) classDecls.push(node);
      forEachLiveChild(checker, node, collect);
    };
    for (const fp of parts) collect(fp.sf);
    // A class the program extends is not seeded: an ancestor arm would fold
    // its subclasses' arms into it (the light classes behind LightBase), and
    // a downcast to a subclass's own interface would lose the subclass arm.
    // Its subclasses take part on their own flows.
    const extended = new Set<string>();
    for (const decl of classDecls) for (const name of ancestorsOf(decl)) extended.add(name);
    // experimentalTsUntyped seeds it all the same: an instance made through untyped code (a service container) shows no
    // flow, and a conversion to the subclass's own interface tests the instance. Unless a class below it has a member the
    // interface only may have: that one would not be seen.
    const below = new Map<string, ts.ClassLikeDeclaration[]>();
    if (tsUntyped()) for (const decl of classDecls) for (const name of ancestorsOf(decl)) below.set(name, [...(below.get(name) ?? []), decl]);
    const standsForSubclasses = (decl: ts.ClassLikeDeclaration, instance: ts.Type, dst: ts.Type): boolean => {
      const own = ownProperties(instance), open = checker.getPropertiesOfType(dst).filter((prop) => (prop.flags & ts.SymbolFlags.Optional) !== 0 && !own.has(prop.name)).map((prop) => prop.name);
      return open.length === 0 || !below.get(lowerer.classNamer(decl))!.some((sub) => sub.members.nodes.some((member) => member.name && ts.isIdentifier(member.name) && open.includes(member.name.text)));
    };
    const isSeeded = (decl: ts.ClassLikeDeclaration, instance: ts.Type, dst: ts.Type): boolean =>
      !extended.has(lowerer.classNamer(decl)) || tsUntyped() && standsForSubclasses(decl, instance, dst);
    const pending: Array<{ shape: string; dst: ts.Type; cls: ObjectType }> = [];
    const addMemberArm = (dstShape: string, dst: ts.Type, cls: ObjectType, seeded = false): void => {
      if (!seeded && extended.has(cls.className) || classArms.get(dstShape)?.has(cls.className)) return;
      addClassArm(dstShape, cls);
      pending.push({ shape: dstShape, dst, cls });
    };
    // experimentalTsUntyped: `class MarkdownParts implements Parts<Markdown>` also goes where a `Parts<Part>` is expected, through
    // a `Participant<Markdown>` given for a `Participant<Part>`.
    const instantiations = new Map<ts.Symbol, Array<{ shape: string; type: ts.Type }>>();
    if (tsUntyped()) for (const [shape, types] of allTypesOf) for (const type of types) {
      const symbol = (type.flags & ts.TypeFlags.Object) !== 0 && ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference) !== 0 ? type.getSymbol() : undefined;
      if (symbol && (symbol.flags & ts.SymbolFlags.Interface) !== 0 && !mentionsTypeParameter(type)) instantiations.set(symbol, [...(instantiations.get(symbol) ?? []), { shape, type }]);
    }
    for (const decl of classDecls) {
      const clauses = decl.heritageClauses?.nodes.filter((c) => c.token === ts.SyntaxKind.ImplementsKeyword) ?? [];
      if (clauses.length === 0) continue;
      const symbol = decl.name ? checker.getSymbolAtLocation(decl.name) : undefined;
      if (!symbol) continue;
      let cls: ObjectType | null = null;
      try {
        cls = programClassOf(checker.getDeclaredTypeOfSymbol(symbol));
      } catch {
        cls = null;
      }
      if (!cls || genericInstanceOf.has(cls.className)) continue;
      for (const clause of clauses) {
        for (const ref of clause.types.nodes) {
          let dst: ts.Type;
          try {
            dst = checker.getTypeAtLocation(ref);
          } catch {
            continue;
          }
          if (programClassOf(dst)) continue;
          const dstShape = recordShapeOf(dst);
          for (const { shape, type } of ref.typeArguments && dst.getSymbol() && instantiations.get(dst.getSymbol()!) || []) {
            const instance = instanceOf.get(cls.className)!;
            if (shape === dstShape || !checker.isTypeAssignableTo(instance, type) || !isSeeded(decl, instance, type)) continue;
            addMemberArm(shape, type, cls, true);
            // (And so do the records of the interface's other instantiations.)
            for (const other of instantiations.get(dst.getSymbol()!)!) if (other.shape !== shape && built.has(other.shape) && checker.isTypeAssignableTo(other.type, type)) recordSources.set(shape, (recordSources.get(shape) ?? new Set<string>()).add(other.shape));
          }
          if (dstShape && isSeeded(decl, instanceOf.get(cls.className)!, dst)) addMemberArm(dstShape, dst, cls, true);
          else if (dstShape && tsUntyped()) for (const sub of below.get(lowerer.classNamer(decl)) ?? []) {
            const name = !extended.has(lowerer.classNamer(sub)) && !sub.typeParameters && sub.name && checker.getSymbolAtLocation(sub.name);
            const leaf = name ? programClassOf(checker.getDeclaredTypeOfSymbol(name)) : null;
            if (leaf && !genericInstanceOf.has(leaf.className)) addMemberArm(dstShape, dst, leaf);
          }
          // experimentalTsUntyped: `class Mirror implements Model` where `interface Model extends Source` is a Source too,
          // by its declaration; a Source that untyped code hands back (an `any` result converted to `Source[]`) shows no
          // flow from the class.
          if (tsUntyped() && !ref.typeArguments) {
            const seen = new Set<ts.Type>();
            const bases = (type: ts.Type): void => {
              const target = type.isTypeReference() ? type.getTarget() : type;
              if (!target?.isClassOrInterface() || seen.has(target)) return;
              seen.add(target);
              for (const base of checker.getBaseTypes(target)) {
                if (programClassOf(base) || mentionsTypeParameter(base)) continue;
                const baseShape = recordShapeOf(base);
                if (baseShape && baseShape !== dstShape && isSeeded(decl, instanceOf.get(cls.className)!, base)) addMemberArm(baseShape, base, cls, true);
                bases(base);
              }
            };
            try {
              bases(dst);
            } catch {
              // a base the checker API cannot answer for adds no arm
            }
          }
        }
      }
    }
    // A generic class takes part once per instantiation the program names.
    for (const decl of classDecls) {
      const base = decl.heritageClauses?.nodes.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0];
      if (base?.typeArguments) {
        try {
          if (tsUntyped()) noteMade(checker.getTypeAtLocation(base), true);
          else programClassOf(checker.getTypeAtLocation(base));
        } catch {
          // a base the checker API cannot answer for names no instantiation
        }
      }
    }
    const typesNamed = new Map<ts.Symbol, ts.Type[]>();
    for (const types of typesOf.values()) {
      for (const t of types) {
        const symbol = t.getSymbol();
        if (symbol) typesNamed.set(symbol, [...(typesNamed.get(symbol) ?? []), t]);
      }
    }
    /** experimentalTsUntyped: the interfaces an implemented interface extends, transitively (IDisposable and ISpliceable<T> below
     * `IListView<T> extends ISpliceable<T>, IDisposable`). A generic class's instances go there too, through the interface, where no
     * expression shows the class (`store.add(this.view)` with a `view: IListView<T>` that generic code made). */
    const basesOf = (dst: ts.Type): ts.Type[] => {
      const found: ts.Type[] = [], seen = new Set<ts.Type>();
      const walk = (type: ts.Type): void => {
        const target = type.isTypeReference() ? type.getTarget() : type;
        if (!target?.isClassOrInterface() || seen.has(target)) return;
        seen.add(target);
        for (const base of checker.getBaseTypes(target)) {
          if (programClassOf(base)) continue;
          if (!found.includes(base)) found.push(base);
          walk(base);
        }
      };
      try {
        walk(dst);
      } catch {
        // a base the checker API cannot answer for is no flow
      }
      return found;
    };
    // (The map grows as type arguments name further instantiations; the iteration reaches those too.)
    for (const [className, instance] of genericInstanceOf) {
      const decl = declOf.get(className)!;
      try {
        const args = checker.getTypeArguments(instance as ts.TypeReference);
        if (args.some((arg) => (arg.flags & ts.TypeFlags.TypeParameter) !== 0)) continue;
        decl.typeParameters?.nodes.forEach((parameter, i) => {
          if (parameter.constraint && args[i]) valueFlow(args[i]!, checker.getTypeAtLocation(parameter.constraint));
        });
        for (const target of selfFlows.get(decl) ?? []) valueFlow(instance, target);
        if (extended.has(lowerer.classNamer(decl)) && !tsUntyped()) continue;
        for (const clause of decl.heritageClauses?.nodes ?? []) {
          if (clause.token !== ts.SyntaxKind.ImplementsKeyword) continue;
          for (const ref of clause.types.nodes) {
            const dst = checker.getTypeAtLocation(ref);
            // `implements Source<T>`: the instantiations of Source the program uses that this one fits.
            for (const d of ref.typeArguments ? typesNamed.get(dst.getSymbol()!) ?? [] : [dst]) if (isSeeded(decl, instance, d)) valueFlow(instance, d);
            if (tsUntyped()) for (const base of basesOf(dst)) if (!mentionsTypeParameter(base) && isSeeded(decl, instance, base)) valueFlow(instance, base);
          }
        }
      } catch {
        // an instantiation the checker API cannot answer for is no flow
      }
    }
    for (const decl of madeInGenericCode) {
      try {
        const symbol = decl.name && checker.getSymbolAtLocation(decl.name), own = symbol && checker.getDeclaredTypeOfSymbol(symbol);
        if (!own) continue;
        for (const target of selfFlows.get(decl) ?? []) valueFlow(own, target);
        for (const clause of decl.heritageClauses?.nodes ?? []) {
          if (clause.token !== ts.SyntaxKind.ImplementsKeyword) continue;
          for (const dst of clause.types.nodes.map((ref) => checker.getTypeAtLocation(ref))) {
            if (isSeeded(decl, own, dst)) valueFlow(own, dst);
            if (!tsUntyped()) continue;
            const bases = basesOf(dst), cls = programClassOf(own);
            for (const base of bases) if (!mentionsTypeParameter(base) && isSeeded(decl, own, base)) valueFlow(own, base);
            // The implemented interface, and each it extends that names a type parameter, has no shape in the generic code that
            // holds the instance as one (ObjectTree's `protected declare model: IObjectTreeModel<T, TFilterData>`, filled through
            // the base's `ITreeModel` by `new ObjectTreeModel(...)`), and no expression there shows the class going in: each is
            // untyped, as where generic code assigns an instance to it.
            if (cls) for (const open of [dst, ...bases]) if (!recordShapeOf(open) && isSeeded(decl, own, open)) noteOpenInterface(open, [cls], decl);
          }
        }
      } catch {
        // a class the checker API cannot answer for is no flow
      }
    }
    // experimentalTsUntyped compiles a member that overrides one of another type (override-abi.ts): what it answers goes
    // where the base's member is read.
    for (const decl of tsUntyped() ? classDecls : []) {
      const base = decl.heritageClauses?.nodes.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types.nodes[0];
      if (!base || isJsSourceFile(decl.getSourceFile())) continue;
      try {
        const inherited = new Map(checker.getPropertiesOfType(checker.getTypeAtLocation(base)).map((prop) => [prop.name, prop]));
        const own = decl.members.nodes.flatMap((m): readonly ts.Node[] => ts.isConstructorDeclaration(m) ? m.parameters.nodes.filter((p) => p.modifiers !== undefined) : [m]);
        for (const { name } of own as readonly { name?: ts.Node }[]) {
          const over = name && ts.isIdentifier(name) ? inherited.get(name.text) : undefined, symbol = over && checker.getSymbolAtLocation(name!);
          if (!symbol) continue;
          const from = checker.getTypeOfSymbol(symbol), to = checker.getTypeOfSymbol(over!);
          const answered = checker.getCallSignatures(from)[0], asked = checker.getCallSignatures(to)[0];
          if (answered && asked) valueFlow(checker.getReturnTypeOfSignature(answered), checker.getReturnTypeOfSignature(asked));
          else if (!answered && !asked) valueFlow(constraintOf(from) ?? from, to);
        }
      } catch {
        // a base the checker API cannot answer for is no flow
      }
    }
    // Contextual flows found by the walk take part too.
    for (const [shape, arms] of classArms) {
      const dst = typesOf.get(shape)?.[0];
      if (!dst) continue;
      for (const cls of arms.values()) if (!genericInstanceOf.has(cls.className)) pending.push({ shape, dst, cls });
    }
    const promised = (t: ts.Type): ts.Type | null => {
      if (t.getSymbol()?.name !== "Promise") return null;
      try {
        return checker.getTypeArguments(t as ts.TypeReference)[0] ?? null;
      } catch {
        return null;
      }
    };
    const memberFlow = (src: ts.Type, dst: ts.Type, depth: number): void => {
      if (depth > 3 || src === dst) return;
      for (const d of present(dst)) {
        for (const s of present(src)) {
          if (isUntyped(s) || isUntyped(d)) continue;
          const sp = promised(s), dp = promised(d);
          if (sp && dp) {
            memberFlow(sp, dp, depth + 1);
            continue;
          }
          const se = elementOf(s), de = elementOf(d);
          if (se && de) {
            memberFlow(se, de, depth + 1);
            continue;
          }
          const cls = programClassOf(s);
          if (programClassOf(d)) continue;
          // A member typed by another structural type (`get tokenization(): ITokenizationTextModelPart`, where the interface
          // asks for `tokenization: { getLineTokens(...) }`): what reaches that type reaches the interface's member, as where
          // an expression of the one type is given for the other.
          const srcShape = cls ? null : recordShapeOf(s), dstShape = recordShapeOf(d);
          if (srcShape && dstShape && srcShape !== dstShape && checker.isTypeAssignableTo(s, d)) {
            recordSources.set(dstShape, (recordSources.get(dstShape) ?? new Set<string>()).add(srcShape));
          }
          if (!cls || genericInstanceOf.has(cls.className)) continue;
          if (dstShape && checker.isTypeAssignableTo(s, d)) addMemberArm(dstShape, d, cls);
        }
      }
    };
    const returnOf = (t: ts.Type): ts.Type | null => {
      const sigs = checker.getCallSignatures(t);
      return sigs.length > 0 ? checker.getReturnTypeOfSignature(sigs[0]!) : null;
    };
    const seen = new Set<string>();
    for (let guard = 0; pending.length > 0 && guard < 100000; guard++) {
      const { shape, dst, cls } = pending.pop()!;
      const key = `${shape}\u0000${cls.className}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const instance = instanceOf.get(cls.className);
      if (!instance) continue;
      for (const prop of checker.getPropertiesOfType(dst)) {
        if (prop.name.startsWith("__@")) continue;
        const own = checker.getPropertyOfType(instance, prop.name);
        if (!own) continue;
        try {
          const ownType = checker.getTypeOfSymbol(own), dstType = checker.getTypeOfSymbol(prop);
          const ownReturn = returnOf(ownType), dstReturn = returnOf(dstType);
          if (ownReturn && dstReturn) {
            memberFlow(ownReturn, dstReturn, 0);
            // `sync(inputs: readonly Input[])` of an interface, with a class whose own `sync` takes a list of a wider record and
            // writes to it: what callers give the interface's method is what the class's gets, and no expression shows both types.
            const given = checker.getCallSignatures(dstType)[0]!.getParameters();
            checker.getCallSignatures(ownType)[0]!.getParameters().forEach((parameter, i) => {
              if (given[i]) writtenMembers(checker.getTypeOfSymbol(given[i]), checker.getTypeOfSymbol(parameter), 1);
            });
          } else if (!ownReturn && !dstReturn) memberFlow(ownType, dstType, 0);
        } catch {
          // a member type the checker API cannot answer for is no flow
        }
      }
    }
  }

  // The shapes such values can have, where a class the program has is the only thing seen to flow in. (Apart from `built`: a
  // record from outside is converted where it arrives, so it makes no narrower record an arm of a wider one.)
  const fromOutside = new Set<string>();
  // Everything a value from outside can hold: fields, elements, index values, and for a page object what its methods and
  // promises answer and what it hands to callbacks.
  {
    const argumentOf = (t: ts.Type, names: readonly string[]): readonly ts.Type[] => {
      if (!names.includes(t.getSymbol()?.name ?? "")) return [];
      try {
        return checker.getTypeArguments(t as ts.TypeReference);
      } catch {
        return [];
      }
    };
    const DATA = new Set<IrType["kind"]>(["f64", "bool", "string", "undefinedT", "nullT", "array", "record", "dyn"]);
    const holdsData = (t: IrType): boolean => t.kind === "union" ? (ctx.unions.get(t.unionId)?.arms.every(holdsData) ?? false) : DATA.has(t.kind);
    const walked = [new Set<ts.Type>(), new Set<ts.Type>()] as const;
    const pending = outside.map((o) => ({ ...o, depth: 0 }));
    for (let next = pending.pop(); next; next = pending.pop()) {
      const { type, methods, node, depth } = next;
      const push = (t: ts.Type | null | undefined): void => { if (t) pending.push({ type: t, methods, node, depth: depth + 1 }); };
      try {
        for (const part of present(type)) {
          if (isUntyped(part) || depth > 12 || walked[1].has(part) || (!methods && walked[0].has(part))) continue;
          walked[methods ? 1 : 0].add(part);
          const inner = elementOf(part);
          if (inner) { push(inner); continue; }
          if (methods) {
            argumentOf(part, ["Promise"]).forEach(push);
            for (const signature of checker.getCallSignatures(part)) {
              push(checker.getReturnTypeOfSignature(signature));
              for (const parameter of signature.getParameters()) {
                for (const callback of present(checker.getTypeOfSymbol(parameter)).flatMap((t) => checker.getCallSignatures(t))) {
                  for (const given of callback.getParameters()) push(checker.getTypeOfSymbol(given));
                }
              }
            }
          }
          if (programClassOf(part)) continue;
          const mapped = mapQuietly(part);
          if (mapped?.kind !== "record") continue;
          const fields = ctx.shapes.get(mapped.shapeId);
          for (const info of checker.getIndexInfosOfType(part)) push(info.type);
          const shape = recordShapeOf(part);
          const properties = checker.getPropertiesOfType(part).filter((prop) => !prop.name.startsWith("__@"));
          // Untyped data holds no functions, instances or page objects: a shape with one is the program's own.
          if (!methods && fields?.fields.some((f) => !holdsData(f.type))) continue;
          if (shape) {
            if (process.env.SCRIPTC_DEBUG_ICA && !fromOutside.has(shape)) console.error(`ICA-OUTSIDE ${shape} ${methods ? "page" : "data"} ${checker.typeToString(part).slice(0, 60)} ${node.getSourceFile().fileName.split("/").slice(-2).join("/")}: ${node.getText().slice(0, 60).replace(/\s+/g, " ")}`);
            fromOutside.add(shape);
          }
          for (const prop of properties) push(checker.getTypeOfSymbol(prop));
        }
      } catch {
        // a type the checker API cannot answer for is not followed
      }
    }
  }

  // TypeScript normalizes the object literals of a conditional, logical,
  // array or inferred-return expression into one union (`c ? { a, b } : { a }`
  // is `{ a; b } | { a; b?: undefined }`); the program builds each literal as
  // its normalized member, but the scan saw the literal at its own type. A
  // shape that is a built shape plus `?: undefined` slots is such a member, so
  // it is built too.
  {
    const undefinedSlot = (prop: ts.Symbol): boolean =>
      (prop.flags & ts.SymbolFlags.Optional) !== 0 && (checker.getTypeOfSymbol(prop).flags & ts.TypeFlags.Undefined) !== 0;
    const flowing = new Set<string>();
    for (const froms of recordSources.values()) for (const from of froms) flowing.add(from);
    for (const shape of flowing) {
      if (built.has(shape)) continue;
      const type = typesOf.get(shape)?.[0];
      if (!type) continue;
      const props = checker.getPropertiesOfType(type);
      const absent = props.filter(undefinedSlot);
      if (absent.length === 0) continue;
      const kept = props.filter((prop) => !undefinedSlot(prop));
      for (const other of [...built]) {
        const otherType = typesOf.get(other)?.[0];
        if (!otherType || other === shape) continue;
        const otherProps = checker.getPropertiesOfType(otherType);
        if (otherProps.length > props.length) continue;
        if (otherProps.every((prop) => checker.getPropertyOfType(type, prop.name)) &&
            props.every((prop) => checker.getPropertyOfType(otherType, prop.name) || undefinedSlot(prop)) &&
            kept.length > 0 && checker.isTypeAssignableTo(otherType, type)) {
          markBuilt(shape, parts[0]!.sf, "normalized-literal");
          break;
        }
      }
    }
  }

  for (const { symbol, dst, into } of openSources) {
    for (const [shape, types] of allTypesOf) {
      if (shape === into || ![...types].some((t) => t.getSymbol() === symbol && !mentionsTypeParameter(t) && checker.isTypeAssignableTo(t, dst))) continue;
      recordSources.set(into, (recordSources.get(into) ?? new Set<string>()).add(shape));
      if (process.env.SCRIPTC_DEBUG_ICA) console.error(`ICA-OPEN-SOURCE ${symbol.name} ${shape} into ${checker.typeToString(dst).slice(0, 80)}`);
    }
  }
  // The shapes reaching a destination through value flows, transitively.
  const reaching = (dst: string): string[] => {
    const seen = new Set<string>([dst]);
    const pending = [dst];
    const found: string[] = [];
    while (pending.length > 0) {
      const at = pending.pop()!;
      for (const from of recordSources.get(at) ?? []) {
        if (seen.has(from)) continue;
        seen.add(from);
        pending.push(from);
        found.push(from);
      }
    }
    return found.sort();
  };
  for (const { from, into, dst, guarded } of asserted) {
    const fromArms = new Map<string, ObjectType>(classArms.get(from) ?? []);
    for (const up of reaching(from)) for (const [name, arm] of classArms.get(up) ?? []) fromArms.set(name, arm);
    for (const arm of fromArms.values()) {
      const instance = instanceOf.get(arm.className);
      if (!instance || !(guarded ? hasMembersOf(instance, dst) : checker.isTypeAssignableTo(instance, dst))) continue;
      const arms = classArms.get(into) ?? new Map<string, ObjectType>();
      arms.set(arm.className, arm);
      classArms.set(into, arms);
    }
  }
  if (madeInGenericCode.size > 0) {
    for (const arms of classArms.values()) for (const [name] of [...arms]) {
      const decl = genericInstanceOf.has(name) ? declOf.get(name)! : undefined;
      if (!decl || !madeInGenericCode.has(decl)) continue;
      const className = lowerer.classNamer(decl);
      arms.delete(name);
      arms.set(className, { kind: "object", className });
      if (!declOf.has(className)) { declOf.set(className, decl); instanceOf.set(className, genericInstanceOf.get(name)!); }
    }
  }
  // The scan maps types for its own questions only; nothing it noted is a
  // finding about the program.
  lowerer.diags.length = diagsBefore;
  const entries = new Map<string, InterfaceArmsEntry>();
  for (const shapeId of new Set([...classArms.keys(), ...recordSources.keys()])) {
    const upstream = reaching(shapeId);
    // A shape's classes reach every shape it flows into.
    const arms = new Map<string, ObjectType>(classArms.get(shapeId) ?? []);
    for (const from of upstream) for (const [name, arm] of classArms.get(from) ?? []) arms.set(name, arm);
    // A subclass arm is already its ancestor's arm (upcast, and the
    // ancestor's methods dispatch virtually): keep the ancestor only.
    const kept = [...arms.values()].filter((arm) => {
      const decl = declOf.get(arm.className);
      return !decl || !ancestorsOf(decl).some((name) => arms.has(name));
    });
    const sources = upstream.filter((from) => built.has(from));
    // A source the program never builds as a literal still reaches the slot as a typed value (an
    // item entry arriving through a prop). It cannot be an arm (nothing builds it), so the shape's
    // own record stays an arm for it to copy into when other arms exist and would otherwise strand it.
    const copiedIn = sources.length > 0 && upstream.some((from) => !built.has(from));
    const plain = kept.filter((arm) => !genericInstanceOf.has(arm.className));
    const genericArms = kept.filter((arm) => genericInstanceOf.has(arm.className)).map((arm) => genericInstanceOf.get(arm.className)!);
    if (kept.length > 0 || sources.length > 0) entries.set(shapeId, { classArms: plain, genericArms, sources, record: built.has(shapeId) || copiedIn || (kept.length > 0 && fromOutside.has(shapeId)) });
  }
  // A record flowing by value into wider shapes gets slots for their
  // optional fields it lacks, over every shape it reaches.
  const flowsInto = new Map<string, Set<string>>();
  for (const [dst, froms] of recordSources) {
    for (const from of froms) {
      const into = flowsInto.get(from) ?? new Set<string>();
      into.add(dst);
      flowsInto.set(from, into);
    }
  }
  const extraFields = new Map<string, Array<{ name: string; type: ts.Type }>>();
  for (const [from] of flowsInto) {
    const own = typesOf.get(from)?.[0];
    if (!own) continue;
    const seen = new Set<string>([from]);
    const pending = [from];
    const extras: Array<{ name: string; type: ts.Type }> = [];
    while (pending.length > 0) {
      const at = pending.pop()!;
      for (const dst of flowsInto.get(at) ?? []) {
        if (seen.has(dst)) continue;
        seen.add(dst);
        pending.push(dst);
        const wide = typesOf.get(dst)?.[0];
        if (!wide) continue;
        for (const prop of checker.getPropertiesOfType(wide)) {
          if ((prop.flags & ts.SymbolFlags.Optional) === 0 || prop.name.startsWith("__@")) continue;
          if (checker.getPropertyOfType(own, prop.name) || extras.some((e) => e.name === prop.name)) continue;
          extras.push({ name: prop.name, type: checker.getTypeOfSymbol(prop) });
        }
      }
    }
    if (extras.length > 0) extraFields.set(from, extras);
  }
  let classTypes: Map<string, ts.Type[]> | null = null;
  const classTypesOf = (className: string): readonly ts.Type[] => {
    if (!classTypes) {
      classTypes = new Map();
      for (const [name, decl] of declOf) {
        for (const at of [name, ...ancestorsOf(decl)]) classTypes.set(at, [...(classTypes.get(at) ?? []), instanceOf.get(name)!]);
      }
    }
    return classTypes.get(className) ?? [];
  };
  // A class arm likewise gets slots for the optional fields of the shapes it
  // stands in for: a write through the interface lands in the instance, and a
  // read across mixed arms finds the field on every arm.
  const classExtraFields = new Map<string, Array<{ name: string; type: ts.Type }>>();
  const genericExtraFields = new Map<string, Array<{ name: string; type: ts.Type }>>();
  for (const [shapeId, entry] of entries) {
    const wide = typesOf.get(shapeId)?.[0];
    if (!wide) continue;
    const genericStandIns = [...genericInstanceOf].filter(([, t]) => entry.genericArms.includes(t)).map(([name]) => name);
    for (const arm of [...entry.classArms, ...genericStandIns.map((className) => ({ kind: "object", className }) as ObjectType)]) {
      const instance = instanceOf.get(arm.className);
      if (!instance) continue;
      const generic = genericInstanceOf.has(arm.className);
      const key = generic ? lowerer.classNamer(declOf.get(arm.className)!) : arm.className;
      const into = generic ? genericExtraFields : classExtraFields;
      const extras = into.get(key) ?? [];
      for (const prop of checker.getPropertiesOfType(wide)) {
        if ((prop.flags & ts.SymbolFlags.Optional) === 0 || prop.name.startsWith("__@")) continue;
        if (checker.getPropertyOfType(instance, prop.name) || extras.some((e) => e.name === prop.name)) continue;
        // `suggest?()`, which the class lacks and a class below it has as a method: no slot can be both.
        if (tsUntyped() && classTypesOf(arm.className).some((below) => ((checker.getPropertyOfType(below, prop.name)?.flags ?? 0) & (ts.SymbolFlags.Method | ts.SymbolFlags.Accessor)) !== 0)) {
          const symbol = wide.getSymbol();
          if (symbol) openInterfaces.set(symbol, (openInterfaces.get(symbol) ?? new Map<string, string[]>()).set(ACCESSORS, []));
          continue;
        }
        extras.push({ name: prop.name, type: checker.getTypeOfSymbol(prop) });
      }
      if (extras.length > 0) into.set(key, extras);
    }
  }
  if (counting) {
    ica.phases["after visit"] = Math.round(performance.now() - implementsStart);
    ica.phases["total"] = Math.round(performance.now() - icaStart);
    console.error(`scriptc ica-counts ${JSON.stringify({ ...ica, checker: counting.report() })}`);
  }
  const sources = parts.map((part) => part.sf);
  if (tsUntyped()) for (const symbol of [...proxiedInterfaces(sources, checker), ...interfacesMadeEmpty(sources, checker), ...interfacesBehindAnApi(sources, checker), ...interfacesJavaScriptImplements(sources, checker), ...interfacesGivenMappedValues(sources, checker)]) {
    if (process.env.SCRIPTC_DEBUG_ICA) console.error(`ICA-PROXIED ${symbol.name}`);
    openInterfaces.set(symbol, (openInterfaces.get(symbol) ?? new Map<string, string[]>()).set(ACCESSORS, []));
  }
  let named: Map<ts.Symbol, ts.Type[]> | null = null;
  const typesNaming = (symbol: ts.Symbol): readonly ts.Type[] => {
    if (!named) {
      named = new Map();
      for (const [shape, types] of allTypesOf) if (entries.has(shape)) for (const type of types) {
        const alias = type.getAliasSymbol(), of = alias ?? type.getSymbol();
        if (!of || (alias ? type.getAliasTypeArguments().length === 0 : ((type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference) === 0)) continue;
        const list = named.get(of);
        if (list) list.push(type); else named.set(of, [type]);
      }
    }
    return named.get(symbol) ?? [];
  };
  return { entries, typesOf, allTypesOf, brands, typesNaming, classTypesOf, extraFields, classExtraFields, genericExtraFields, openInterfaces, ctx,
    erasesParam: (decl, index) => (openlyMade.get(decl)?.has(index) && openlyTaken.get(decl)?.has(index)) ?? false,
    argumentCount: (decl, index) => argumentCounts(decl)[index] ?? 0,
    mixesArguments: (decl, index) => {
      const bound = decl.typeParameters?.nodes[index]?.constraint, symbol = bound && checker.getTypeFromTypeNode(bound).getSymbol();
      if (!symbol || (symbol.flags & ts.SymbolFlags.Interface) === 0) return false;
      argumentCounts(decl);
      const args = [...(closedArguments?.get(decl)?.[index] ?? [])].filter((arg) => (arg.flags & (ts.TypeFlags.Any | ts.TypeFlags.Never)) === 0);
      return args.some((a) => args.some((b) => a !== b && checker.isTypeAssignableTo(a, b)));
    } };
}
