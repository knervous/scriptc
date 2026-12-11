// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { jsDocTagged, jsSpeculativeReturn, jsTypeIsDescription, surelyKindsFor } from "./lowering/js-speculative-types.js";
import { hasNumberArm, numberTaintFor } from "./lowering/js-number-taint.js";
import { untypedResult } from "./lowering/js-untyped-results.js";
import { keyedId, opaqueModuleId } from "./lowering/stable-names.js";
import { browserTarget, pageOwnedAmong, nativeAnyEnabled, nativeDyn, runtimeModuleId, sharedUnionTagsKept, stripSourceSites, tsUntyped, wasmGcLaneTarget } from "./browser-target.js";
import { InternalCompilerError } from "../errors.js";
import { isCheckerPanic } from "../diagnostics/diagnostic.js";
import * as ts from "./ts7/adapter.js";
import { bodyReadsArguments, bodyReturnsValue } from "./arguments-usage.js";
import type { IrRecordShape, IrType, IrUnionDef, IrUnionDiscriminant } from "../ir/ir.js";
import { FORK_BYTES_ELEMENT_NAME, arrayOf, BOOL, bytesOf, canConvertToDyn, CHILD_T, CRYPTOHASH_T, CRYPTOHMAC_T, DATE_T, DYN, F64, funcOf, isSupportedArrayElem, isSupportedIndexValue, isSupportedMapKey, isSupportedMapValue, isSupportedSetElem, isUnitType, JSVAL, mapOf, NULL_T, PROCSTREAM_T, RUNTIME_EMITTER_CLASS, RUNTIME_ERROR_CLASSES, RUNTIME_STREAM_CLASSES, setOf, STRING, SYMBOL_T, typeEquals, typeKey, sortArms, unionContainerArmsOk, UNDEFINED_T, VOID } from "../ir/ir.js";
import { BIGINT_T } from "../ir/ir.js";
import { literalValues } from "./literal-values.js";
import { remapUnionDiscriminant } from "./union-discriminants.js";

import { isJsSourceFile, isNodeTypesPath } from "./program.js";
import { fallbackDtsPath } from "./dts-paths.js";
import { asyncReturnsEmpty, functionCanReturnUndefined } from "./function-completion.js";
import { accessorSlotProp, recordTextCodecClass } from "../ir/ir.js";
// typeKey moved to ir/ir.ts (the backend needs it too, for per-type
// helper interning); re-exported here so frontend call sites keep their
// import path.
export { typeKey };

/** Empty JS object inference describes no fixed layout. Keep these values
 * in checked storage across fields, parameters and function signatures. */
export function jsOpenObjectType(
  decl: ts.Node | undefined,
  type: IrType,
  shapes: ShapeRegistry,
  unions: UnionRegistry,
): IrType {
  if (!decl || !isJsSourceFile(decl.getSourceFile())) return type;
  const arms = type.kind === "union" ? unions.get(type.unionId)?.arms : [type];
  // A JavaScript slot the checker types null or undefined alone (`const ref = useRef(null)`'s `current`, a binding
  // initialized from it, `let x = void 0`) describes no value yet: JavaScript stores anything there later, as the
  // record rule below says for a unit-only field.
  if (arms?.length && arms.every((arm) => isUnitType(arm) || arm.kind === "void")) return DYN;
  const present = arms?.filter((arm) => arm.kind !== "undefinedT");
  const parameter = ts.isParameter(decl) ? decl : decl.parent && ts.isParameter(decl.parent) ? decl.parent : null;
  // Array parameters in JavaScript also accept typed arrays. Keep
  // their runtime storage at the boundary, including default [] parameters.
  if (parameter && !parameter.dotDotDotToken && present?.length === 1 &&
      present[0]!.kind === "array") return DYN;
  if (parameter && !parameter.dotDotDotToken && present?.length === 1 && present[0]!.kind === "bytes") return DYN;
  // An unannotated JavaScript parameter's object default is a fallback,
  // not a closed class contract. Published code routinely passes another
  // implementation of the same protocol through a boxed callable.
  if (parameter?.initializer && !parameter.type &&
      present?.some((arm) => arm.kind === "object") &&
      arms?.every((arm) => canConvertToDyn(arm, (id) => shapes.get(id), (id) => unions.get(id)))) return DYN;
  if (present?.length !== 1 || present[0]!.kind !== "record") return type;
  const shape = shapes.get(present[0]!.shapeId);
  // JavaScript dictionaries allow missing keys and inherited properties.
  // A typed index slot cannot represent either of those reads faithfully.
  if (shape?.indexValue && !shape.tuple) return DYN;
  const unitOnly = (field: IrType): boolean => isUnitType(field) || field.kind === "void" ||
    field.kind === "union" && unions.get(field.unionId)?.arms.every(isUnitType) === true;
  return shape && !shape.tuple && !shape.indexValue &&
    (shape.fields.length === 0 || shape.fields.some((field) => unitOnly(field.type))) ? DYN : type;
}

/** The ambient TYPE names of the fetch slice. Under --dynamic their
 * values live in the embedded engine and map to island handles (jsval).
 * Static fetch gives Response, RequestInit, AbortController/AbortSignal, response
 * Headers, and the readable Web Streams slice native checked-dynamic
 * handle representations. The Headers constructor itself remains
 * dynamic-only even though response.headers is native.
 * Declaration provenance is checked in mapType so user types with the
 * same names keep their ordinary structural representation. */
export const ISLAND_AMBIENT_TYPES = [
  "Response",
  "Request",
  "ResponseInit",
  "RequestInit",
  "Event",
  "EventTarget",
  "AbortController",
  "AbortSignal",
  "Headers",
  "ReadableStream",
  "ReadableStreamDefaultReader",
  "ReadableStreamDefaultController",
  "ReadableStreamReadResult",
  "ReadableStreamReadValueResult",
  "ReadableStreamReadDoneResult",
] as const;

function isAmbientAbortHandleType(type: ts.Type, ctx: TypeMapperCtx): boolean {
  if (type.isUnionType()) return ts.constituentTypes(type).some((part) => isAmbientAbortHandleType(part, ctx));
  const symbol = type.getSymbol();
  return !!symbol &&
    (symbol.name === "AbortSignal" || symbol.name === "AbortController") &&
    ctx.checker.declarationsOf(symbol).some(
      (d) => (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) && ctx.isStdlibFile(d.getSourceFile()),
    );
}

/** node:util.parseArgs's public and @types/node helper type names. Values
 * behind this surface use the checked-dynamic tree; see mapTypeInner. */
const PARSE_ARGS_DYN_TYPES = new Set([
  "ParseArgsConfig",
  "ParseArgsOptionDescriptor",
  "ParseArgsOptionsConfig",
  "ParseArgsResult",
  "ParseArgsToken",
  "ParsedResults",
  "PreciseParsedResults",
  "ParsedValues",
  "ParsedPositionals",
  "ParsedTokens",
  "ParsedOptionToken",
  "ParsedPositionalToken",
  "PreciseTokenForOptions",
  "TokenForOptions",
  "OptionToken",
  "Token",
]);

/** True for the parseArgs type family that deliberately rides dyn. Exported
 * for the property-read bridge after TypeScript narrows a token union arm. */
export function isParseArgsDynTypeName(name: string): boolean {
  return PARSE_ARGS_DYN_TYPES.has(name);
}

export interface DeclaredOrderPriorityRef {
  rank: readonly number[];
}

export type DeclaredOrderPriority = readonly number[] | DeclaredOrderPriorityRef;

function priorityRank(priority: DeclaredOrderPriority): readonly number[] {
  return Array.isArray(priority) ? priority : (priority as DeclaredOrderPriorityRef).rank;
}

function comparePriority(left: DeclaredOrderPriority, right: DeclaredOrderPriority): number {
  const a = priorityRank(left);
  const b = priorityRank(right);
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** The frontend's record-shape interner. Records are monomorphic structural
 * shapes: fields sorted by name form the canonical identity, and two types
 * with the same canonical field list share one shapeId (and later one C
 * struct). Owned by the Lowerer; `mapType` needs it to intern the object
 * types it encounters, which is why it is threaded through as a parameter. */
/** The data fields of a record's field list declared as a union of string literals (`mode: 'always' | 'night'`), keyed by
 * the list itself as mapRecordTypeInner builds it; ShapeRegistry.intern reads it (closedStringFields). */
export const closedStringFieldsOf = new WeakMap<object, ReadonlySet<string>>();

export class ShapeRegistry {
  /** Existing layouts change only when a recursive placeholder closes. */
  revision = 0;
  /** Per shape, its string fields some interned type declared as a string-literal union, and those some type did not. */
  private readonly closedSeen = new Map<string, Set<string>>();
  private readonly openSeen = new Map<string, Set<string>>();
  /** "<shapeId>.<field>" for each string field every type interned as the shape declared as a union of string literals:
   * a closed set of values, so the backend may intern whatever value it holds (its atom table stays bounded). */
  closedStringFields(): string[] {
    const out: string[] = [];
    for (const [id, names] of this.closedSeen) for (const n of names) if (!this.openSeen.get(id)?.has(n)) out.push(`${id}.${n}`);
    return out.sort();
  }
  private readonly byKey = new Map<string, string>();
  private readonly byId = new Map<string, IrRecordShape>();
  /** Historical emit-order rank of the declaration-order metadata each
   * shape kept. Collection runs at rank 0; retained reachability bodies
   * install their old emit positions while they lower. This lets a body
   * reached after an init replace metadata the worklist encountered first
   * when the old emitter would have lowered that body first. */
  private readonly declaredOrderPriority = new Map<string, DeclaredOrderPriority>();
  private readonly declaredOrderCandidates = new Map<
    string,
    { order: string[]; priority: DeclaredOrderPriority }[]
  >();
  /** Derived shapes whose order is inherited from another shape. The
   * source can settle after the derived shape was interned (notably
   * Partial<T> inside a retained generic body), so refresh the adopted
   * writer after all priority candidates have closed. */
  private readonly derivedDeclaredOrderFinalizers: (() => void)[] = [];
  private currentDeclaredOrderPriority: DeclaredOrderPriority = [0, 0];
  /** All interned shapes in first-seen (`r0`, `r1`, ...) order. */
  readonly shapes: IrRecordShape[] = [];
  /** ts.Types currently being mapped — a BACK-REFERENCE to one of these is
   * the recursive knot (`interface TreeNode { children: TreeNode[] }`):
   * mapType answers a NAMED RECURSIVE SHAPE (recursiveRef) whose fields
   * fill in when the outer frame completes. */
  readonly inProgress = new Set<ts.Type>();
  /** RECURSIVE shape ids, keyed by CHECKER TYPE identity: one shapeId per
   * declaration site (the checker canonicalizes interface/alias types per
   * declaration, and caches generic instantiations, so the same spelling
   * is the same ts.Type). Cross-declaration structural unification exists
   * only through the byKey registration finalizeRecursive performs — a
   * one-level unfolding that references the same knot (`{ next: T }` where
   * `type T = { next: T }`) folds into the knot's id; two INDEPENDENT
   * structurally identical recursive declarations intern as distinct
   * shapes, so values of one fence at the other's slots with the ordinary
   * shape-mismatch diagnostic (tsc admits the assignment; the exact-shape
   * stance reports it — the documented v1 width/assignability consequence
   * of per-declaration identity). */
  /** The identity a recursive shape is keyed under: a generic alias / interface instantiation is its declaration plus its MAPPED type
   * arguments (`Update<S, A>` in an instantiation binding both to dyn is `Update<unknown, unknown>`), whatever checker type object
   * spells it; undefined when the type has no such identity (its checker type object stands). Set by the Lowerer. */
  canonKey: (t: ts.Type) => string | undefined = () => undefined;
  private readonly recIdsByKey = new Map<unknown, string>();
  private idKey(t: ts.Type): unknown { return this.canonKey(t) ?? t; }
  private get recIds(): { get(t: ts.Type): string | undefined; set(t: ts.Type, id: string): void } {
    const ids = this.recIdsByKey;
    return { get: (t) => ids.get(this.idKey(t)), set: (t, id) => { ids.set(this.idKey(t), id); } };
  }
  /** A description of a checker type that survives the order the program is lowered in (printed type, declaration site, mapped type
   * arguments): recursive placeholders are named by it. Set by the Lowerer. */
  describe: (t: ts.Type) => string = () => "";
  /** Each id with a second hash of the key it was made from (keyedId). */
  private readonly idOwners = new Map<string, number>();
  private placeholderId(prefix: string, t: ts.Type, taken: (id: string) => boolean): string {
    const description = `${this.describe(t)}|${this.canonKey(t) ?? ""}`;
    // Two types that still describe alike number the later one: the only name that depends on order.
    for (let n = 0; ; n++) {
      const id = keyedId(this.idOwners, prefix, `rec|${description}${n === 0 ? "" : `|${n}`}`);
      if (!taken(id)) return id;
    }
  }
  /** Placeholder ids minted but not yet finalized: mid-construction, or
   * permanently pending when the outer mapping failed (such shapes are
   * referenced by nothing reachable and prune at module assembly). */
  private readonly pendingRec = new Set<string>();

  /** The interning key of a canonical field list — shared by intern and
   * finalizeRecursive so the two registration paths can never disagree. */
  private keyOf(fields: { name: string; type: IrType }[], tuple: boolean, indexValue?: IrType): string {
    return (
      (tuple ? "tuple!" : "") +
      (indexValue ? `idx<${typeKey(indexValue)}>!` : "") +
      JSON.stringify(fields.map((f) => [f.name, typeKey(f.type)]))
    );
  }

  /** Runs one lowering unit under its historical emit-order rank. Shape
   * ids remain demand-assigned; only first-seen declaration-order metadata
   * uses this rank, because Object.keys/JSON/inspect observe it. */
  withDeclaredOrderPriority<T>(priority: DeclaredOrderPriority, fn: () => T): T {
    const previous = this.currentDeclaredOrderPriority;
    this.currentDeclaredOrderPriority = priority;
    try {
      return fn();
    } finally {
      this.currentDeclaredOrderPriority = previous;
    }
  }

  private adoptDeclaredOrder(shape: IrRecordShape, declaredOrder: string[] | undefined): void {
    if (declaredOrder === undefined) return;
    const accessorOrder = accessorOrders.get(declaredOrder);
    if (accessorOrder) shape.accessorOrder ??= accessorOrder;
    const candidates = this.declaredOrderCandidates.get(shape.id);
    const candidate = { order: declaredOrder, priority: this.currentDeclaredOrderPriority };
    if (candidates) candidates.push(candidate);
    else this.declaredOrderCandidates.set(shape.id, [candidate]);
    const previous = this.declaredOrderPriority.get(shape.id);
    if (previous !== undefined) {
      const c = comparePriority(previous, this.currentDeclaredOrderPriority);
      if (c < 0 || (c === 0 && !earlierSite(declaredOrder, shape.declaredOrder))) return;
    }
    shape.declaredOrder = declaredOrder;
    this.declaredOrderPriority.set(shape.id, this.currentDeclaredOrderPriority);
  }

  /** Mutable generic-instance ranks settle only after reachability closes.
   * Re-choose each shape's first historical writer from the retained
   * candidates before derived metadata and helper bodies finalize. */
  settleDeclaredOrderPriorities(): void {
    for (const [shapeId, candidates] of this.declaredOrderCandidates) {
      let best = candidates[0];
      if (!best) continue;
      for (const candidate of candidates.slice(1)) {
        const c = comparePriority(candidate.priority, best.priority);
        if (c < 0 || (c === 0 && earlierSite(candidate.order, best.order))) best = candidate;
      }
      const shape = this.byId.get(shapeId);
      if (!shape) continue;
      shape.declaredOrder = best.order;
      this.declaredOrderPriority.set(shapeId, best.priority);
    }
    for (const finalize of this.derivedDeclaredOrderFinalizers) finalize();
  }

  /** Tracks a derived shape that inherits its key order unchanged from a
   * source shape. Identity-gating preserves first-writer-wins when an
   * equivalent derived shape was already adopted from another source. */
  inheritDeclaredOrder(shapeId: string, originalOrder: string[], sourceShapeId: string): void {
    this.derivedDeclaredOrderFinalizers.push(
      this.declaredOrderFinalizer(
        shapeId,
        originalOrder,
        () => this.get(sourceShapeId)?.declaredOrder,
      ),
    );
  }

  /** Captures the current historical rank for a derived shape whose order
   * must be recomputed after retained reachability settles its source. */
  declaredOrderFinalizer(
    shapeId: string,
    originalOrder: string[],
    order: () => string[] | undefined,
  ): () => void {
    return () => {
      const shape = this.byId.get(shapeId);
      // Only the writer whose array the shape actually adopted may revise
      // it. Another structurally-equal type at the same historical rank
      // still obeys first-writer-wins.
      if (shape?.declaredOrder !== originalOrder) return;
      const next = order();
      if (next !== undefined) shape.declaredOrder = next;
    };
  }

  /** The shape id a back-reference to an in-progress type resolves to:
   * reuses the type's persistent recursive id or mints a PLACEHOLDER
   * entry (empty fields) the outer frame finalizes. */
  recursiveRef(t: ts.Type): string {
    backReferences++;
    let id = this.recIds.get(t);
    if (id === undefined) {
      const again = this.dropped.get(this.idKey(t));
      if (again !== undefined) {
        id = again;
        this.dropped.delete(this.idKey(t));
        const shape = this.byId.get(id)!, key = this.keyOf(shape.fields, false, shape.indexValue);
        if (this.byKey.get(key) === id) this.byKey.delete(key);
        shape.fields = [];
        delete shape.indexValue;
      } else {
        id = this.placeholderId("r", t, (candidate) => this.byId.has(candidate));
        const shape: IrRecordShape = { id, fields: [] };
        this.byId.set(id, shape);
        this.shapes.push(shape);
      }
      this.recIds.set(t, id);
      this.pendingRec.add(id);
    }
    return id;
  }

  /** The FINALIZED recursive shape for a checker type — undefined while
   * never mapped, mid-construction, or permanently failed. */
  recursiveShapeFor(t: ts.Type): string | undefined {
    const id = this.recIds.get(t);
    return id !== undefined && !this.pendingRec.has(id) ? id : undefined;
  }

  /** Ids taken back from their types (a frame that closed without filling its placeholder, and the recursive types finished
   * inside it): the type's next back-reference starts over under the same id. */
  private readonly dropped = new Map<unknown, string>();
  dropRecursive(key: unknown): void {
    const id = this.recIdsByKey.get(key);
    if (id === undefined) return;
    this.recIdsByKey.delete(key);
    this.dropped.set(key, id);
  }
  dropPending(t: ts.Type): void { this.dropRecursive(this.idKey(t)); }

  /** True when a back-reference minted a placeholder for `t` that the
   * outer frame has not (yet) finalized. */
  recursivePending(t: ts.Type): boolean {
    const id = this.recIds.get(t);
    return id !== undefined && this.pendingRec.has(id);
  }

  /** True while `id` is a recursive placeholder whose outer frame has not finalized it (its field list is still empty). */
  isPending(id: string): boolean {
    return this.pendingRec.has(id);
  }

  private readonly finalizeHooks = new Map<string, Array<() => void>>();
  /** Runs `hook` once placeholder `id` has its fields (at once when it already does). */
  whenFinalized(id: string, hook: () => void): void {
    if (!this.pendingRec.has(id)) {
      hook();
      return;
    }
    const hooks = this.finalizeHooks.get(id) ?? [];
    hooks.push(hook);
    this.finalizeHooks.set(id, hooks);
  }

  /** Completes a recursive placeholder with its computed field list and
   * registers the structural key (first writer wins — the key may already
   * belong to a structurally identical shape; the recursive id stays
   * authoritative for its own checker type either way). */
  finalizeRecursive(t: ts.Type, fields: { name: string; type: IrType }[], indexValue?: IrType, declaredOrder?: string[]): string {
    const id = this.recIds.get(t);
    if (id === undefined) throw new InternalCompilerError("shape registry bug: finalizeRecursive without a placeholder");
    if (this.pendingRec.has(id)) {
      const shape = this.byId.get(id)!;
      shape.fields = fields;
      if (indexValue) shape.indexValue = indexValue;
      this.adoptDeclaredOrder(shape, declaredOrder);
      this.pendingRec.delete(id);
      this.revision++;
      const knot = this.idKey(t);
      closedKnots.push(() => this.dropRecursive(knot));
      const key = this.keyOf(fields, false, indexValue);
      if (!this.byKey.has(key)) this.byKey.set(key, id);
      const hooks = this.finalizeHooks.get(id);
      this.finalizeHooks.delete(id);
      for (const hook of hooks ?? []) hook();
    }
    return id;
  }

  /** Interns a canonical (name-sorted) field list, returning its shapeId.
   * `tuple` shapes (fields "0".."n-1" from a tuple type) intern SEPARATELY
   * from structurally identical numeric-keyed object records: the flag is
   * part of the identity because the two serialize differently (a tuple is
   * a JSON array, an object a JSON object). A string index signature's
   * value type (`indexValue`) is part of the identity too: the same
   * declared fields with and without an overflow portion — or with
   * differently-typed ones — are different structs. */
  intern(fields: { name: string; type: IrType }[], tuple = false, indexValue?: IrType, declaredOrder?: string[],): string {
    const key = this.keyOf(fields, tuple, indexValue);
    let id = this.byKey.get(key);
    const closed = closedStringFieldsOf.get(fields);
    const noteClosed = (shapeId: string): void => {
      for (const f of fields) if (f.type.kind === "string") {
        const into = closed?.has(f.name) ? this.closedSeen : this.openSeen;
        let set = into.get(shapeId);
        if (!set) into.set(shapeId, (set = new Set()));
        set.add(f.name);
      }
    };
    if (id === undefined) {
      id = keyedId(this.idOwners, "r", key);
      const shape: IrRecordShape = {
        id,
        fields,
        ...(tuple ? { tuple: true as const } : {}),
        ...(indexValue ? { indexValue } : {}),
        // First-seen declaration order — metadata, NOT identity (see the
        // IrRecordShape doc): a later structurally-equal type keeps the
        // first one's order.
        ...(declaredOrder ? { declaredOrder } : {}),
      };
      const accessorOrder = declaredOrder && accessorOrders.get(declaredOrder);
      if (accessorOrder) shape.accessorOrder = accessorOrder;
      this.byKey.set(key, id);
      this.byId.set(id, shape);
      this.shapes.push(shape);
      if (declaredOrder !== undefined) {
        this.declaredOrderCandidates.set(id, [
          { order: declaredOrder, priority: this.currentDeclaredOrderPriority },
        ]);
        this.declaredOrderPriority.set(id, this.currentDeclaredOrderPriority);
      }
    } else {
      this.adoptDeclaredOrder(this.byId.get(id)!, declaredOrder);
    }
    noteClosed(id);
    return id;
  }

  get(shapeId: string): IrRecordShape | undefined {
    return this.byId.get(shapeId);
  }
}

/** The frontend's union interner — mirrors ShapeRegistry. A union's
 * canonical identity includes its typeKey-sorted arms and literal
 * discriminator contract. An arm's index in that list IS its runtime tag.
 * Owned by the Lowerer; threaded through mapType like ShapeRegistry. */
/** The tag field of a union whose members have several record layouts each (interfaceClassArms): no literal names one
 * arm, so the union has no discriminator, but each names one member. `arms` has that member's record arms by the JSON
 * key of its literal, the one an object literal builds first. */
export interface SharedUnionTags { field: string; arms: Map<string, IrType[]> }

export class UnionRegistry {
  private readonly sharedTags = new Map<string, SharedUnionTags | null>();
  sharedTagsOf(unionId: string): SharedUnionTags | undefined {
    return this.sharedTags.get(unionId) ?? undefined;
  }
  /** Two checker types can intern to one union: a literal they give to different arms names none. */
  noteSharedTags(unionId: string, tags: SharedUnionTags | undefined): void {
    if (!tags || !sharedUnionTagsKept()) return;
    const known = this.sharedTags.get(unionId);
    if (known === undefined) { this.sharedTags.set(unionId, { field: tags.field, arms: new Map(tags.arms) }); return; }
    if (known === null) return;
    if (known.field !== tags.field) { this.sharedTags.set(unionId, null); return; }
    for (const [value, arms] of tags.arms) {
      const before = known.arms.get(value);
      if (before === undefined) known.arms.set(value, arms);
      else if (before.length !== arms.length || !arms.every((arm) => before.some((other) => typeEquals(arm, other)))) known.arms.set(value, []);
    }
  }

  /** Existing arm/discriminator contracts change when a placeholder closes. */
  revision = 0;
  private readonly byKey = new Map<string, string>();
  private readonly byId = new Map<string, IrUnionDef>();
  private readonly armTags = new Map<string, Map<string, number[]>>();
  /** All interned unions in first-seen (`u0`, `u1`, ...) order. */
  readonly unions: IrUnionDef[] = [];
  /** ts.Types currently being mapped — a back-reference to one is the
   * recursive knot passing through a union (`type Tree = Leaf | Branch`
   * whose Branch arm carries `Tree[]`, the optional field `a?: A` of a
   * mutually recursive pair): mapType answers a NAMED RECURSIVE UNION
   * (recursiveRef) whose arms fill in when the outer frame completes. */
  readonly inProgress = new Set<ts.Type>();
  /** Recursive unions that are dyn as a whole. */
  readonly untypedKnots = new Set<ts.Type>();
  /** Recursive union ids, keyed by checker type identity — the
   * ShapeRegistry.recIds story exactly (per-declaration identity, byKey
   * folding one-level unfoldings in). */
  /** The identity a recursive union is keyed under: the keys of its constituents when every one has a stable identity (a generic
   * alias / interface instantiation by declaration + mapped arguments, a primitive or unit by name); undefined otherwise. */
  canonKey: (t: ts.Type) => string | undefined = () => undefined;
  private readonly recIdsByKey = new Map<unknown, string>();
  private idKey(t: ts.Type): unknown { return this.canonKey(t) ?? t; }
  private get recIds(): { get(t: ts.Type): string | undefined; set(t: ts.Type, id: string): void } {
    const ids = this.recIdsByKey;
    return { get: (t) => ids.get(this.idKey(t)), set: (t, id) => { ids.set(this.idKey(t), id); } };
  }
  /** A description of a checker type that survives the order the program is lowered in (printed type, declaration site, mapped type
   * arguments): recursive placeholders are named by it. Set by the Lowerer. */
  describe: (t: ts.Type) => string = () => "";
  /** Each id with a second hash of the key it was made from (keyedId). */
  private readonly idOwners = new Map<string, number>();
  private placeholderId(prefix: string, t: ts.Type, taken: (id: string) => boolean): string {
    const description = `${this.describe(t)}|${this.canonKey(t) ?? ""}`;
    // Two types that still describe alike number the later one: the only name that depends on order.
    for (let n = 0; ; n++) {
      const id = keyedId(this.idOwners, prefix, `rec|${description}${n === 0 ? "" : `|${n}`}`);
      if (!taken(id)) return id;
    }
  }
  private readonly pendingRec = new Set<string>();
  /** Recursive placeholders that closed with a single arm: the arm stands for them (a single-arm union is never a type). */
  readonly collapsed = new Map<string, IrType>();

  /** Closes a recursive placeholder whose references the caller rewrote to `arm`: the id lingers as a dead two-arm entry (ids are positional). */
  retireSingleArm(id: string, arm: IrType): void {
    this.collapsed.set(id, arm);
    this.byId.get(id)!.arms = [arm, UNDEFINED_T];
    this.armTags.delete(id);
    this.revision++;
  }

  /** The union id a back-reference to an in-progress union resolves to:
   * reuses the type's persistent recursive id or mints a PLACEHOLDER
   * entry (empty arms) the outer frame finalizes. */
  recursiveRef(t: ts.Type): string {
    backReferences++;
    let id = this.recIds.get(t);
    if (id === undefined) {
      const again = this.dropped.get(this.idKey(t));
      if (again !== undefined) {
        id = again;
        this.dropped.delete(this.idKey(t));
        const def = this.byId.get(id)!, key = JSON.stringify([def.arms.map(typeKey), def.discriminant]);
        if (this.byKey.get(key) === id) this.byKey.delete(key);
        def.arms.length = 0;
        delete def.discriminant;
        this.armTags.delete(id);
        this.collapsed.delete(id);
      } else {
        id = this.placeholderId("u", t, (candidate) => this.byId.has(candidate));
        const def: IrUnionDef = { id, arms: [] };
        this.byId.set(id, def);
        this.unions.push(def);
      }
      this.recIds.set(t, id);
      this.pendingRec.add(id);
    }
    return id;
  }

  /** The FINALIZED recursive union for a checker type — undefined while
   * never mapped, mid-construction, or permanently failed. */
  recursiveUnionFor(t: ts.Type): string | undefined {
    const id = this.recIds.get(t);
    return id !== undefined && !this.pendingRec.has(id) ? id : undefined;
  }

  /** Ids taken back from their types (a frame that closed without filling its placeholder, and the recursive types finished
   * inside it): the type's next back-reference starts over under the same id. */
  private readonly dropped = new Map<unknown, string>();
  dropRecursive(key: unknown): void {
    const id = this.recIdsByKey.get(key);
    if (id === undefined) return;
    this.recIdsByKey.delete(key);
    this.dropped.set(key, id);
  }
  dropPending(t: ts.Type): void { this.dropRecursive(this.idKey(t)); }

  /** True when a back-reference minted a placeholder for `t` that the
   * outer frame has not (yet) finalized. */
  recursivePending(t: ts.Type): boolean {
    const id = this.recIds.get(t);
    return id !== undefined && this.pendingRec.has(id);
  }

  /** Completes a recursive placeholder with its canonical arm list and
   * registers the structural key (first writer wins, like shapes). */
  finalizeRecursive(t: ts.Type, arms: IrType[], discriminant?: IrUnionDiscriminant): string {
    const id = this.recIds.get(t);
    if (id === undefined) throw new InternalCompilerError("union registry bug: finalizeRecursive without a placeholder");
    if (this.pendingRec.has(id)) {
      const def = this.byId.get(id)!;
      def.arms.push(...arms);
      if (discriminant) def.discriminant = discriminant;
      this.pendingRec.delete(id);
      this.armTags.delete(id);
      this.revision++;
      const knot = this.idKey(t);
      closedKnots.push(() => this.dropRecursive(knot));
      const key = JSON.stringify([arms.map(typeKey), discriminant]);
      if (!this.byKey.has(key)) this.byKey.set(key, id);
      const hooks = this.finalizeHooks.get(id);
      this.finalizeHooks.delete(id);
      for (const hook of hooks ?? []) hook();
    }
    return id;
  }

  private readonly waitingByParts = new Map<string, { id: string; refs: IrType[] }>();
  /** A union of `own` arms and of placeholders that have none yet, where a type parameter decides the parts (`V | undefined`
   * in a generic class, which is one checker type for every instance of it): known by its parts, never by the checker type.
   * Each reference becomes the interned union of the same arms once the parts have theirs. */
  waitingUnion(t: ts.Type, own: readonly IrType[], parts: readonly string[]): IrType {
    backReferences++;
    const key = JSON.stringify([own.map(typeKey).sort(), [...new Set(parts)].sort()]);
    let waiting = this.waitingByParts.get(key);
    if (waiting === undefined) {
      const made = { id: this.placeholderId("u", t, (candidate) => this.byId.has(candidate)), refs: [] as IrType[] };
      waiting = made;
      const def: IrUnionDef = { id: made.id, arms: [] };
      this.byId.set(made.id, def);
      this.unions.push(def);
      this.pendingRec.add(made.id);
      this.waitingByParts.set(key, made);
      const finish = (): void => {
        if (!this.pendingRec.has(made.id) || parts.some((id) => this.pendingRec.has(id))) return;
        const all = new Map<string, IrType>(own.map((arm) => [typeKey(arm), arm]));
        for (const id of parts) for (const arm of this.byId.get(id)!.arms) all.set(typeKey(arm), arm);
        const arms = sortArms([...all.values()]);
        this.waitingByParts.delete(key);
        this.pendingRec.delete(made.id);
        this.revision++;
        def.arms.push(...arms);
        const armsKey = JSON.stringify([arms.map(typeKey), undefined]);
        const same = this.byKey.get(armsKey);
        if (arms.length === 1) this.retireSingleArm(made.id, arms[0]!);
        else if (same === undefined) this.byKey.set(armsKey, made.id);
        const answer: IrType = arms.length === 1 ? arms[0]! : { kind: "union", unionId: same ?? made.id };
        for (const ref of made.refs) {
          for (const field of Object.keys(ref)) delete (ref as unknown as Record<string, unknown>)[field];
          Object.assign(ref, answer);
        }
        const hooks = this.finalizeHooks.get(made.id);
        this.finalizeHooks.delete(made.id);
        for (const hook of hooks ?? []) hook();
      };
      for (const id of parts) this.whenFinalized(id, finish);
    }
    const ref: IrType = { kind: "union", unionId: waiting.id };
    waiting.refs.push(ref);
    return ref;
  }

  /** A placeholder whose arms are not known yet (its frame is still open). */
  isPending(id: string): boolean {
    return this.pendingRec.has(id);
  }

  private readonly finalizeHooks = new Map<string, Array<() => void>>();
  /** Runs `hook` once placeholder `id` has its arms. */
  whenFinalized(id: string, hook: () => void): void {
    if (!this.pendingRec.has(id)) {
      hook();
      return;
    }
    const hooks = this.finalizeHooks.get(id) ?? [];
    hooks.push(hook);
    this.finalizeHooks.set(id, hooks);
  }

  /** Interns canonical arms and discriminator cases, returning their unionId. */
  intern(arms: IrType[], discriminant?: IrUnionDiscriminant): string {
    const key = JSON.stringify([arms.map(typeKey), discriminant]);
    let id = this.byKey.get(key);
    if (id === undefined) {
      id = keyedId(this.idOwners, "u", key);
      const def: IrUnionDef = { id, arms, ...(discriminant ? { discriminant } : {}) };
      this.byKey.set(key, id);
      this.byId.set(id, def);
      this.unions.push(def);
    }
    return id;
  }

  /** An exact arm transformation keeps the source's semantic variants. */
  transform(source: IrUnionDef, arms: IrType[]): string {
    const id = this.intern(arms, remapUnionDiscriminant(source, arms));
    const shared = source.discriminant ? undefined : this.sharedTagsOf(source.id);
    if (shared && id !== source.id) {
      const kept = [...shared.arms].map(([value, owners]): [string, IrType[]] => [value, owners.filter((owner) => arms.some((arm) => typeEquals(arm, owner)))]);
      this.noteSharedTags(id, { field: shared.field, arms: new Map(kept.filter(([, owners]) => owners.length > 0)) });
    }
    return id;
  }

  get(unionId: string): IrUnionDef | undefined {
    return this.byId.get(unionId);
  }

  /** Index large arm lists once. Exact equality still resolves type-key
   * collisions, including optional function ABI flags. */
  armTag(unionId: string, arm: IrType): number {
    const def = this.byId.get(unionId);
    if (!def) return -1;
    if (def.arms.length < 8) return def.arms.findIndex((candidate) => typeEquals(candidate, arm));
    let tags = this.armTags.get(unionId);
    if (!tags) {
      tags = new Map<string, number[]>();
      def.arms.forEach((candidate, tag) => {
        const key = typeKey(candidate);
        const previous = tags!.get(key);
        if (previous) previous.push(tag);
        else tags!.set(key, [tag]);
      });
      this.armTags.set(unionId, tags);
    }
    return tags.get(typeKey(arm))?.find((tag) => typeEquals(def.arms[tag]!, arm)) ?? -1;
  }
}

/** Human-readable rendering of an IrType for diagnostics (records expand to
 * their canonical field list, unions to their arms; `checker.typeToString`
 * can't — it never sees IR types). Bound the traversal as well as its output:
 * cycle detection alone still expands a shared acyclic graph exponentially.
 * The same budget covers every sibling, and deep wrapper chains truncate
 * before exhausting the JS stack. Small types retain their full spelling. */
export function formatIrType(t: IrType, shapes: ShapeRegistry, unions: UnionRegistry, seen: Set<string> = new Set()): string {
  const maxLength = 4096;
  const maxDepth = 32;
  let output = "";
  let truncated = false;
  const append = (text: string): void => {
    if (truncated) return;
    // Reserve the marker so a full buffer can always report truncation.
    const remaining = maxLength - 3 - output.length;
    if (text.length > remaining) {
      output += text.slice(0, remaining) + "...";
      truncated = true;
    } else {
      output += text;
    }
  };
  const list = (types: readonly IrType[], separator: string, depth: number): void => {
    for (let i = 0; i < types.length && !truncated; i++) {
      if (i > 0) append(separator);
      visit(types[i]!, depth);
    }
  };
  const visit = (t: IrType, depth: number): void => {
    if (truncated) return;
    if (depth >= maxDepth) return append("...");
    const child = (type: IrType): void => visit(type, depth + 1);
    switch (t.kind) {
      case "f64":
        return append("number");
      case "string":
        return append("string");
      case "bool":
        return append("boolean");
      case "dyn":
        return append("unknown");
      case "caught":
        // What tsc calls the binding; the fence messages carry the real story.
        return append("unknown");
      case "void":
        return append("void");
      case "undefinedT":
        return append("undefined");
      case "nullT":
        return append("null");
      case "array": {
        // Union/func elements need the parens TS syntax would ("(number |
        // string)[]" — without them the [] reads as binding to the last arm).
        const parens = t.elem.kind === "union" || t.elem.kind === "func";
        if (parens) append("(");
        child(t.elem);
        return append(parens ? ")[]" : "[]");
      }
      case "bytes":
        // The u8 kind reads as Uint8Array (Buffer maps here too — one
        // runtime representation; the message stays honest either way).
        return append(FORK_BYTES_ELEMENT_NAME[t.elem]);
      case "map":
        append("Map<");
        child(t.key);
        append(", ");
        child(t.value);
        return append(">");
      case "set":
        append("Set<");
        child(t.elem);
        return append(">");
      case "func":
        append("(");
        list(t.params, ", ", depth + 1);
        append(") => ");
        return child(t.ret);
      case "object":
        // Runtime-provided error classes carry '%'-prefixed IR names
        // ("%Error") so user classes can never collide; diagnostics show the
        // source-level name.
        return append(t.className.startsWith("%") ? t.className.slice(1) : t.className);
      case "classval":
        // The static side, in TS's own spelling.
        append("typeof ");
        return append(t.className.startsWith("%") ? t.className.slice(1) : t.className);
      case "record": {
        const shape = shapes.get(t.shapeId);
        if (!shape) return append(`{ /* unknown shape ${t.shapeId} */ }`);
        const codec = recordTextCodecClass(shape);
        if (codec !== null) return append(codec);
        if (seen.has(t.shapeId)) return append("..."); // the recursive knot
        seen.add(t.shapeId);
        try {
          if (shape.tuple) {
            const byIndex = [...shape.fields].sort((a, b) => Number(a.name) - Number(b.name));
            append("[");
            for (let i = 0; i < byIndex.length && !truncated; i++) {
              if (i > 0) append(", ");
              child(byIndex[i]!.type);
            }
            return append("]");
          }
          if (shape.fields.length === 0 && !shape.indexValue) return append("{}");
          append("{ ");
          for (let i = 0; i < shape.fields.length && !truncated; i++) {
            if (i > 0) append("; ");
            const f = shape.fields[i]!;
            // Accessor slots print in TS's accessor spelling, not the
            // reserved '%'-field encoding.
            const slot = accessorSlotProp(f.name);
            if (slot && f.type.kind === "func") {
              append(slot.kind === "get" ? "get " : "set ");
              append(slot.prop);
              if (slot.kind === "get") {
                append("(): ");
                child(f.type.ret);
              } else {
                append("(");
                child(f.type.params[0] ?? VOID);
                append(")");
              }
            } else {
              append(f.name);
              append(": ");
              child(f.type);
            }
          }
          if (shape.indexValue) {
            if (shape.fields.length > 0) append("; ");
            append("[key: string]: ");
            child(shape.indexValue);
          }
          return append(" }");
        } finally {
          seen.delete(t.shapeId); // sibling occurrences still expand
        }
      }
      case "union": {
        const def = unions.get(t.unionId);
        if (!def) return append(`/* union ${t.unionId} */`);
        if (seen.has(t.unionId)) return append("..."); // the recursive knot
        seen.add(t.unionId);
        try {
          return list(def.arms, " | ", depth + 1);
        } finally {
          seen.delete(t.unionId);
        }
      }
      case "jsval":
        return append("any");
      case "regex":
        return append("RegExp");
      case "date":
        return append("Date");
      case "url":
        return append("URL");
      case "searchParams":
        return append("URLSearchParams");
      case "symbol":
        return append("symbol");
      case "bigint":
        return append("bigint");
      case "stats":
        return append("Stats");
      case "fileHandle":
        return append("FileHandle");
      case "spawnRes":
        return append("SpawnSyncReturns");
      case "child":
        return append("ChildProcess");
      case "netServer":
        return append("Server");
      case "netSocket":
        return append("Socket");
      case "http2Session":
        return append("Http2Session");
      case "http2Stream":
        return append("Http2Stream");
      case "dgramSocket":
        return append("dgram.Socket");
      case "testCtx":
        return append("TestContext");
      case "httpReq":
        return append("IncomingMessage");
      case "httpRes":
        return append("ServerResponse");
      case "httpClientReq":
        return append("ClientRequest");
      case "secureCtx":
        return append("SecureContext");
      case "cryptoHash":
        return append("Hash");
      case "cryptoHmac":
        return append("Hmac");
      case "fsWatcher":
        return append("FSWatcher");
      case "childStream":
        return append("Readable");
      case "childWriter":
        return append("Writable");
      case "procStream":
        return append("WriteStream");
      case "v128":
        return append("v128");
      case "dir":
        return append("Dir");
      // Upstream's NaN-boxed dynamic-tier word: never produced by this frontend.
      case "jsword":
        return append("unknown");
      // Upstream's fs.BigIntStats snapshot: never produced by this frontend.
      case "bigintStats":
        return append("BigIntStats");
      // Upstream's fs.mkdtempDisposableSync result, fs.watch's async iterator events and fs.watchFile's
      // StatWatcher: never produced by this frontend.
      case "mkdtempResult":
        return append("DisposableTempDir");
      case "watchEvents":
        return append("AsyncIterator<FileChangeInfo>");
      case "statWatcher":
        return append("StatWatcher");
      case "moduleNs":
        append("module namespace '");
        // Production builds (stripSourceSites): the runtime text names no file, so a namespace prints as the same
        // opaque hash its runtime id takes (the wasmgc emitter's moduleIdText).
        append(stripSourceSites() && t.moduleId.startsWith("file:") ? opaqueModuleId(t.moduleId) : runtimeModuleId(t.moduleId));
        return append("'");
      case "promise":
        append("Promise<");
        child(t.inner);
        return append(">");
      case "generator":
        append(t.async ? "AsyncGenerator<" : "Generator<");
        list([t.yieldT, t.retT, t.nextT], ", ", depth + 1);
        return append(">");
      default: {
        const _exhaustive: never = t;
        void _exhaustive;
        throw new InternalCompilerError("unreachable");
      }
    }
  };
  visit(t, 0);
  return output;
}

/** True when the declaration sits inside `declare module "<name>"` (or
 * its node:-prefixed twin) — the disambiguator for builtin-module type
 * names that repeat across modules (net.Server vs http.Server). Both
 * @types/node and the shipped fallback declare builtins this way. */
/** ES OrdinaryOwnPropertyKeys order over string keys: canonical array
 * indices (the exact string spelling of an integer in [0, 2^32-1)) come
 * first in ascending numeric order, everything else follows in the given
 * (insertion/declaration) order. This is JS's enumeration order for the
 * objects records model — Object.keys, JSON.stringify, spread, inspect. */
function esOwnKeyOrder(names: string[]): string[] {
  const isArrayIndex = (name: string): boolean => {
    const n = Number(name);
    return Number.isInteger(n) && n >= 0 && n < 4294967295 && String(n) === name;
  };
  const indices = names.filter(isArrayIndex).sort((a, b) => Number(a) - Number(b));
  return indices.length === 0 ? names : [...indices, ...names.filter((n) => !isArrayIndex(n))];
}

/** worker_threads' Worker, MessagePort, MessageChannel and BroadcastChannel
 * on the native lane: owned runtime handles (scr_worker*.c) that keep their
 * live object representation (DYN) wherever they are stored, and whose
 * members dispatch on that handle. The globals are the same classes, which
 * the fallback declarations declare beside the module. WasmGC lanes keep
 * their own page classes and are untouched. */
export function isWorkerHandleSymbol(
  symbol: ts.Symbol | undefined,
  ctx: Pick<TypeMapperCtx, "checker" | "isStdlibFile">,
): boolean {
  if (symbol === undefined || wasmGcLaneTarget()) return false;
  const name = symbol.name;
  if (name !== "Worker" && name !== "MessagePort" && name !== "MessageChannel" && name !== "BroadcastChannel") return false;
  return ctx.checker.declarationsOf(symbol).some(
    (d) =>
      (ts.isClassDeclaration(d) || ts.isInterfaceDeclaration(d)) &&
      ctx.isStdlibFile(d.getSourceFile()) &&
      (isDeclaredInAmbientModule(d, "worker_threads") ||
        (name !== "Worker" && d.getSourceFile().fileName === fallbackDtsPath())),
  );
}

/** A type that is a worker handle, a nullable one, or an array of them. */
export function isWorkerHandleType(
  type: ts.Type,
  ctx: Pick<TypeMapperCtx, "checker" | "isStdlibFile">,
): boolean {
  const members = type.isUnionType() ? ts.constituentTypes(type) : [type];
  let handle = false;
  for (const member of members) {
    if (member.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) continue;
    if (ctx.checker.isArrayType(member)) {
      const element = ctx.checker.getTypeArguments(member as ts.TypeReference)[0];
      if (element === undefined || !isWorkerHandleType(element, ctx)) return false;
    } else if (!isWorkerHandleSymbol(member.getSymbol(), ctx)) {
      return false;
    }
    handle = true;
  }
  return handle;
}

function isDeclaredInAmbientModule(d: ts.Declaration, name: string): boolean {
  let node: ts.Node | undefined = d.parent;
  while (node) {
    if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
      const spec = node.name.text;
      return spec === name || spec === `node:${name}`;
    }
    node = node.parent;
  }
  return false;
}

/** True when the declaration's nearest enclosing namespace is `name`
 * (`declare global { namespace NodeJS { ... } }` — the NodeJS-global
 * interfaces @types/node declares outside any ambient module). */
function isDeclaredInAmbientNamespace(d: ts.Declaration, name: string): boolean {
  let node: ts.Node | undefined = d.parent;
  while (node) {
    if (ts.isModuleDeclaration(node) && ts.isIdentifier(node.name)) {
      return node.name.text === name;
    }
    node = node.parent;
  }
  return false;
}

/** True when a type contains a record anywhere (the trigger for the
 * shape-mismatch diagnostic SC2002 — non-record mismatches are tsc's or
 * the validator's business). */
export function containsRecord(t: IrType): boolean {
  switch (t.kind) {
    case "record":
      return true;
    case "array":
      return containsRecord(t.elem);
    case "func":
      return t.params.some(containsRecord) || containsRecord(t.ret);
    default:
      // Unions deliberately return false: a union-involving mismatch has its
      // own diagnostic (SC2003 via containsUnion), not the record one.
      return false;
  }
}

/** True when a type contains a union anywhere reachable without a registry
 * (the trigger for the union-mismatch diagnostic SC2003 — e.g. a value
 * narrowed to a SUB-union flowing into the full union's slot, which would
 * need a runtime re-tag). */
export function containsUnion(t: IrType): boolean {
  switch (t.kind) {
    case "union":
      return true;
    case "array":
      return containsUnion(t.elem);
    case "func":
      return t.params.some(containsUnion) || containsUnion(t.ret);
    default:
      return false;
  }
}

/** ts.Type → IrType. Returns null for anything outside the supported
 * surface; the caller (badType) classifies the shape and reports the
 * matching type fence — SC2005 generic signatures, SC2006 index
 * signatures, SC2007 overloads, SC2008 intersections, SC2009 component
 * fences, SC2020 library types, SC2001 for the remainder — with
 * checker.typeToString.
 *
 * Literal types are widened FIRST (`const x = 1` has type `1`, `true` has
 * type `true`; internally `boolean` is the union `true | false`) — mapping
 * without widening is the classic bug this function exists to centralize.
 *
 * `ctx.shapes` is the Lowerer's shape registry: object types over data
 * properties intern their canonical shape there and map to
 * `{ kind: "record", shapeId }`.
 */
/** Computes the program-wide IR name for a class declaration. Injected by
 * the Lowerer so type mapping and lowering agree on qualified names in
 * multi-file programs (two files may each declare `class Point`). */
export type ClassNamer = (decl: ts.ClassLikeDeclaration) => string;

/** Resolves a type-parameter ts.Type to a concrete IR type, or null when it
 * isn't one / isn't bound. Injected by the Lowerer while it instantiates a
 * generic function body (monomorphization): inside the body the checker
 * reports the UNSUBSTITUTED types (`T`, `T[]`, `{ v: T }`), so the
 * substitution has to happen inside mapType's recursion — carried by the
 * TypeMapperCtx exactly like ClassNamer. */
export type TypeParamResolver = (t: ts.Type) => IrType | null;

/** Resolves a type-parameter ts.Type to the CHECKER type it is bound to in
 * the current instantiation, or null. The ts-level twin of
 * TypeParamResolver, needed where the IR type has already lost information
 * mapType's widening discipline drops: `T[K]` inside a generic body resolves
 * through the BOUND checker types (K's literal names the property), which no
 * IrType binding can carry. */
export type TypeParamTsResolver = (t: ts.Type) => ts.Type | null;

/** Everything mapType needs besides the type itself: the checker, the two
 * interners (owned by the Lowerer), and the Lowerer-injected hooks. Built
 * once per Lowerer and threaded through the recursion — adding a hook means
 * one new field here, not a new parameter at every call site. */
export interface TypeMapperCtx {
  checker: ts.TypeChecker;
  shapes: ShapeRegistry;
  unions: UnionRegistry;
  classNamer: ClassNamer;
  /** Whether a class expression is a class over a page constructor or a built-in collection (page-class-base.ts): no
   * program class, so its instances and its value are untyped. */
  pageClass?: (decl: ts.ClassExpression) => boolean;
  resolveTypeParam?: TypeParamResolver;
  /** The ts-level twin of resolveTypeParam (bound CHECKER types), consulted
   * only where literal identity matters — indexed accesses (`T[K]`) inside
   * generic bodies whose K is bound to a literal key. */
  resolveTypeParamTs?: TypeParamTsResolver;
  /** Whether a class can have no instances, so that its type only describes objects (twin-classes.ts). */
  hasNoInstances?: (decl: ts.ClassLikeDeclaration) => boolean;
  /** Whether a class's type also stands for plain objects with its fields, so that it is untyped (twin-classes.ts). */
  takesPlainObjects?: (decl: ts.ClassLikeDeclaration) => boolean;
  /** The class whose instances a class's type stands for (twin-classes.ts). */
  instancesOf?: (decl: ts.ClassLikeDeclaration) => ts.ClassLikeDeclaration;
  /** A record member's type with the null or undefined the program stores in it past its declared type (null-slots.ts). */
  heldMember?: (member: ts.Symbol, type: IrType) => IrType;
  /** GENERIC program classes (monomorphization by flow): the mapping of a
   * concrete instantiation reference (`Box<number>`) — the Lowerer
   * registers/reuses the instantiation (`Box%0`) and answers its object
   * type; null when a type argument doesn't map, the cap tripped, or the
   * family never collected. The argument mapper retains substitutions from
   * class-derived interfaces as well as the current function bindings.
   * Absent in checkers with no lowering attached (generic instance types
   * stay unmapped there). */
  genericClassInstance?: (decl: ts.ClassLikeDeclaration, typeRef: ts.Type, mapArgument: (type: ts.Type) => IrType | null) => IrType | null;
  /** MIXIN class nodes (the class inside a mixin function): one shared
   * AST node, one instantiation per call site — the node's instance type
   * resolves to the instantiation CURRENTLY collecting/lowering (`this`
   * inside members, self-referential member types), null outside any
   * mixin context (the type alone cannot name a call site). */
  mixinClassInstance?: (decl: ts.ClassLikeDeclaration) => IrType | null;
  localClassInstance?: (decl: ts.ClassLikeDeclaration) => IrType | null;
  /** MIXIN instance INTERSECTIONS (`Tagged.C & Derived` — values built
   * through a mixin result): resolved by chain structure to the unique
   * pinned instantiation they describe; null when ambiguous or when no
   * part names a mixin class node (lower-mixins.ts). */
  mixinIntersectionInstance?: (widened: ts.Type) => IrType | null;
  /** True for the STANDARD LIBRARY's files — the shipped ambient .d.ts or a
   * lib.*.d.ts bundled with typescript (program.isSourceFileDefaultLibrary).
   * Map/RegExp/Promise recognition needs declaration provenance: the name
   * alone proves nothing (a user's own `interface Map` maps as a record). */
  isStdlibFile: (sf: ts.SourceFile) => boolean;
  /** interfaceClassArms: what a record type maps to once the classes and
   * narrower records flowing into it are its arms (the raw record when none
   * do). */
  armsFor?: (type: ts.Type, raw: IrType & { kind: "record" }) => IrType;
  /** Debug only. */
  armsBuildingHas?: (type: ts.Type) => boolean;
  /** interfaceClassArms: optional fields of wider record types this record
   * type flows into by value and does not declare itself. Its record carries
   * slots for them (undefined until written), so a write through the wider
   * type lands in the same object. */
  extraRecordFields?: (type: ts.Type) => ReadonlyArray<{ name: string; type: ts.Type }>;
  /** Told the layout (recordLayoutKey) of each record that took such slots: it can equal the layout of a union arm
   * that is not the value's own. */
  noteGainedLayout?: (layout: string) => void;
  /** interfaceClassArms: notes the union a reached shape maps to, when the
   * shape keeps its own record arm (an object literal builds that arm). */
  noteArmsUnion?: (unionId: string, shapeId: string) => void;
  /** interfaceClassArms: the record shape an arms union keeps as its own
   * record arm, if it was noted with one. */
  armsBaseOf?: (unionId: string) => string | undefined;
  /** True for an npm package's shipped .d.ts — a declaration file under
   * node_modules that is NOT the standard library (typescript's own lib
   * files live under node_modules too). Types declared there map to jsval
   * under --dynamic: the package's implementation runs in the embedded
   * engine, so its values are island handles. */
  isNpmFile: (sf: ts.SourceFile) => boolean;
  /** True for a declaration file explicitly mapped by coverage's
   * --external-types option. These declarations are trusted as structural
   * type descriptions for project-owned values, but their imported runtime
   * bindings are fenced separately by the Lowerer. */
  isExternalTypeFile: (sf: ts.SourceFile) => boolean;
  /** --dynamic: `any` maps to the island handle type (jsval). Off, `any`
   * stays unmapped and the requires-dynamic diagnostic fires per site. */
  dynamic: boolean;
  /** Successful context-free mappings, keyed by dynamic posture + the
   * TypeScript server's stable type id. A generated facade can reference the
   * same large record/function type thousands of times; remapping its full
   * member graph each time is quadratic work. Generic/mixin contexts opt out
   * through canMemoizeType because the same checker type can map differently
   * under different instantiation bindings. */
  typeMemo?: Map<string, IrType>;
  canMemoizeType?: () => boolean;
  /** Whether a context-free mapping may be memoized or reused here (false in
   * contexts whose dependencies the counters do not see, e.g. mixins). */
  canMemoizeContextFree?: () => boolean;
  /** True for files the Lowerer actually compiles (its module order). A
   * class type can reach the entry through the TYPE world alone — a jsdoc
   * `typeof import('./mod')` over a module never imported at value level
   * pulls the file into the ts.Program without ever entering the lowered
   * program, so its classes never register and an object type naming one
   * would ICE the validator. Such instance types stay unmapped (null):
   * callers fence them like any other unsupported type. */
  isProgramFile: (sf: ts.SourceFile) => boolean;
  /** A file the program reaches through types alone, on a native page: its classes are page types (Lowerer.neverRunClassFiles). */
  neverRuns?: (sf: ts.SourceFile) => boolean;
  /** Static ECMAScript module namespace identity, when `type` is exactly a
   * compiled source module or supported Node builtin namespace. Dynamic
   * builds leave these unmapped because import() values live in the
   * embedded engine there. */
  moduleNamespaceId?: (type: ts.Type) => string | null;
}
/** A generator type's normalized value channels (Generator<T, TReturn,
 * TNext> and the IteratorResult alias share this):
 * - yield: `never` (a generator that never yields) rides the VOID
 *   sentinel; any/unknown ride dyn; undefined-only yields have no C value
 *   form (null); else the mapped type.
 * - return: void/undefined/never carry no value (VOID — the done-value is
 *   the undefined arm); any/unknown carry checked values. A defaulted or
 *   inferred return channel can still return a value and must preserve it.
 * - next: void/undefined/never mean valueless resumes (the undefined
 *   unit); any/unknown ride dyn; else the mapped type (`.next(v)` then
 *   requires its argument — fenced at the call site).
 * Mixed dyn/concrete value channels both use checked values because the
 * shared result record's value slot has one representation. */
function genChannels(
  yieldTs: ts.Type | undefined,
  retTs: ts.Type | undefined,
  nextTs: ts.Type | undefined,
  ctx: TypeMapperCtx,
): { yieldT: IrType; retT: IrType; nextT: IrType } | null {
  if (!yieldTs) return null;
  const UNITISH = ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Never;
  const ANYISH = ts.TypeFlags.Any | ts.TypeFlags.Unknown;
  let yieldT: IrType | null;
  if (yieldTs.flags & ts.TypeFlags.Never) yieldT = VOID;
  else if (yieldTs.flags & ANYISH) yieldT = DYN;
  else {
    yieldT = mapType(yieldTs, ctx);
    if (yieldT?.kind === "void" || (yieldT && isUnitType(yieldT))) yieldT = null;
  }
  if (!yieldT) return null;
  const retT = retTs === undefined || retTs.flags & UNITISH
    ? VOID
    : retTs.flags & ANYISH ? DYN : mapType(retTs, ctx);
  if (!retT || (retT.kind !== "void" && isUnitType(retT))) return null;
  const nextT = nextTs === undefined || nextTs.flags & UNITISH
    ? UNDEFINED_T
    : nextTs.flags & ANYISH ? DYN : mapType(nextTs, ctx);
  if (!nextT || nextT.kind === "void" || nextT.kind === "nullT") return null;
  const dynMix =
    (yieldT.kind === "dyn" && retT.kind !== "dyn" && retT.kind !== "void") ||
    (retT.kind === "dyn" && yieldT.kind !== "dyn" && yieldT.kind !== "void");
  if (dynMix) return { yieldT: DYN, retT: DYN, nextT };
  return { yieldT, retT, nextT };
}

const ITERABLES = ["Iterable", "Iterator", "IteratorObject", "ArrayIterator", "MapIterator", "SetIterator", "StringIterator"];
const ASYNC_ITERABLES = ["AsyncIterable", "AsyncIterator", "AsyncIterableIterator", "AsyncIteratorObject"];

/** The type of a generator declared to return `Iterable<T>` or `Iterator<T>` (an async one: `AsyncIterable<T>` and so on):
 * it yields T, and returns a value only when its body does. */
export function declaredIterableGenerator(t: ts.Type, returnsValue: boolean, ctx: TypeMapperCtx, isAsync = false): IrType | null {
  const symbol = t.getSymbol(), kind = { kind: "generator" as const, ...(isAsync ? { async: true as const } : {}) };
  if (!symbol || !(isAsync ? ASYNC_ITERABLES : ITERABLES).includes(symbol.name) ||
      !ctx.checker.declarationsOf(symbol).some((d) => ts.isInterfaceDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()))) return null;
  const channels = genChannels(ctx.checker.getTypeArguments(t as ts.TypeReference)[0], undefined, undefined, ctx);
  if (!channels) return null;
  const untyped = { yieldT: DYN, retT: DYN, nextT: channels.nextT }, value = returnsValue ? untyped : channels;
  // (A page value has no result record of its own.)
  return genResultRecord(value.yieldT, value.retT, ctx.shapes, ctx.unions) ? { ...kind, ...value } : tsUntyped() ? { ...kind, ...untyped } : null;
}

/** SELF-REFERENTIAL types recurse through mapType with no structural floor:
 * `function somefn() { return somefn; }` maps the return type by mapping the
 * function's own type again (the 15-stack-overflow-self-return signature),
 * and `new.target` in a class-field function expression builds the same
 * loop through the containing class. Legitimate types bottom out fast —
 * anything this deep is cyclic (or pathological), and unmappable (null) is
 * the honest answer: every call site already owns a fence or checked-dyn
 * fallback for it. */
const MAP_TYPE_MAX_DEPTH = Number(process.env.SCRIPTC_MAP_DEPTH ?? 64);
let mapTypeDepth = 0;
let nullStackShown = false;
/** Bumped whenever mapType resolves a type through CONTEXT-SENSITIVE or
 * collection-sensitive hooks (a generic body's type parameter, a mixin
 * instantiation, a generic class instance) — mappings that can make the same
 * ts.Type answer differently across instantiation contexts or collection
 * phases.
 * The recursive-shape machinery keys shape identity by checker type, which
 * is sound only for context-FREE mappings: a recursive frame that observes
 * a bump between entry and exit stays fenced (recursive generic-open types
 * stay fenced instead of interning a per-context-wrong shape). */
let contextResolutions = 0;

/** Back-references to an in-progress record or union (recursiveRef). A
 * mapping that answers through one depends on the enclosing frame that is
 * still open, so mapType memoizes a nested result only when this did not
 * move while computing it (with contextResolutions, the two ways a result
 * can depend on where it was asked). */
let backReferences = 0;

/* Types that reach each other (experimentalTsUntyped, where a type without a layout is untyped inside another type and the
 * walk goes on past it). An answer given inside an open frame can hold that frame's placeholder, so typeMemo can't have it
 * yet: it waits in `openAnswers` until the outermost mapping ends. A frame that closes without filling its placeholder takes
 * back the answers and the recursive types finished since it opened. */
const openAnswers = new Map<string, IrType>();
const openKeys: string[] = [];
const closedKnots: (() => void)[] = [];
interface OpenFrame { answers: number; knots: number }
const openFrame = (): OpenFrame => ({ answers: openKeys.length, knots: closedKnots.length });
function closeFrame(frame: OpenFrame, registry: ShapeRegistry | UnionRegistry, type: ts.Type): void {
  if (!tsUntyped() || !registry.recursivePending(type)) return;
  registry.dropPending(type);
  for (const key of openKeys.splice(frame.answers)) openAnswers.delete(key);
  for (const undo of closedKnots.splice(frame.knots)) undo();
}

/** Counts a consultation of a generic context (a type-parameter resolver
 * that has bindings to answer from). Every resolver calls this, so a mapping
 * during which neither counter moved never depended on its context and is
 * memoizable wherever it was asked. */
export function contextResolutionCount(): number { return contextResolutions; }

/** How often a type parameter bound to ERASED was resolved. */
export function erasedParamCount(): number { return erasedParams; }

/** A remembered answer that resolved a type parameter when it was made (`erased`: one bound to ERASED). */
export function noteContextResolution(erased = false): void {
  contextResolutions++;
  if (erased) erasedParams++;
}

/** Runs `fn` without its context-sensitive resolutions counting against the
 * enclosing frame: interfaceClassArms looks up and maps a record type's
 * arms (on the scan's own mapper, and the arms' own types) in the middle of
 * whatever frame maps that type, and those mappings are not the frame's. */
export function isolatedFromContext<T>(fn: () => T): T {
  const saved = contextResolutions, unbound = unboundParams, deep = tooDeep;
  try {
    return fn();
  } finally {
    contextResolutions = saved;
    unboundParams = unbound;
    tooDeep = deep;
  }
}

/** A type's own mapping without the interfaceClassArms step at its top
 * (types nested in it still take theirs): the record a narrower record arm
 * is, the record a structural type keeps for its own literals. */
export function mapTypeOwn(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  if (mapTypeDepth >= MAP_TYPE_MAX_DEPTH) return null;
  mapTypeDepth++;
  try {
    return mapTypeInner(type, ctx);
  } finally {
    mapTypeDepth--;
  }
}

// SCRIPTC_DEBUG_MAPCOUNT=1: histogram of mapType calls by checker type (debugging analysis cost).
const DEBUG_MAPNULL = typeof process !== "undefined" && !!process.env?.SCRIPTC_DEBUG_MAPNULL;
const DEBUG_MAPCOUNT = typeof process !== "undefined" && !!process.env?.SCRIPTC_DEBUG_MAPCOUNT;
const mapCounts = new Map<string, number>();
let mapCalls = 0;
function debugMapCount(type: ts.Type, ctx: TypeMapperCtx, memoizable: boolean, topLevel: boolean): void {
  const key = `${(type as { id?: number }).id}${memoizable ? "" : " (no-memo)"}${topLevel ? "" : " nested"} ${ctx.checker.typeToString(type).slice(0, 90)}`;
  mapCounts.set(key, (mapCounts.get(key) ?? 0) + 1);
  if (++mapCalls % 20000 === 0) {
    const top = [...mapCounts].sort((a, b) => b[1] - a[1]).slice(0, 25);
    console.error(`MAPCOUNT ${mapCalls} calls, ${mapCounts.size} keys, ${Math.round(process.uptime())} s\n` + top.map(([k, n]) => `  ${n}\t${k}`).join("\n"));
  }
}

/** Counts what a mapping met that another mapping may resolve: a type parameter nothing binds here, and a type nested
 * too deeply. */
let unboundParams = 0, tooDeep = 0;

/** A type inside another one (experimentalTsUntyped): what has no layout is an untyped value there, and the rest of the
 * type keeps its own. Null still says that a type parameter has no binding here. */
export function mapPiece(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const unbound = unboundParams, deep = tooDeep, mapped = mapType(type, ctx);
  return mapped !== null || !tsUntyped() || unbound !== unboundParams || deep !== tooDeep ? mapped : DYN;
}

const typeModules = new WeakMap<ts.SourceFile, boolean>();
/** A project's own `.d.ts` module of types and interfaces (`debuggerApi.d.ts`): the values are the program's, there is no
 * JavaScript behind it. */
function declaresOnlyTypes(sf: ts.SourceFile): boolean {
  let only = typeModules.get(sf);
  if (only === undefined) {
    const isType = (s: ts.Statement): boolean => ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isImportDeclaration(s) || ts.isExportDeclaration(s);
    only = !/[\\/]node_modules[\\/]/.test(sf.fileName) && sf.statements.every(isType) &&
      sf.statements.some((s) => !ts.isInterfaceDeclaration(s) && !ts.isTypeAliasDeclaration(s) || s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) === true);
    typeModules.set(sf, only);
  }
  return only;
}

/** A declaration in a project's own `declare namespace api { ... }` (a `.d.ts` that describes what the program hands out, or
 * a page global): its values may be either's. */
function inProjectNamespace(declaration: ts.Node): boolean {
  if (/[\\/]node_modules[\\/]/.test(declaration.getSourceFile().fileName)) return false;
  for (let node: ts.Node | undefined = declaration; node; node = node.parent) if (ts.isModuleDeclaration(node) && ts.isIdentifier(node.name) && node.name.text !== "global") return true;
  return false;
}

/** `get store(): Store` in an interface or a type (experimentalTsUntyped): a readonly property, which plain data, a literal's
 * getter (an arm of its own) and a class's all satisfy. */
function isDeclaredGetter(member: ts.Symbol, checker: ts.TypeChecker): boolean {
  const declarations = checker.declarationsOf(member);
  return declarations.some((d) => ts.isGetAccessorDeclaration(d)) && declarations.every((d) => d.parent !== undefined && (ts.isInterfaceDeclaration(d.parent) || ts.isTypeLiteralNode(d.parent)));
}

/** `{ toString(): string }`: only members that every value has, so a string, a number or any instance is one. Also the type of
 * a literal `{}`: the checker gives it to a function that returns `5`, `[]` or `{}`. */
function describesAnything(type: ts.Type, ctx: TypeMapperCtx): boolean {
  if (!type.isObjectType() || ((type.getSymbol()?.flags ?? 0) & ts.SymbolFlags.Class) !== 0) return false;
  const members = ctx.checker.getPropertiesOfType(type);
  return (members.length > 0 || ((type.getSymbol()?.flags ?? 0) & ts.SymbolFlags.ObjectLiteral) !== 0) && members.every((member) => /^(toString|toLocaleString|valueOf)$/.test(member.name)) &&
    ctx.checker.getConstructSignatures(type).length === 0 && ctx.checker.getIndexInfosOfType(type).length === 0;
}

/** A callback's `map: Map<K, V>` in a class that implements Map: the class passes itself, which is no built-in map. */
function standsForCollection(param: ts.Symbol, ctx: TypeMapperCtx): boolean {
  const decl = ctx.checker.declarationsOf(param).find(ts.isParameter), named = decl?.type;
  if (!named || !ts.isTypeReferenceNode(named) || !ts.isIdentifier(named.typeName)) return false;
  const { text } = named.typeName;
  if (!/^(Readonly)?(Map|Set)$|^Weak(Map|Set)$/.test(text) || !ctx.isStdlibFile?.(ctx.checker.declarationsOf(ctx.checker.getSymbolAtLocation(named.typeName)!)[0]!.getSourceFile())) return false;
  for (let node: ts.Node | undefined = decl!.parent; node; node = node.parent) {
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) return node.heritageClauses?.some((clause) => clause.token === ts.SyntaxKind.ImplementsKeyword &&
      clause.types.some((t) => ts.isIdentifier(t.expression) && t.expression.text.replace("Readonly", "") === text.replace("Readonly", ""))) ?? false;
  }
  return false;
}

/** What holds page values together with the program's own (`(string | Node)[]`, `Record<string, HTMLElement>`): the page,
 * or where the page has no engine to hold the program's values, an untyped value. */
const pageMix = (): IrType => tsUntyped() ? DYN : JSVAL;

function unionWithPage(union: ts.UnionType, ctx: TypeMapperCtx): IrType {
  return tsUntyped() && ts.constituentTypes(union).some((part) => (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Null)) === 0 && mapType(part, ctx)?.kind !== "jsval") ? DYN : JSVAL;
}

/** Functions with different numbers of parameters in one union (`((r: R) => boolean) | ((r: R, level: number) => boolean)`):
 * the program tells them apart by `length`, and calls each with its own number of arguments. */
function callablesDiffer(union: ts.UnionType, ctx: TypeMapperCtx): boolean {
  const counts = new Set<number>();
  for (const part of ts.constituentTypes(union)) {
    const signatures = part.flags & ts.TypeFlags.Object ? ctx.checker.getCallSignatures(part) : [];
    if (signatures.length === 1) counts.add(signatures[0]!.getParameters().length);
  }
  return counts.size > 1;
}

/** The type of a slot whose declared type has no layout (experimentalTsUntyped): untyped, or null while a type parameter
 * has no binding. `map` maps the declared type. */
export function untypedSlotType(type: ts.Type, map: (type: ts.Type) => IrType | null): IrType | null {
  if (!tsUntyped() || (type.flags & (ts.TypeFlags.Void | ts.TypeFlags.Never)) !== 0) return null;
  const unbound = unboundParams, mapped = map(type);
  return mapped ?? (unbound === unboundParams ? DYN : null);
}

/** What the type parameters of an untyped instance of a generic function are bound to (experimentalTsUntyped). A type that
 * mentions one is untyped as a whole, so that a `T[]` stays the caller's list; a class keeps its own type. */
export const ERASED: IrType = { kind: "dyn" };
let erasedParams = 0;

export function mapType(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  if (mapTypeDepth >= MAP_TYPE_MAX_DEPTH) {
    tooDeep++;
    return null;
  }
  const topLevel = mapTypeDepth === 0;
  const typeId = (type as { id?: number }).id;
  // Reuse and store only context-free answers: no generic-context
  // consultation (contextResolutions) and, below top level, no back-reference
  // into a still-open frame (backReferences). canMemoizeType's blanket
  // generic opt-out remapped every closed subtree under each instantiation.
  const memoizable = typeId !== undefined && (ctx.canMemoizeContextFree?.() ?? true);
  const memoKey = memoizable ? `${ctx.dynamic ? 1 : 0}:${typeId}` : null;
  if (memoKey !== null) {
    const memo = ctx.typeMemo?.get(memoKey);
    if (memo !== undefined) return memo;
    const open = openAnswers.get(memoKey);
    if (open !== undefined) {
      backReferences++;
      return open;
    }
  }
  const sensitivityAtEntry = contextResolutions;
  const backReferencesAtEntry = backReferences;
  const erasedAtEntry = erasedParams;
  mapTypeDepth++;
  try {
    if (DEBUG_MAPCOUNT) debugMapCount(type, ctx, memoKey !== null, topLevel);
    let mapped = mapTypeInner(type, ctx);
    // (Also an interface with one class: its arms are not known yet while classes are collected.)
    if (erasedParams !== erasedAtEntry && mapped?.kind !== "object") mapped = DYN;
    if (mapped?.kind === "record" && ctx.armsFor) mapped = ctx.armsFor(type, mapped);
    if (!mapped && process.env.SCRIPTC_DEBUG_NULLSTACK && ctx.checker.typeToString(type) === process.env.SCRIPTC_DEBUG_NULLSTACK && !nullStackShown) {
      nullStackShown = true;
      console.error(`NULLSTACK ${process.env.SCRIPTC_DEBUG_NULLSTACK}`);
    }
    if (
      mapped !== null &&
      memoKey !== null &&
      // Nested results memoize too when they are context-free and closed:
      // memoizing only top-level answers re-mapped every shared subtree on
      // each visit, exponential in nesting (a client source change took the
      // whole-program analysis from 3 minutes to over 20 and 11 GB).
      contextResolutions === sensitivityAtEntry &&
      (ctx.canMemoizeContextFree?.() ?? true)
    ) {
      if (topLevel || backReferences === backReferencesAtEntry) ctx.typeMemo?.set(memoKey, mapped);
      else if (tsUntyped() && ctx.typeMemo) {
        openAnswers.set(memoKey, mapped);
        openKeys.push(memoKey);
      }
    }
    if (mapped === null && (type.flags & ts.TypeFlags.Instantiable) !== 0) unboundParams++;
    return mapped;
  } finally {
    if (--mapTypeDepth === 0) {
      for (const [key, answer] of openAnswers) ctx.typeMemo?.set(key, answer);
      openAnswers.clear();
      openKeys.length = closedKnots.length = 0;
    }
  }
}

/** `interface Edit { range: Range }` beside `abstract class Edit { static ... }`: the class only holds functions about the
 * interface, so no value of the type is an instance of it. */
function namesAnInterface(decl: ts.ClassLikeDeclaration, symbol: ts.Symbol, checker: TypeMapperCtx["checker"]): boolean {
  const has = (node: ts.Node, kind: ts.SyntaxKind): boolean => (node as ts.ClassLikeDeclaration).modifiers?.some((m) => m.kind === kind) === true;
  return has(decl, ts.SyntaxKind.AbstractKeyword) && !decl.heritageClauses && decl.members.every((m) => has(m, ts.SyntaxKind.StaticKeyword)) &&
    checker.declarationsOf(symbol).some(ts.isInterfaceDeclaration);
}

/** Local class types need the enclosing specialization's registered layout.
 * Static-block classes are sent through the same hook for an explicit fence. */
function classExprNeedsContext(decl: ts.ClassLikeDeclaration): boolean {
  for (let p: ts.Node | undefined = decl.parent; p !== undefined && !ts.isSourceFile(p); p = p.parent) {
    if (ts.isFunctionLike(p) || ts.isClassStaticBlockDeclaration(p)) return true;
  }
  return false;
}

function requiredClass(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const alias = type.getAliasSymbol();
  let source = alias?.name === "Required" ? type.getAliasTypeArguments()[0] : undefined;
  for (const declaration of alias && !source ? ctx.checker.declarationsOf(alias) : []) {
    const node = ts.isTypeAliasDeclaration(declaration) && !declaration.typeParameters ? declaration.type : undefined;
    if (node && ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === "Required" && node.typeArguments?.length === 1) source = ctx.checker.getTypeFromTypeNode(node.typeArguments[0]!);
  }
  const mapped = source && ((source.getSymbol()?.flags ?? 0) & ts.SymbolFlags.Class) !== 0 ? mapType(source, ctx) : null;
  return mapped?.kind === "object" ? mapped : null;
}

/** Type aliases that only add readonly (recursively): runtime-identical to their argument. */
const MODIFIER_ALIASES = new Set(["Readonly", "Partial", "Required"]);
const READONLY_IDENTITY_ALIASES = new Set(["DeepImmutable", "DeepImmutableObject", "DeepReadonly", "Immutable"]);

function mapTypeInner(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { checker, unions, classNamer, resolveTypeParam } = ctx;
  // TypeScript's intrinsic globalThis symbol has no declaration. A stored
  // reference needs native object identity, including var's undefined state.
  const intrinsic = type.getSymbol();
  if (!ctx.dynamic && intrinsic?.name === "globalThis" && checker.declarationsOf(intrinsic).length === 0) return DYN;
  // Browser target: object and function types a JavaScript file declares
  // (object literals, function expressions, JS classes) are engine values,
  // so identity and in-place mutation survive every crossing.
  if (browserTarget() && (type.flags & ts.TypeFlags.Object) !== 0) {
    // The standard library's Readonly<T> (Object.freeze's result) is T at run time: it is the same object.
    const alias = type.getAliasSymbol();
    const readonlyOf = alias?.name === "Readonly" && type.getAliasTypeArguments().length === 1 &&
      checker.declarationsOf(alias).some((d) => ctx.isStdlibFile(d.getSourceFile())) ? type.getAliasTypeArguments()[0]! : null;
    const sym = readonlyOf ? readonlyOf.getAliasSymbol() ?? readonlyOf.getSymbol() : alias ?? intrinsic;
    if (sym && checker.declarationsOf(sym).some((d) => isJsSourceFile(d.getSourceFile()))) return DYN;
  }
  // Browser target: a program module's namespace is the compiled module's
  // too (its import() resolves to it, never a page-side snapshot).
  if (!ctx.dynamic || browserTarget()) {
    const moduleId = ctx.moduleNamespaceId?.(type) ?? null;
    if (moduleId !== null) return { kind: "moduleNs", moduleId };
  }
  // @types/node spells child_process.ExecFileException as an intersection
  // type alias over two Error-derived metadata interfaces. The value is
  // still one ordinary Error; recognize the owned alias before generic
  // intersection mapping decomposes it into unsupported utility types.
  const directAlias = type.getAliasSymbol();
  if (
    directAlias?.name === "ExecFileException" &&
    checker.declarationsOf(directAlias).some((decl) => ctx.isStdlibFile(decl.getSourceFile()))
  ) {
    return { kind: "object", className: "%Error" };
  }
  // The standard library's read-only `ArrayLike<number>` (positions and
  // indices handed around as a number[] or any typed array): one union over
  // those concrete representations. Its only surface is `.length` and
  // numeric reads, which dispatch per arm (lower-exprs arrayLikeRead).
  {
    const sym = type.getSymbol();
    if (sym?.name === "ArrayLike" && checker.declarationsOf(sym).some((d) => ctx.isStdlibFile(d.getSourceFile()))) {
      const args = checker.getTypeArguments(type as ts.TypeReference);
      const elem = args.length === 1 ? mapTypeInner(args[0]!, ctx) : null;
      if (elem?.kind === "f64") return numericArrayLikeType(unions);
    }
    // `ArrayBufferLike` (ArrayBuffer | SharedArrayBuffer, a view's `.buffer`):
    // a SharedArrayBuffer never exists as a value here (only its erased
    // construction form), so every such value is an ArrayBuffer: dyn.
    if (type.isUnionType()) {
      const parts = ts.constituentTypes(type);
      if (parts.length > 0 && parts.every((part) => {
        const ps = part.getSymbol();
        return !!ps && (ps.name === "ArrayBuffer" || ps.name === "SharedArrayBuffer") && checker.declarationsOf(ps).some((d) => ctx.isStdlibFile(d.getSourceFile()));
      }) && parts.some((part) => part.getSymbol()?.name === "ArrayBuffer")) return DYN;
      // The same stance beside views (`ArrayBufferView | ArrayBuffer | SharedArrayBuffer`, WebGPU's
      // GPUAllowSharedBufferSource; a view's `.buffer` is ArrayBufferLike): under the native object model the
      // views ride the dyn collapse with the ArrayBuffer, so the whole union is dyn.
      const stdlibNamed = (part: ts.Type, names: string[]): boolean => {
        const ps = part.getAliasSymbol() ?? part.getSymbol();
        return !!ps && names.includes(ps.name) && checker.declarationsOf(ps).some((d) => ctx.isStdlibFile(d.getSourceFile()));
      };
      const BUFFERS = ["ArrayBuffer", "SharedArrayBuffer"], VIEWS = ["ArrayBufferView", "DataView", ...Object.values(FORK_BYTES_ELEMENT_NAME)];
      if (nativeDyn() && parts.some((part) => stdlibNamed(part, ["SharedArrayBuffer"])) && parts.some((part) => stdlibNamed(part, ["ArrayBuffer"])) &&
          parts.every((part) => (part.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) !== 0 || stdlibNamed(part, [...BUFFERS, ...VIEWS]))) return DYN;
    }
    // Native dyn: the standard library's `Function` (any callable) is a dynamic value; reads and calls go through dyn.
    if (sym?.name === "Function" && nativeDyn() && checker.declarationsOf(sym).some((d) => ctx.isStdlibFile(d.getSourceFile()))) return DYN;
    // `ArrayBufferView`: any typed array (a DataView argument does not map and fences at its call).
    if (sym?.name === "ArrayBufferView" && checker.declarationsOf(sym).some((d) => ctx.isStdlibFile(d.getSourceFile()))) {
      return typedArrayViewType(unions);
    }
  }
  if (resolveTypeParam && type.flags & ts.TypeFlags.TypeParameter) {
    const bound = resolveTypeParam(type);
    if (bound === ERASED) erasedParams++;
    if (bound) {
      contextResolutions++;
      return bound;
    }
  }
  // Narrowed type parameters: `!== undefined` / `!== null` / truthiness on
  // a `T | undefined`-flavored value inside a generic body leaves the
  // SYMBOLIC forms `T & {}`, `T & ({} | null)`, `(T & {}) | (T & null)`
  // (concrete types compute the intersection away; only generic bodies see
  // them). Each companion is an ALLOWANCE over the binding's arms — `{}`
  // admits every non-unit arm, a null/undefined companion its unit — and
  // the mapping is the binding filtered to what the narrowing kept.
  if (resolveTypeParam) {
    const viaNarrowedParam = mapNarrowedTypeParam(type, ctx);
    if (viaNarrowedParam !== undefined) {
      contextResolutions++;
      return viaNarrowedParam;
    }
    // `Awaited<T>` over a bound type parameter (an async generic body's
    // `await fn()` result): a CONDITIONAL type the checker keeps symbolic
    // inside the body — the object-gated utility-alias hook below never
    // sees it, so it resolves here, before the flag dispatch.
    const viaAwaited = mapGenericAwaitedAlias(type, ctx);
    if (viaAwaited !== null) {
      contextResolutions++;
      return viaAwaited;
    }
    // `T[K]` over a bound parameter: like Awaited, a form the checker
    // keeps symbolic inside the body. Two resolvers, tried in order: the
    // structural read against the record binding, then the bound-checker
    // route for a K naming one concrete key (mapBoundIndexedAccess).
    const viaIndexed = mapGenericIndexedAccess(type, ctx) ?? mapBoundIndexedAccess(type, ctx) ?? mapMemberByText(type, ctx);
    if (viaIndexed !== null) {
      contextResolutions++;
      return viaIndexed;
    }
  }
  if (tsUntyped() && type.isConditionalType()) return mapBothBranches(type, ctx);
  if (tsUntyped() && isMappedShape(type)) {
    const untyped = untypedMappedType(type, ctx);
    if (untyped !== undefined) return untyped;
  }
  // (`NonNullable<T extends Option<infer R> ? R : never>`)
  if (tsUntyped() && type.isIntersectionType() && ts.constituentTypes(type).some((part) => part.isConditionalType() && mapBothBranches(part, ctx)?.kind === "dyn")) return DYN;
  if (tsUntyped() && type.isIntersectionType() && ts.constituentTypes(type).some((part) => isMappedShape(part) && untypedMappedType(part, ctx)?.kind === "dyn")) return DYN;
  const widened = checker.getBaseTypeOfLiteralType(type);
  const flags = widened.flags;

  if (flags & ts.TypeFlags.Number) return F64;
  if (flags & ts.TypeFlags.String) return STRING;
  if (flags & ts.TypeFlags.Boolean || flags & ts.TypeFlags.BooleanLiteral) return BOOL;
  // ErrorOptions carries a presence-sensitive unknown value. A fixed
  // optional field cannot distinguish {} from { cause: undefined }; the
  // checked-dynamic object retains that distinction through forwarding
  // constructors. Only the standard library's interface gets this ABI.
  const errorOptionsSymbol = widened.getSymbol();
  if (errorOptionsSymbol?.name === "ErrorOptions" &&
    checker.declarationsOf(errorOptionsSymbol).some((d) => ctx.isStdlibFile(d.getSourceFile()))) {
    return DYN;
  }
  // node:util.parseArgs config/results are declaration-heavy conditional
  // and discriminated-union types over a value that is naturally a checked-
  // dynamic tree. Keep the named public surface (plus @types/node's private
  // helper aliases that survive instantiation) in that representation:
  // typed member reads still exit through ordinary dyn checks, while the
  // runtime can preserve the three token variants and null-prototype values
  // object without inventing one false static record shape. Provenance keeps
  // user aliases with the same names on the normal structural path.
  {
    const parseArgsSym = widened.getAliasSymbol() ?? widened.getSymbol();
    const belongs = (declaration: ts.Node): boolean => {
      if (!ctx.isStdlibFile(declaration.getSourceFile())) return false;
      let family = false;
      for (let node: ts.Node | undefined = declaration; node; node = node.parent) {
        if ((ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) &&
          PARSE_ARGS_DYN_TYPES.has(node.name.text)) family = true;
        if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
          return family && (node.name.text === "util" || node.name.text === "node:util");
        }
      }
      return false;
    };
    if (parseArgsSym && PARSE_ARGS_DYN_TYPES.has(parseArgsSym.name) &&
      checker.declarationsOf(parseArgsSym).some(belongs)) return DYN;
    // ReturnType and instantiated conditional types can erase the alias.
    // Require every member to retain the util declaration provenance so
    // unrelated records with similar property names keep their own layout.
    const members = checker.getPropertiesOfType(widened);
    if (members.length > 0 && members.every((member) => checker.declarationsOf(member).some(belongs))) return DYN;
  }
  // The lib's BOXED wrapper interfaces used as TYPES (`const n: Number =
  // 5`): every value such a slot can hold IS the primitive — `new
  // Number(...)` construction is fenced, so no box object ever exists —
  // and the interface members are exactly the primitive's lowered surface.
  // Provenance-gated: a user's own `interface Number` maps as a record.
  {
    const boxSym = widened.getSymbol();
    if (
      boxSym &&
      (boxSym.name === "Number" || boxSym.name === "String" || boxSym.name === "Boolean") &&
      checker.declarationsOf(boxSym).some((d) => ctx.isStdlibFile(d.getSourceFile()))
    ) {
      return boxSym.name === "Number" ? F64 : boxSym.name === "String" ? STRING : BOOL;
    }
  }
  // The lib's PRIMITIVE-CONSTRUCTOR interfaces as TYPES (`typeof String`,
  // a `type: StringConstructor` record field — the CLI option-table
  // idiom): the VALUE is the interned coercion closure (lower-exprs mints
  // one per program), so the type maps to that closure's one concrete
  // signature — the string-coercion form `(value: string) => primitive`.
  // String(s) is identity on strings, Number(s) the ECMA StringToNumber,
  // Boolean(s) emptiness — the parsed-token shape every stored-constructor
  // call feeds. Calls passing other argument types fence at their site
  // (the func param coercion), exactly like any other typed closure slot.
  // Provenance-gated like the boxed wrappers above: a user's own
  // `interface StringConstructor` maps as a record.
  {
    const ctorSym = widened.getSymbol();
    if (
      ctorSym &&
      (ctorSym.name === "StringConstructor" ||
        ctorSym.name === "NumberConstructor" ||
        ctorSym.name === "BooleanConstructor") &&
      checker.declarationsOf(ctorSym).some((d) => ctx.isStdlibFile(d.getSourceFile()))
    ) {
      return funcOf(
        [STRING],
        ctorSym.name === "StringConstructor" ? STRING : ctorSym.name === "NumberConstructor" ? F64 : BOOL,
      );
    }
  }
  // `symbol` and `unique symbol` (the type of `const k = Symbol(...)` —
  // getBaseTypeOfLiteralType widens unique symbols, but check both flags)
  // map to the symbol identity kind.
  if (flags & (ts.TypeFlags.ESSymbol | ts.TypeFlags.UniqueESSymbol)) return SYMBOL_T;
  if (flags & (ts.TypeFlags.BigInt | ts.TypeFlags.BigIntLiteral)) return BIGINT_T;
  // STANDALONE undefined (and void) map to VOID: return-type mapping flows
  // through here, and `(): void | undefined` functions must stay void.
  // Inside a union, undefined becomes the undefinedT unit ARM instead (see
  // the union branch below). VALUE positions that today receive VOID
  // (record fields, tuple/array elements, variable slots) substitute the
  // unit-only union themselves (isUnitOnlyTsType + unitOnlyUnion) — the
  // position knows it wants a value; this mapping cannot.
  if (flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined)) return VOID;
  // Generic visitors can instantiate `T | undefined` as `void | undefined`.
  // It has the same return convention as standalone void; value positions
  // still substitute the unit-only slot through isUnitOnlyTsType below.
  if (widened.isUnionType() && ts.constituentTypes(widened).every((part) => {
    if ((part.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined)) !== 0) return true;
    // A forwarding generic call keeps its caller's symbolic T in the
    // resolved signature. Its current instantiation can still be void.
    if ((part.flags & ts.TypeFlags.TypeParameter) !== 0 && resolveTypeParam?.(part)?.kind === "void") {
      contextResolutions++;
      return true;
    }
    return false;
  })) return VOID;
  // Standalone `null` (a `const x = null` binding, a `{ value: null }`
  // field, a `(): null` return): the unit-only union — the value is always
  // THE interned null instance, comparisons are tag tests, JSON serializes
  // null. Inside a union, null keeps becoming the nullT ARM (the union
  // branch below never recurses here for null parts).
  if (flags & ts.TypeFlags.Null) return unitOnlyUnion(unions);
  // `never` VALUES are uninhabited — the checker only types dead reads
  // this way (`for (const v of [])`'s loop var, the empty literal's
  // `never[]` element) — so any representation is unobservable; f64 is the
  // cheapest slot. Return positions never reach here (declaredReturnType
  // and the signature branches map never returns to VOID first), and
  // construction sites cannot exist (nothing has type never to feed them).
  // experimentalTsUntyped: they can. A non-null assertion on undefined is a
  // `never` that TypeScript infers type arguments from (VS Code's AsyncDataTree
  // builds its root with `createAsyncDataTreeNode({ element: undefined!, ... })`,
  // a `createAsyncDataTreeNode<never, never>`), and the node it makes holds the
  // tree's input and children later: such a slot holds any value.
  if (flags & ts.TypeFlags.Never) return tsUntyped() ? DYN : F64;
  // `unknown` is a VALUE with a runtime representation (the dyn JSON dyn —
  // JSON.parse results and unknown-typed locals/params/returns).
  if (flags & ts.TypeFlags.Unknown) return DYN;
  // `object` (the NonPrimitive intrinsic) is a TOP type over non-primitive
  // values — tsc admits every record, array, function, or class instance
  // into an `object` slot, so no exact record shape can hold it. It lowers
  // like `unknown` (the dyn): assignments convert at the site (sources
  // outside the checked-dynamic tree fence there, same as unknown), reads narrow back out
  // through the same checked casts. Member accesses tsc allows on `object`
  // (the Object.prototype surface) fence at their use sites.
  if (flags & ts.TypeFlags.NonPrimitive) return DYN;
  // `any` is the island handle type under --dynamic (the type-hole becomes
  // dynamically-executed code); without the flag it stays unmapped and the
  // per-site diagnostic tells the user about --dynamic and the static
  // alternative (`unknown` + a checked cast).
  if (flags & ts.TypeFlags.Any) return nativeAnyEnabled() ? DYN : ctx.dynamic ? JSVAL : null;
  // Enum types and enum member literal types: an enum VALUE at runtime IS
  // its underlying primitive (tsc's own emit stores plain numbers/strings
  // on the enum object; const enums inline them), so the enum type maps to
  // number/string — comparisons, switch dispatch, arithmetic, and template
  // formatting all take their ordinary primitive lowerings. A member
  // literal type (`E.A` in type position) widens to the whole enum first
  // (getBaseTypeOfLiteralType), so both spellings land here. Heterogeneous
  // enums map to the number|string union (each member READ produces one
  // exact arm; the slot re-tags like any literal-into-union assignment).
  // A union MIXING enum literals with non-enum arms (`E | undefined`)
  // falls through to the general union branch below, whose per-part
  // recursion re-enters here with the pure enum parts.
  if (flags & ts.TypeFlags.EnumLike) {
    const parts = widened.isUnionType() ? ts.constituentTypes(widened) : [widened];
    // An ambient enum a page module's declaration file declares (`declare enum Result` in @babylonjs/havok) says
    // nothing about the values that module defines: Havok's are embind enum objects, not numbers. Like every other
    // type an npm declaration file declares, it is a page value, held and compared by identity.
    if (ctx.dynamic && browserTarget() && parts.every((p) => {
      const symbol = p.getSymbol();
      const decls = symbol ? checker.declarationsOf(symbol) : [];
      return decls.length > 0 && decls.every((d) => {
        const sf = d.getSourceFile();
        const enumDecl = ts.isEnumMember(d) ? d.parent : d;
        return ts.isEnumDeclaration(enumDecl) && (ts.getCombinedModifierFlags(enumDecl) & ts.ModifierFlags.Const) === 0 &&
          sf.isDeclarationFile && !ctx.isStdlibFile(sf) && !ctx.isExternalTypeFile(sf);
      });
    })) return JSVAL;
    if (parts.every((p) => p.flags & ts.TypeFlags.EnumLike)) {
      let hasNum = false;
      let hasStr = false;
      for (const p of parts) {
        if (p.flags & ts.TypeFlags.StringLiteral) hasStr = true;
        // NumberLiteral members, and the non-literal `Enum` flavor (an
        // enum with computed members is a NUMERIC enum type — string
        // members would make it a literal enum by definition).
        else hasNum = true;
      }
      if (hasNum && hasStr) {
        const arms = [F64, STRING];
        sortArms(arms);
        return { kind: "union", unionId: unions.intern(arms) };
      }
      return hasStr ? STRING : F64;
    }
  }
  // Types DECLARED by a shipped .d.ts — an npm package's, or a LOCAL
  // declaration file describing sibling JS the program loads dynamically
  // (an Emscripten factory's .d.mts): the .d.ts is trusted as the type
  // surface, but the values behind it live in the embedded engine — under
  // --dynamic they are island handles (jsval), and every operation on them
  // rides the engine ops with validated exits at typed boundaries.
  // Primitives/arrays/etc. REACHED THROUGH such types keep their
  // structural mapping (they were handled above or recurse normally); this
  // rule fires only when the type's own identity is declaration-file-
  // declared — interfaces, classes, type literals, and aliases from the
  // .d.ts. The standard library's declaration files are carved out (their
  // surfaces have static lowerings), as are declarations explicitly mapped
  // by --external-types: those describe project-owned structural data while
  // the Lowerer fences their imported runtime bindings. The program's own
  // compiled modules are never declaration files. Without --dynamic this
  // stays unmapped; badType reports the per-package requires-dynamic
  // diagnostic for node_modules types and the generic story otherwise.
  // Readonly-only aliases (Babylon's DeepImmutable<T>: `{ readonly [K in keyof
  // T]: DeepImmutable<T[K]> }`) change nothing at runtime: map the argument.
  {
    const alias = widened.getAliasSymbol(), args = widened.getAliasTypeArguments();
    if (alias && args?.length === 1 && READONLY_IDENTITY_ALIASES.has(alias.name)) return mapTypeInner(args[0]!, ctx);
    // Immutable<T> over a class, interface or object type (@scriptc/types):
    // TypeScript drops the alias, leaving the package's mapped type.
    const immutableSource = immutableSourceType(widened, ctx);
    if (immutableSource !== null) return mapTypeInner(immutableSource, ctx);
    // The standard library's Readonly/Partial/Required over a page-owned or package-declared
    // type (GPUSamplerDescriptor, Vite's ImportMetaEnv): the page's object, still one, whatever
    // the modifier does to its members' optionality. Pick and Omit too (a UI renderer's `Pick<MutationRecord, "type" |
    // "target">`, `Pick<DOMMatrixReadOnly, "a" | "b">`): the members they keep are the page object's own.
    if (alias && ctx.dynamic && browserTarget() &&
        ((args?.length === 1 && MODIFIER_ALIASES.has(alias.name)) || (args?.length === 2 && (alias.name === "Pick" || alias.name === "Omit"))) &&
        !(args[0]!.flags & ts.TypeFlags.TypeParameter) &&
        checker.declarationsOf(alias).some((d) => ts.isTypeAliasDeclaration(d) && ctx.isStdlibFile(d.getSourceFile())) &&
        mapTypeInner(args[0]!, ctx)?.kind === "jsval") return JSVAL;
  }
  // experimentalTsUntyped: `type StrictItem = Required<Item>` of a program class: the same instance, after its optional fields are set.
  if (tsUntyped()) {
    const instance = requiredClass(widened, ctx);
    if (instance) return instance;
  }
  const npmSym = widened.getAliasSymbol() ?? widened.getSymbol();
  const npmDecls = npmSym ? checker.declarationsOf(npmSym) : undefined;
  // Browser target: a type the DOM library declares is the page's own (an
  // island handle), even where @types/node also declares it (Crypto, File, ...).
  // (The WHATWG text codecs are the exception: compiled builtins on every target, see scriptc-overrides.d.ts.)
  const codecNames = ["TextEncoder", "TextDecoder", "TextEncoderCommon", "TextDecoderCommon", "TextEncoderEncodeIntoResult"];
  const compiledCodec = npmSym !== undefined && (codecNames.includes(npmSym.name) ||
    // A member of one (`encoder.encodeInto`'s method type): the codec's own surface, not a page function.
    (npmDecls!.length > 0 && npmDecls!.every((d) => d.parent !== undefined && ts.isInterfaceDeclaration(d.parent) && codecNames.includes(d.parent.name.text))));
  if (ctx.dynamic && browserTarget() && !compiledCodec && npmDecls !== undefined && pageOwnedAmong(npmDecls)) return JSVAL;
  // Browser target: an interface of the program's own extending a page type (a UI renderer's `DrawableCanvas extends
  // HTMLCanvasElement`, the members of an experimental API the DOM library does not declare yet) is that page type,
  // widened: its values are the page's objects, and its extra members are read and called on them like the base's.
  if (ctx.dynamic && browserTarget() && npmSym !== undefined && (widened.flags & ts.TypeFlags.Object) !== 0 &&
      npmDecls!.length > 0 && npmDecls!.every((d) => ts.isInterfaceDeclaration(d)) &&
      checker.getBaseTypes(widened as ts.InterfaceType).some((base) => mapTypeInner(base, ctx)?.kind === "jsval")) return JSVAL;
  // Browser target: an intersection with an island part (a JS dependency's
  // types, a DOM type) is an island value as a whole -- BabylonAPI's
  // namespace merge, mitt's Emitter & { once }.
  if (ctx.dynamic && browserTarget() && widened.isIntersectionType() &&
      ts.constituentTypes(widened).some((part) => mapTypeInner(part, ctx)?.kind === "jsval")) return JSVAL;
  if (
    npmDecls &&
    npmDecls.length > 0 &&
    npmDecls.every((d) => {
      const sf = d.getSourceFile();
      return sf.isDeclarationFile && !ctx.isStdlibFile(sf) && !ctx.isExternalTypeFile(sf) && !(tsUntyped() && declaresOnlyTypes(sf));
    })
  ) {
    return !ctx.dynamic ? null : tsUntyped() && npmDecls.every(inProjectNamespace) ? DYN : JSVAL;
  }
  // Module NAMESPACE types (`typeof import("./x.mjs")`) were claimed at
  // the top by moduleNamespaceId when they name a compiled source module
  // or supported builtin in a static build. Declaration-only package
  // namespaces retain the npm rule above; dynamic builds retain their
  // jsval import-handle path.
  // T[]: monomorphic arrays, recursively (number[][] works). An element type
  // that doesn't map (never from a context-free `[]`) makes the whole array
  // unsupported — null propagates. Record/object/union elements ride the
  // runtime's REF element kind (per-array RC entry points, the map-value
  // technique), and PROMISE elements ride it too (Promise<T>[] is
  // Promise.all's food: promises are refcounted, cycle-headered values
  // with `_v` adapters like any other ref element — they just never
  // JSON-serialize or cross the island boundary, which the safety
  // predicates already refuse). FUNCTION elements ride REF too (closure
  // `_v` adapters + scr_closure_trace_v — closures are cycle-headered):
  // `f === f` identity through indexOf/includes is sound because a
  // function VALUE is one ScrClosure for its whole life — top-level
  // declarations intern one immortal closure, and inner closures are
  // allocated once at their definition's evaluation and flow by
  // reference, exactly JS's function identity. Maps and Sets use their
  // typed RC/trace adapters; RegExp values use immutable REF storage. URL and
  // Date (scalar-backed but identity-bearing in JS) and the other opaque
  // handles stay unsupported as array elements; ordinary Date locals,
  // params, fixed record/tuple fields, and promise payloads are supported.
  if (checker.isArrayType(widened)) {
    const elemTs = checker.getTypeArguments(widened as ts.TypeReference)[0];
    if (!elemTs) return null;
    let elem = mapPiece(elemTs, ctx);
    // `undefined[]` (sparse literals — `[,]` — and explicit annotations):
    // the element rides the unit-only union like a record field would; the
    // VOID mapping is a return-position artifact, not a value.
    if (elem?.kind === "void" && isUnitOnlyTsType(elemTs, ctx.resolveTypeParam)) elem = unitOnlyUnion(unions);
    // Browser target: an array of engine values is an engine array.
    if (browserTarget() && elem?.kind === "dyn") return DYN;
    // Browser target: `never[]` (an empty literal with no contextual element
    // type: React Compiler strips the `new Map<K, V>()` arguments that typed
    // `?? { entries: [] }`) carries no element contract, and code reaching it
    // through `any` pushes real values. It is a dynamic array, not f64[].
    if (browserTarget() && (elemTs.flags & ts.TypeFlags.Never) !== 0) return DYN;
    // A jsval element ABSORBS the array — with one carve-out. An array
    // type entangled with package-declared ('npm-jsval') elements
    // (`GeneratedFile[]`, `ModelMessage[]`) describes ISLAND values: the
    // handles those APIs produce are engine arrays, never the static
    // ScrArr this mapping would otherwise claim, so the whole array is
    // one handle and every operation on it is an engine op. The carve-out
    // is literal `any[]`: an EXPLICIT static array of dynamic values —
    // the messages-building pattern (`const content: any[] = []`) — which
    // keeps its static array-of-handles representation.
    if (elem?.kind === "jsval" && !(elemTs.flags & ts.TypeFlags.Any)) return pageMix();
    if (!elem) return null;
    // A dyn ELEMENT makes the WHOLE array the checked-dynamic value:
    // `unknown[]`, `object[]`, and the collapsed `(string | object)[]`
    // (the plugins-slot shape) — the checked-dynamic tree has real arrays, so length/
    // index/push/iteration ride the keyed-dyn paths. Native dyn-element
    // vectors are reserved for collection seeds and drains, rather than
    // changing this public representation. This is dynFallbackType's JS stance promoted into
    // the mapping itself; construction sites build dynArrLit (the checked-dynamic tree
    // array literal) and typed sources convert per element at the slot.
    if (elem.kind === "dyn") return DYN;
    // The shared predicate is the runtime/backend storage contract. In
    // particular, valid standalone values such as Date and opaque
    // handles do not automatically have an array element representation.
    if (!isSupportedArrayElem(elem)) return null;
    // ChildProcess[] (the running-apps list) and Server[] (the [...set]
    // drain of the auxiliary-server registries): handles are ordinary
    // refcounted REF elements (their `_v` adapters, no trace — both drop
    // their closures at their terminal event).
    return arrayOf(elem);
  }
  // Tuples: `[string, string]` maps to an interned RECORD shape flagged
  // `tuple`, with one field per position named by its index ("0", "1", ...)
  // — fixed shape, literal-index access, length = the arity constant
  // (SEMANTICS.md). The flag keeps tuple shapes distinct from numeric-keyed
  // object records (JSON must serialize a tuple as an ARRAY) and is why
  // interning happens through the tuple-aware path. Optional/rest elements
  // have no fixed shape and stay unmapped; element types follow record-field
  // rules (no void/dyn).
  if (checker.isTupleType(widened)) {
    const ref = widened as ts.TupleTypeReference;
    // elementFlags live on the tuple SHAPE: a direct tuple type carries
    // them itself; a REFERENCE to one (isTupleType still answers true —
    // the facade's 5.9.3 contract) reads them off its target.
    const tupleShape = (ref.elementFlags as ts.ElementFlags[] | undefined) !== undefined
      ? ref
      : (ref.getTarget() as ts.TupleType | undefined);
    // The empty tuple `[]` — a declared annotation, or the facade edge
    // where isTupleType answers true with NO element flags on the shape or
    // its target (the empty-array arm of `''.match(/x/) || []`; the
    // declared `[]` reads the same way, 0 type arguments and no flags). A
    // zero-field tuple SHAPE would violate the IR's tuple invariant
    // (positional fields "0".."n-1", n >= 1), but the type needs no shape
    // at all — its only inhabitant is the empty array. It rides the ARRAY
    // representation over the unit-only element (the `undefined[]` rule):
    // length reads the runtime 0 and no element is ever written (push
    // takes `never`; indexed reads are out of range for tsc). Element-
    // FACING surfaces (JSON.stringify, spread, for-of) keep their
    // unit-element fences: no element exists, but the type-directed checks
    // see the unit arm.
    const args = checker.getTypeArguments(ref);
    if (args.length === 0) return arrayOf(unitOnlyUnion(unions));
    if (tupleShape?.elementFlags === undefined) return null;
    // Optional/rest elements (`[string?, number?]`, `[string, ...number[]]`)
    // have no fixed shape — the ARITY is a runtime fact. Under --dynamic
    // the value lives in the engine, a real JS array carrying its true
    // length (reads, destructuring, JSON, .length all exact); static
    // builds stay unmapped and badType tells the dynamic-tier story.
    // A required prefix and one trailing rest element, all of one element
    // type (`[A, ...A[]]`, a renderer's surfaces): the value is an A[]
    // whose minimum length is type-level only — a compiled array, exact.
    const flags = tupleShape.elementFlags;
    const restAt = flags.length - 1;
    if (flags.length >= 2 && (flags[restAt]! & ts.ElementFlags.Rest) &&
        flags.slice(0, restAt).every((f) => (f & ts.ElementFlags.Required) !== 0)) {
      const elems = args.map((a) => mapType(a, ctx));
      const first = elems[0];
      if (first && first.kind !== "void" && first.kind !== "jsval" && first.kind !== "dyn" &&
          isSupportedArrayElem(first) && elems.every((e) => e !== null && typeEquals(e, first))) return arrayOf(first);
    }
    if (tupleShape.elementFlags.some((f) => !(f & ts.ElementFlags.Required))) {
      return ctx.dynamic ? pageMix() : null;
    }
    const fields: { name: string; type: IrType }[] = [];
    for (let i = 0; i < args.length; i++) {
      let et = !ctx.dynamic && (args[i]!.flags & ts.TypeFlags.Any) !== 0 ? DYN : mapPiece(args[i]!, ctx);
      // A unit-only element (`[number, undefined]`) rides the unit-only
      // union, the record-field rule.
      if (et?.kind === "void" && isUnitOnlyTsType(args[i]!, ctx.resolveTypeParam)) et = unitOnlyUnion(unions);
      // dyn ELEMENTS map now — `[string, unknown]`, the Object.entries
      // tuple over an `unknown`-valued index signature (the pricing-table
      // normalizer shape): the slot has the overflow map's RC/JSON/dyn
      // plumbing, values arrive dyn or convert via dynFrom.
      if (!et || et.kind === "void") return null;
      // A jsval member keeps this tuple in the island as a real JS array.
      // Object records may instead keep ambient abort handles in slots.
      if (et.kind === "jsval") return pageMix();
      et = namespaceSlot(et);
      fields.push({ name: String(i), type: et });
    }
    fields.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    return { kind: "record", shapeId: ctx.shapes.intern(fields, true) };
  }
  // BRANDED PRIMITIVES (`string & { readonly __brand: "UserId" }`,
  // `number & { readonly [tag]: "Meters" }`): the marker object is purely
  // type-level, so the value rides the primitive's runtime representation.
  // The recognizer is deliberately narrower than primitive-and-any-object:
  // runtime-bearing class, callable, indexed, and non-literal data shapes
  // remain intersections with no representation.
  if (widened.isIntersectionType()) {
    const brandedPrimitive = mapBrandedPrimitiveIntersection(widened, ctx);
    if (brandedPrimitive) return brandedPrimitive;
    // `T & object`, after `typeof value === "object"`: a `T`. `C & {}`, the NonNullable of a conditional type: a `C`.
    const parts = tsUntyped() ? ts.constituentTypes(widened) : [], open = parts.some((part) => part.isConditionalType());
    const named = parts.filter((part) => (part.flags & ts.TypeFlags.NonPrimitive) === 0 && !(open && (part.flags & ts.TypeFlags.Object) !== 0 && checker.typeToString(part) === "{}"));
    if (named.length === 1 && parts.length > 1) return mapType(named[0]!, ctx);
  }
  // REFINED handle intersections — @types/node's idioms: `ServerResponse<
  // IncomingMessage> & { req: IncomingMessage }` (RequestListener's
  // inferred res param — every unannotated http.createServer handler) and
  // the cast shape `Socket & { encrypted?: boolean }`. The VALUE is the
  // handle; the refinement's extra members are type-level decoration whose
  // uses fence per site (they are not stdlib members). Exactly one
  // constituent must map to an opaque builtin-handle kind; every other
  // part must be a plain object refinement — no call/construct signatures,
  // no class identity of its own.
  if (widened.isIntersectionType()) {
    const HANDLE_KINDS = new Set([
      "netServer", "netSocket", "httpReq", "httpRes", "httpClientReq", "dgramSocket", "childWriter",
      // process.stdout's own type IS the refined intersection
      // `WriteStream & { fd: 1 }` — the scalar stream kind rides the same
      // refinement rule.
      "procStream",
    ]);
    let handle: IrType | null = null;
    let refined = true;
    for (const part of ts.constituentTypes(widened)) {
      const mapped = mapType(part, ctx);
      if (mapped && HANDLE_KINDS.has(mapped.kind)) {
        if (handle !== null && handle.kind !== mapped.kind) {
          refined = false;
          break;
        }
        handle = mapped;
        continue;
      }
      const partSym = part.getSymbol();
      if (
        (part.flags & ts.TypeFlags.Object) === 0 ||
        checker.getCallSignatures(part).length > 0 ||
        checker.getConstructSignatures(part).length > 0 ||
        (partSym !== undefined && (partSym.flags & ts.SymbolFlags.Class) !== 0)
      ) {
        refined = false;
        break;
      }
    }
    if (refined && handle !== null) return handle;
    // MIXIN instance intersections (`Tagged.C & Derived` — values built
    // through a mixin result): the chain structure names the unique
    // pinned instantiation; ambiguity stays unmapped (the hook's rules).
    {
      const viaMixin = ctx.mixinIntersectionInstance?.(widened);
      if (viaMixin) {
        contextResolutions++;
        return viaMixin;
      }
    }
  }
  const classView = mapClassView(widened, ctx);
  if (classView !== undefined) return classView;
  // Class instances name a program class. The same symbol with construct
  // signatures names its static side, mapped to classval below.
  const widenedSym = widened.getSymbol();
  const classDecl = widenedSym ? checker.valueDeclarationOf(widenedSym) : undefined;
  if (tsUntyped() && classDecl && (ts.isClassDeclaration(classDecl) || ts.isClassExpression(classDecl)) && checker.getConstructSignatures(widened).length === 0 &&
      ctx.takesPlainObjects?.(classDecl)) return DYN;
  // A class over a page constructor or a built-in collection: its instances are the page's (or the runtime's) own
  // objects, and its value a page subclass, both untyped.
  if (classDecl && ts.isClassExpression(classDecl) && ctx.pageClass?.(classDecl)) return DYN;
  if (
    classDecl &&
    (ts.isClassDeclaration(classDecl) || ts.isClassExpression(classDecl)) &&
    // Nameless class DECLARATIONS are legal only as `export default class
    // {}` — classNamer spells them "%anon" (unique per file), the same
    // name their collection registered.
    !classDecl.getSourceFile().isDeclarationFile &&
    checker.getConstructSignatures(widened).length === 0 &&
    !(tsUntyped() && (namesAnInterface(classDecl, widenedSym!, checker) || ctx.hasNoInstances?.(classDecl)))
  ) {
    // Declared OUTSIDE the lowered program (reached through the type world
    // alone — jsdoc `typeof import()` over a never-required module): the
    // class will never register, so the instance type is unmappable, not
    // an object type naming a struct that cannot exist.
    if (!ctx.isProgramFile(classDecl.getSourceFile())) return ctx.neverRuns?.(classDecl.getSourceFile()) ? JSVAL : null;
    // The class inside a MIXIN function: per-call-site instantiations
    // share this one node — the CURRENT instantiation (collecting or
    // lowering) is the answer; outside any mixin context the node's type
    // stays unmapped (nothing names a call site).
    {
      const viaMixin = ctx.mixinClassInstance?.(classDecl);
      if (viaMixin) {
        contextResolutions++;
        return viaMixin;
      }
    }
    if (classExprNeedsContext(classDecl)) {
      const local = ctx.localClassInstance?.(classDecl);
      if (local) contextResolutions++;
      return local ?? null;
    }
    // A GENERIC class's instance type (`Box<number>`) maps to the concrete
    // INSTANTIATION's class (`Box%0`), registered on demand — the Lowerer
    // hook owns the instance table (monomorphization by flow).
    if (classDecl.typeParameters) {
      const instance = ctx.genericClassInstance?.(classDecl, widened, (argument) => mapType(argument, ctx)) ?? null;
      // Before the generic declaration's collection turn, the hook can only
      // return its family shell; after collection the same checker type names
      // a concrete registered instance. Never memoize either phase's answer.
      // Under experimentalTsUntyped the hook itself counts the answers that can
      // still change: an interface that names an `Emitter<string>` anywhere
      // would otherwise be mapped again at each mention.
      if (instance !== null && !tsUntyped()) contextResolutions++;
      return instance;
    }
    return { kind: "object", className: classNamer(ctx.instancesOf?.(classDecl) ?? classDecl) };
  }
  // The class STATIC side (`typeof C` — the class name as a value): the
  // same symbol WITH its construct signatures. Program classes only; lib
  // and package statics keep their fences.
  if (
    classDecl &&
    (ts.isClassDeclaration(classDecl) || ts.isClassExpression(classDecl)) &&
    !classDecl.getSourceFile().isDeclarationFile &&
    checker.getConstructSignatures(widened).length > 0
  ) {
    if (!ctx.isProgramFile(classDecl.getSourceFile())) return null;
    // The MIXIN class node's static side (`typeof C` inside the mixin):
    // the current instantiation's classval, like the instance type above.
    {
      const viaMixin = ctx.mixinClassInstance?.(classDecl);
      if (viaMixin?.kind === "object") {
        contextResolutions++;
        return { kind: "classval", className: viaMixin.className };
      }
    }
    if (classExprNeedsContext(classDecl)) {
      const local = ctx.localClassInstance?.(classDecl);
      if (local?.kind === "object") {
        contextResolutions++;
        return { kind: "classval", className: local.className };
      }
      return null;
    }
    // A GENERIC class's static side: only an INSTANTIATED one maps — an
    // instantiation expression's type (`Box<number>` as a value) carries a
    // construct signature returning the concrete instance, which maps to
    // the instantiation's classval. Uninstantiated `typeof Box` keeps the
    // type parameter in the construct signature's return — unmapped (the
    // family has no thunk and no single constructor ABI).
    if (classDecl.typeParameters) {
      const ctorSigs = checker.getConstructSignatures(widened);
      if (ctorSigs.length !== 1) return null;
      const made = checker.getReturnTypeOfSignature(ctorSigs[0]!);
      // Its own parameter has an answer where it is shared (shared-type-params.ts), but the class has no value.
      if (made.isTypeReference() && checker.getTypeArguments(made).some((arg) => (arg.flags & ts.TypeFlags.TypeParameter) !== 0 &&
          checker.declarationsOf(arg.getSymbol()!).some((d) => d.parent === classDecl))) return null;
      const inst = mapType(made, ctx);
      return inst?.kind === "object" ? { kind: "classval", className: inst.className } : null;
    }
    return { kind: "classval", className: classNamer(classDecl) };
  }
  // Constructor-signature TYPES (`new (…) => T`, an interface with one
  // construct signature): slots typed as constructables hold class
  // values whose instance type is T — classval of T's class. The spelled
  // signature is not part of the IR type: every value legally in the slot
  // shares the class's own completed constructor ABI (the upcast rule),
  // which is what newValue completes against. Only single-signature
  // constructables over PROGRAM class instances map; overload sets and
  // lib/package constructables stay unmapped (their fences name them).
  {
    const ctorSigs = checker.getConstructSignatures(widened);
    if (ctorSigs.length === 1 && checker.getCallSignatures(widened).length === 0) {
      const made = checker.getReturnTypeOfSignature(ctorSigs[0]!), inst = mapType(made, ctx);
      if (
        inst?.kind === "object" &&
        !RUNTIME_ERROR_CLASSES.has(inst.className) &&
        inst.className !== RUNTIME_EMITTER_CLASS &&
        !RUNTIME_STREAM_CLASSES.has(inst.className)
      ) {
        // A class below T may take other arguments than T's own constructor: `new ctor()` runs as untyped code does. (An
        // instantiation stays typed: untyped code would make the untyped one.)
        if (tsUntyped() && !(made.isTypeReference() && checker.getTypeArguments(made).length > 0)) return DYN;
        return { kind: "classval", className: inst.className };
      }
    }
  }
  // Map<K, V>: a reference to the standard library's Map interface —
  // provenance, not the name (a user's own `interface Map` maps as a record
  // like any other). Keys are fenced to f64/string (SameValueZero hashing),
  // values to the supported kinds (see isSupportedMapValue); anything
  // outside stays unmapped — callers report the component fence (SC2009)
  // naming the offending half, as does the `new Map` lowering per site.
  const psym = widened.getSymbol();
  const isStdlibInterface = (name: string): boolean =>
    psym?.name === name &&
    checker.declarationsOf(psym).some(
      (d) => ts.isInterfaceDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()),
    );
  // The builtin Error classes: references to the lib's Error interfaces map to the runtime-provided class
  // hierarchy (provenance, not the name — a user's own `class Error`
  // resolved through the class-instance branch above, and a user
  // `interface Error` maps as a record). The '%'-prefixed IR names are the
  // RUNTIME_ERROR_CLASSES table's; the Lowerer registers the matching
  // ClassInfos eagerly, so every consumer of the class name finds them.
  for (const [irName, rec] of RUNTIME_ERROR_CLASSES) {
    if (isStdlibInterface(rec.lib)) return { kind: "object", className: irName };
  }
  // The lib's `Object` interface is a TOP type: tsc admits every
  // non-nullish value into an `Object` slot (`const x: Object = "s"`), so
  // it lowers like `unknown` (the dyn) — the same rule as `object` and
  // the empty object type, provenance-checked so a user's own `interface
  // Object` still maps as a record. Its Object.prototype member surface
  // (`x.toString()`) fences at each use site, never silently.
  if (isStdlibInterface("Object")) return DYN;
  // NodeJS.Module / the shipped fallback's ScriptcModule: a process-lifetime
  // scalar handle into the compiled CommonJS module registry. Module
  // identity is numeric identity; its fields are served by the dedicated
  // module lowering before generic number operations can observe the
  // representation. The node:module class's merged instance interface is
  // included, while unrelated user interfaces named Module stay structural.
  if (
    (psym?.name === "ScriptcModule" || psym?.name === "Module") &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        (psym.name === "ScriptcModule" ||
          isDeclaredInAmbientNamespace(d, "NodeJS") ||
          isDeclaredInAmbientModule(d, "module")),
    )
  ) {
    return F64;
  }
  // events.EventEmitter: the runtime-provided emitter base class (the
  // Error-hierarchy precedent — user subclasses resolved through the
  // class-instance branch above). Both type layers declare it in the
  // "events" ambient module — the fallback as a class, @types/node as a
  // (generic) class plus a same-named interface — and @types/node's
  // NodeJS.EventEmitter interface (the structural surface net.Socket
  // et al. extend) is the same runtime value. Provenance-checked.
  if (
    psym?.name === "EventEmitter" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isClassDeclaration(d) || ts.isInterfaceDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        (isDeclaredInAmbientModule(d, "events") || isDeclaredInAmbientNamespace(d, "NodeJS")),
    )
  ) {
    return { kind: "object", className: RUNTIME_EMITTER_CLASS };
  }
  // readline.Interface: the interface value is an f64 handle into the
  // runtime's registry (the Timeout-id precedent). The NAME is generic,
  // so the provenance check adds the enclosing ambient module, like
  // net.Server (@types/node also declares Interface in
  // readline/promises — that one stays unmapped and fences).
  if (
    psym?.name === "Interface" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "readline"),
    )
  ) {
    return F64;
  }
  // diagnostics_channel.Channel: the channel value is an f64 handle into
  // the runtime's channel registry (the readline.Interface precedent —
  // Node's channels are process-lived too, its WeakRef machinery aside).
  // Provenance: the name is specific enough that stdlib-file provenance
  // plus the ambient module suffices for both the fallback declarations
  // and @types/node's class Channel<StoreType, ContextType>.
  if (
    psym?.name === "Channel" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "diagnostics_channel"),
    )
  ) {
    return F64;
  }
  // async_hooks.AsyncLocalStorage: the store value is an f64 handle into
  // the runtime's store id space (the Channel story — stores are
  // process-lived; contexts ride the fiber machinery).
  if (
    psym?.name === "AsyncLocalStorage" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "async_hooks"),
    )
  ) {
    return F64;
  }
  // diagnostics_channel.TracingChannel: the same f64-handle story over the
  // runtime's tracing registry (five event channels per entry).
  if (
    psym?.name === "TracingChannel" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "diagnostics_channel"),
    )
  ) {
    return F64;
  }
  // Node names this result; the ambient WHATWG declaration uses a type literal.
  const encodeResult = psym && checker.declarationsOf(psym).some((decl) => {
    if (!ctx.isStdlibFile(decl.getSourceFile())) return false;
    if (ts.isInterfaceDeclaration(decl) && (decl.name.text === "EncodeIntoResult" || decl.name.text === "TextEncoderEncodeIntoResult")) return true;
    const parent = decl.parent;
    return ts.isTypeLiteralNode(decl) && parent?.kind === ts.SyntaxKind.MethodSignature &&
      parent.name && ts.isIdentifier(parent.name) && parent.name.text === "encodeInto" &&
      parent.parent && ts.isInterfaceDeclaration(parent.parent) && parent.parent.name.text === "TextEncoder";
  });
  if (encodeResult) return { kind: "record", shapeId: ctx.shapes.intern([{ name: "read", type: F64 }, { name: "written", type: F64 }]) };
  // WHATWG codec instances have ordinary reference identity and ownership.
  // Their private encoding slot is omitted from enumeration and JSON.
  if (
    (psym?.name === "TextEncoder" || psym?.name === "TextDecoder") &&
    checker.declarationsOf(psym).some((d) =>
      (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) && ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return {
      kind: "record",
      shapeId: ctx.shapes.intern([{ name: `%${psym.name}`, type: F64 }, ...(psym.name === "TextDecoder" ? [{ name: "%fatal", type: BOOL }, { name: "%ignoreBOM", type: BOOL }, { name: "%state", type: DYN }] : [])], false, undefined, []),
    };
  }
  // string_decoder.StringDecoder: the decoder value is a two-field record
  // — the CANONICAL encoding name (construction normalizes aliases; the
  // `.encoding` property reads it) and the f64 packing the pending
  // partial sequence (the %strdec helpers' state cell). Provenance-
  // checked like Stats; construction and the write/end methods are
  // special-cased in lowerNew / lowerStringDecoderMethodCall, so the
  // record shape never surfaces.
  if (
    psym?.name === "StringDecoder" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return {
      kind: "record",
      shapeId: ctx.shapes.intern([
        { name: "%enc", type: STRING },
        { name: "%pending", type: F64 },
      ]),
    };
  }
  // Promise.withResolvers's return type — `{ promise, resolve, reject }`
  // from the overrides declaration (or es2024's PromiseWithResolvers,
  // the same shape): a real data record, but its anonymous literal lives
  // in a declaration file, which recordProvenanceOk rightly refuses for
  // lib type worlds. Map it manually with the executor's own scriptc
  // field shapes (plain-value resolve — () => void for Promise<void> —
  // and the Error-pinned reject), so both the destructured and the
  // record-holding binding forms compile. User-declared literals with
  // these member names keep the ordinary record path (their declarations
  // are not in declaration files).
  const promiseDeclarations = psym ? checker.declarationsOf(psym) : [];
  if (
    flags & ts.TypeFlags.Object &&
    promiseDeclarations.length > 0 &&
    promiseDeclarations.every((d) => d.getSourceFile().isDeclarationFile)
  ) {
    const props = checker.getPropertiesOfType(widened);
    if (
      props.length === 3 &&
      ["promise", "resolve", "reject"].every((n) => props.some((p) => p.name === n))
    ) {
      const promProp = props.find((p) => p.name === "promise")!;
      const promT = mapType(checker.getTypeOfSymbol(promProp), ctx);
      if (promT?.kind === "promise") {
        const inner = promT.inner;
        return {
          kind: "record",
          shapeId: ctx.shapes.intern(
            [
              { name: "promise", type: promT },
              {
                name: "reject",
                type: { kind: "func", params: [{ kind: "object", className: "%Error" }], ret: VOID },
              },
              {
                name: "resolve",
                type: { kind: "func", params: inner.kind === "void" ? [] : [inner], ret: VOID },
              },
            ],
            false,
            undefined,
            ["promise", "resolve", "reject"],
          ),
        };
      }
    }
  }
  // Atomics.waitAsync's two result arms -- `{ async: false; value: "not-equal" | "timed-out" }` and
  // `{ async: true; value: Promise<"ok" | "timed-out"> }` -- anonymous literals in a lib declaration file, refused by
  // recordProvenanceOk for the same reason as withResolvers above: map them manually (async a boolean, value as
  // its own type), so the union the LLVM lane's lowering builds (lowerAtomicsWaitAsync) and a program's narrowing on
  // `async` meet the same shapes.
  if (
    flags & ts.TypeFlags.Object &&
    promiseDeclarations.length > 0 &&
    promiseDeclarations.every((d) => d.getSourceFile().isDeclarationFile)
  ) {
    const props = checker.getPropertiesOfType(widened);
    if (props.length === 2 && ["async", "value"].every((n) => props.some((p) => p.name === n))) {
      const asyncT = checker.getTypeOfSymbol(props.find((p) => p.name === "async")!);
      const valueT = mapType(checker.getTypeOfSymbol(props.find((p) => p.name === "value")!), ctx);
      if ((asyncT.flags & ts.TypeFlags.BooleanLiteral) !== 0 && valueT !== null &&
        (valueT.kind === "string" || (valueT.kind === "promise" && valueT.inner.kind === "string"))) {
        return {
          kind: "record",
          shapeId: ctx.shapes.intern([{ name: "async", type: BOOL }, { name: "value", type: valueT }], false, undefined, ["async", "value"]),
        };
      }
    }
  }
  // NodeJS.ErrnoException (@types/node): an Error with optional
  // code/errno/syscall/path members. The VALUE is a plain runtime error
  // (fs/exec throw sites stamp `code`), so the type maps to the %Error
  // root — `err as NodeJS.ErrnoException` from an Error-typed value is a
  // no-op cast, error-typed listener params accept it, and the `.code`
  // read has its own lowering (errno/syscall/path stay per-member fences).
  if (isStdlibInterface("ErrnoException")) return { kind: "object", className: "%Error" };
  // spawn consumes a presence-sensitive option bag, including optional
  // stdio and env values. Keep it checked-dynamic for native normalization.
  if (isStdlibInterface("SpawnOptions")) return DYN;
  // The fetch ambient slice: under --dynamic these are island handles
  // exactly like npm-declared types. Static fetch has one deliberately
  // narrower native representation: Response is an opaque checked-
  // dynamic capsule consumed only by the Response method lowerings, and
  // RequestInit is a checked-dynamic options object consumed by native
  // fetch. AbortSignal, response Headers, and the readable Web Streams
  // slice are native handles carried by that same checked-dynamic
  // representation. Provenance, not names: a user's own `interface
  // Response` maps as a record like any other.
  // Interface OR class declarations (the shipped fallback declares
  // interfaces; @types/node's undici-types declares Response as a class).
  {
    const alias = widened.getAliasSymbol();
    if (
      !ctx.dynamic &&
      alias?.name === "ReadableStreamReadResult" &&
      checker.declarationsOf(alias).some(
        (d) =>
          ts.isTypeAliasDeclaration(d) &&
          ctx.isStdlibFile(d.getSourceFile()),
      )
    ) {
      const elemTs = widened.getAliasTypeArguments()?.[0];
      const elem =
        elemTs && elemTs.flags & ts.TypeFlags.Any
          ? DYN
          : elemTs
            ? mapType(elemTs, ctx)
            : null;
      if (!elem) return null;
      return genResultRecord(elem, VOID, ctx.shapes, ctx.unions);
    }
  }
  if (
    !ctx.dynamic &&
    psym &&
    (psym.name === "ReadableStreamReadValueResult" ||
      psym.name === "ReadableStreamReadDoneResult") &&
    checker.declarationsOf(psym).some(
      (d) =>
        ts.isInterfaceDeclaration(d) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    const elemTs = checker.getTypeArguments(widened as ts.TypeReference)[0];
    const elem =
      elemTs && elemTs.flags & ts.TypeFlags.Any
        ? DYN
        : elemTs
          ? mapType(elemTs, ctx)
          : null;
    if (!elem) return null;
    return genResultRecord(elem, VOID, ctx.shapes, ctx.unions);
  }
  if (
    psym &&
    (ISLAND_AMBIENT_TYPES as readonly string[]).includes(psym.name) &&
    !(
      psym.name === "ReadableStream" &&
      checker.declarationsOf(psym).some(
        (d) => ts.isInterfaceDeclaration(d) && isDeclaredInAmbientNamespace(d, "NodeJS"),
      )
    ) &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return ctx.dynamic ? JSVAL : DYN;
  }
  // ReadonlyMap/ReadonlySet are the SAME runtime values as Map/Set — the
  // readonly-ness is a checker-only view (no mutating members on the
  // interface), so both map to the identical IR kinds and the read-side
  // method lowerings (.has/.get/.size/iteration) dispatch unchanged.
  if (isStdlibInterface("Map") || isStdlibInterface("ReadonlyMap")) {
    const args = checker.getTypeArguments(widened as ts.TypeReference);
    if (args.length !== 2) return null;
    const key = !ctx.dynamic && (args[0]!.flags & ts.TypeFlags.Any) !== 0 ? DYN : mapPiece(args[0]!, ctx);
    const value = !ctx.dynamic && (args[1]!.flags & ts.TypeFlags.Any) !== 0 ? DYN : mapPiece(args[1]!, ctx);
    // Browser target: a Map holding engine values is the engine's own Map.
    if (browserTarget() && (!key || !value || key.kind === "jsval" || key.kind === "dyn" || value.kind === "jsval" || value.kind === "dyn")) return DYN;
    if (!key || !isSupportedMapKey(key, key.kind === "union" ? ctx.unions.get(key.unionId)?.arms : undefined)) return null;
    if (!value || !isSupportedMapValue(value)) return null;
    return mapOf(key, value);
  }
  // Native WeakMap keeps reference identities in checked-dynamic storage.
  // The runtime rejects reference kinds without a weak lifetime contract.
  if (isStdlibInterface("WeakMap") || isStdlibInterface("WeakSet")) return ctx.dynamic && !browserTarget() ? JSVAL : DYN;
  // Browser target: the page's own WeakRef and FinalizationRegistry (the `new` lowering), held dynamically.
  if (browserTarget() && (isStdlibInterface("WeakRef") || isStdlibInterface("FinalizationRegistry"))) return DYN;
  // Set<T>: Map's sibling — same provenance rule and key domain.
  // Anything else stays unmapped;
  // the `new Set` lowering names the offending element type specifically.
  if (isStdlibInterface("Set") || isStdlibInterface("ReadonlySet")) {
    const args = checker.getTypeArguments(widened as ts.TypeReference);
    if (args.length !== 1) return null;
    const elem = !ctx.dynamic && (args[0]!.flags & ts.TypeFlags.Any) !== 0 ? DYN : mapPiece(args[0]!, ctx);
    if (browserTarget() && (!elem || elem.kind === "jsval" || elem.kind === "dyn")) return DYN;
    if (!elem || !isSupportedSetElem(elem, elem.kind === "union" ? ctx.unions.get(elem.unionId)?.arms : undefined)) return null;
    return setOf(elem);
  }
  const collectionView = mapCollectionView(widened, ctx);
  if (collectionView) return collectionView;
  // Date: a TimeClip'd epoch-millisecond scalar in the static runtime.
  // This supports stored/passed values and the read-only getter slice;
  // identity and mutation stay fenced because the scalar deliberately
  // carries no object identity.
  if (isStdlibInterface("Date")) return DATE_T;
  // RegExp: a reference to the lib RegExp interface — provenance, not the
  // name (a user's own `interface RegExp` maps as a record). Regex values
  // are literals interned as immortal statics; the kind is fenced out of
  // array elements, union arms, and Map keys/values above/below.
  if (isStdlibInterface("RegExp")) {
    return { kind: "regex" };
  }
  if (isStdlibInterface("Segmenter") || isStdlibInterface("Segments") || isStdlibInterface("SegmentData")) return DYN;
  // Typed arrays: references to the lib's Uint8Array/Uint32Array/
  // Float32Array/Float64Array interfaces (provenance, not names). The es2022+ lib
  // declares them generic over the backing buffer (`Uint8Array<ArrayBuffer>`
  // in error text) — the type argument is irrelevant here: no free-standing
  // ArrayBuffer value exists. The other TypedArray flavors stay
  // unmapped (the record path's index-signature check rejects them).
  // RegExpMatchArray (s.match's result) IS a string[] here — the honest
  // slice: [whole match, ...captures]. Nonparticipating captures use the
  // array's undefined element state; numeric access preserves that state.
  if (isStdlibInterface("RegExpMatchArray")) return arrayOf(STRING);
  // TemplateStringsArray (a tag function's first parameter): a string[] —
  // the cooked spans the templateStrings site value carries. The `.raw`
  // extra fences per member like RegExpMatchArray's `.index`/`.input`.
  if (isStdlibInterface("TemplateStringsArray")) return arrayOf(STRING);
  // RegExpExecArray (matchAll's row type): the same honest slice.
  if (isStdlibInterface("RegExpExecArray")) return arrayOf(STRING);
  // RegExpStringIterator<RegExpExecArray> (matchAll's checker result): the
  // VALUE-position spelling of the eager drain — the intrinsic already
  // materializes string[][] (lazy vs eager is unobservable: strings are
  // immutable and the spec clones the regex at the call), so a stored
  // `const urlMatches = output.matchAll(re)` types as exactly that array.
  if (isStdlibInterface("RegExpStringIterator")) return arrayOf(arrayOf(STRING));
  // NodeJS.Timeout / the fallback `Timeout` interface (setTimeout's return)
  // maps to F64 — the numeric timer handle. The `.ref`/`.unref`/`.hasRef`
  // methods lower over that handle (loop-liveness bookkeeping); `Timeout |
  // null` becomes `number | null`, and clearTimeout/clearInterval take the
  // handle. Provenance-checked like the other named interfaces.
  if (isStdlibInterface("Timeout")) return F64;
  // NodeJS.Immediate / the fallback `Immediate` (setImmediate's return):
  // the same numeric-handle story over the check-phase queue — its own id
  // space, so clearTimeout of an Immediate no-ops like Node.
  if (isStdlibInterface("Immediate")) return F64;
  if (isStdlibInterface("ArrayBuffer") || isStdlibInterface("PropertyDescriptor") || isStdlibInterface("ProcessVersions")) return DYN;
  // SharedArrayBuffer on the native lane: the runtime's shared storage
  // (scr_shared.c) behind the same checked-dynamic buffer value as an
  // ArrayBuffer. WasmGC lanes keep their own rule.
  if (isStdlibInterface("SharedArrayBuffer") && !wasmGcLaneTarget()) return DYN;
  if (Object.values(FORK_BYTES_ELEMENT_NAME).some((name) => isStdlibInterface(`${name}Constructor`))) return DYN;
  if (isStdlibInterface("Uint8Array")) return bytesOf("u8");
  if (isStdlibInterface("Uint32Array")) return bytesOf("u32");
  if (isStdlibInterface("Uint8ClampedArray")) return bytesOf("u8c");
  if (isStdlibInterface("Int8Array")) return bytesOf("i8");
  if (isStdlibInterface("Uint16Array")) return bytesOf("u16");
  if (isStdlibInterface("Int16Array")) return bytesOf("i16");
  // Int32Array: the signed 32-bit kind (element reads sign-extend, writes
  // ToInt32-wrap) — the Atomics.wait sleep idiom constructs one over a
  // SharedArrayBuffer, and the i32 semantics hold for every other use.
  if (isStdlibInterface("Int32Array")) return bytesOf("i32");
  if (isStdlibInterface("Float32Array")) return bytesOf("f32");
  if (isStdlibInterface("Float64Array")) return bytesOf("f64");
  // DataView: the ONE view kind — a u8 bytes value whose runtime
  // representation borrows (aliases) its owner's storage, so reads through
  // it see writes to the source exactly like JS. The checker keeps the
  // DataView and typed-array member surfaces apart; at the IR level both
  // are bytes<u8>.
  if (isStdlibInterface("DataView")) return bytesOf("u8");
  // Node's Buffer IS a Uint8Array subclass — ONE runtime representation
  // (the u8 bytes kind). Declared `interface Buffer` by the shipped
  // fallback and by @types/node (whose NonSharedBuffer alias resolves to
  // the same symbol); provenance-checked like URL.
  if (
    psym?.name === "Buffer" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return bytesOf("u8");
  }
  // URL: the WHATWG URL instance type — declared as a global `interface
  // URL` (the shipped fallback, and @types/node's globals) AND as `class
  // URL` in @types/node's "url" module (`new URL(x)` types as the class's
  // instance type). Provenance, not the name: a user's own URL maps as a
  // record/class like any other.
  if (
    psym?.name === "URL" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return { kind: "url" };
  }
  // URLSearchParams: the WHATWG live query view — declared as a global
  // interface by the shipped fallback and by @types/node (plus `class
  // URLSearchParams` in the "url" module). Provenance-checked like URL.
  if (
    psym?.name === "URLSearchParams" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return { kind: "searchParams" };
  }
  // fs.Stats: @types/node's `class Stats` (module "fs") or the fallback
  // declarations' interface. Provenance-checked like URL.
  if (
    psym?.name === "Stats" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return { kind: "stats" };
  }
  // Capacity snapshots and options keep their live object representation
  // across numeric/BigInt overloads, runtime options, and callbacks.
  if (
    (psym?.name === "StatsFs" || psym?.name === "BigIntStatsFs" || psym?.name === "StatFsOptions") &&
    checker.declarationsOf(psym).some(
      (d) => (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) && isDeclaredInAmbientModule(d, "fs"),
    )
  ) return DYN;
  // fs/promises.FileHandle: an owned descriptor object. Module provenance
  // distinguishes it from user interfaces with the same name; both the
  // fallback and @types/node declare it in "fs/promises".
  if (
    psym?.name === "FileHandle" &&
    checker.declarationsOf(psym).some(
      (d) =>
        ts.isInterfaceDeclaration(d) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "fs/promises"),
    )
  ) {
    return { kind: "fileHandle" };
  }
  // child_process.SpawnSyncReturns: @types/node's generic interface (the
  // Buffer/string split is re-checked at the stdout/stderr READ — status
  // reads work either way) or the fallback declarations' plain interface.
  // Provenance-checked like Stats.
  if (
    psym?.name === "SpawnSyncReturns" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return { kind: "spawnRes" };
  }
  if (isWorkerHandleSymbol(psym, ctx)) return DYN;
  // child_process.ChildProcess and @types/node's stdio-refined return
  // interfaces: all carry the same runtime child handle; the generic
  // refinements only tell the checker which stdio properties are null.
  if (
    psym !== undefined &&
    (psym.name === "ChildProcess" ||
      psym.name === "ChildProcessWithoutNullStreams" ||
      psym.name === "ChildProcessByStdio") &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "child_process"),
    )
  ) {
    return { kind: "child" };
  }
  // net.Server / net.Socket: @types/node's classes or the fallback
  // declarations' interfaces. The NAME is ambiguous across builtin
  // modules (http.Server, tls.Socket share it), so the provenance check
  // adds the ENCLOSING AMBIENT MODULE: both @types/node and the fallback
  // declare these inside `declare module "net"` — a declaration outside
  // that module (http's Server) stays unmapped and fences at its use
  // site.
  if (
    (psym?.name === "Server" || psym?.name === "Socket" || psym?.name === "TLSSocket") &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        (isDeclaredInAmbientModule(d, "net") ||
          // http.Server extends net.Server in @types/node — and tls.Server
          // / https.Server extend it transitively: same lowered surface
          // (listen/close/address/'error'), same handle kind. tls.TLSSocket
          // extends net.Socket the same way: post-handshake it IS a net
          // socket to every lowered member.
          (psym.name === "Server" &&
            (isDeclaredInAmbientModule(d, "http") ||
              isDeclaredInAmbientModule(d, "tls") ||
              isDeclaredInAmbientModule(d, "https"))) ||
          (psym.name === "TLSSocket" && isDeclaredInAmbientModule(d, "tls"))),
    )
  ) {
    return psym.name === "Server" ? { kind: "netServer" } : { kind: "netSocket" };
  }
  // tls.SecureContext: the opaque parsed-cert/key handle SNI callbacks
  // answer with (tls.createSecureContext({ cert, key }) mints it; the TLS
  // server's handshake consumes it). Module-checked like net.Server —
  // @types/node declares `interface SecureContext` inside `declare module
  // "tls"`, and the shipped fallback mirrors it.
  if (
    psym?.name === "SecureContext" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "tls"),
    )
  ) {
    return { kind: "secureCtx" };
  }
  // Scrypt's runtime options retain property accessors and aliases. Use
  // checked values so presence probes and repeated getter reads match Node.
  if (psym?.name === "ScryptOptions" && checker.declarationsOf(psym).some(
    (d) => ts.isInterfaceDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()) && isDeclaredInAmbientModule(d, "crypto"),
  )) return DYN;
  // crypto.Hash / crypto.Hmac: native incremental digest handles. Keep
  // provenance module-qualified so user classes with these common names
  // retain their ordinary structural/class representation.
  if (
    (psym?.name === "Hash" || psym?.name === "Hmac") &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "crypto"),
    )
  ) {
    return psym.name === "Hash" ? CRYPTOHASH_T : CRYPTOHMAC_T;
  }
  // fs.FSWatcher: the fs.watch handle (scr_watch.c). Module-checked like
  // net.Server — @types/node declares `interface FSWatcher extends
  // EventEmitter` inside `declare module "fs"`, and the shipped fallback
  // mirrors it.
  if (
    psym?.name === "FSWatcher" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "fs"),
    )
  ) {
    return { kind: "fsWatcher" };
  }
  // The piped child-output stream, under BOTH spellings @types/node uses
  // for it: stream.Readable (ChildProcess.stdout's declared type — the
  // class inside `declare module "stream"`) and NodeJS.ReadableStream
  // (the global-namespace interface real code writes in its own
  // signatures — the portless prefixStream/NgrokChildProcess idiom). In
  // a static program every value of either type ARISES from
  // child.stdout/stderr — anything else producing one fences at its
  // producing site. The NodeJS namespace check keeps the web
  // ReadableStream (undici-types' whatwg stream, generic, no ambient
  // namespace) unmapped.
  // The process output streams as first-class VALUES, under the two
  // spellings @types/node uses: tty.WriteStream (process.stdout's own
  // intersection base — `WriteStream & { fd: 1 }` resolves through the
  // handle-refinement path below) and NodeJS.WritableStream (the
  // global-namespace interface real code writes in its own signatures —
  // prefixStream's `output` param). The representation is the raw fd
  // scalar; the lowered surface is write(string).
  if (
    (psym?.name === "WriteStream" &&
      checker.declarationsOf(psym).some(
        (d) =>
          (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
          ctx.isStdlibFile(d.getSourceFile()) &&
          isDeclaredInAmbientModule(d, "tty"),
      )) ||
    (psym?.name === "WritableStream" &&
      checker.declarationsOf(psym).some(
        (d) =>
          ts.isInterfaceDeclaration(d) &&
          ctx.isStdlibFile(d.getSourceFile()) &&
          isDeclaredInAmbientNamespace(d, "NodeJS"),
      ))
  ) {
    return PROCSTREAM_T;
  }
  // A piped child stdin writer. The fallback declarations give it the
  // dedicated ChildStdin name; @types/node spells the same value as
  // stream.Writable. As with stream.Readable below, unsupported producers
  // of the broad @types class fence where they are constructed.
  if (
    (psym?.name === "ChildStdin" &&
      checker.declarationsOf(psym).some(
        (d) =>
          ts.isInterfaceDeclaration(d) &&
          ctx.isStdlibFile(d.getSourceFile()) &&
          isDeclaredInAmbientModule(d, "child_process"),
      )) ||
    (psym?.name === "Writable" &&
      checker.declarationsOf(psym).some(
        (d) =>
          (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
          ctx.isStdlibFile(d.getSourceFile()) &&
          isNodeTypesPath(d.getSourceFile().fileName) &&
          isDeclaredInAmbientModule(d, "stream"),
      ))
  ) {
    return { kind: "childWriter" };
  }
  // The static node:stream classes (the shipped fallback declarations —
  // NOT @types/node, whose stream.Readable also types child stdio; under
  // @types/node the childStream mapping below keeps priority and the
  // static stream classes stand down). Checked BEFORE the childStream
  // branch: the fallback's Readable must map to the runtime class, and
  // under the fallback child.stdout is NodeJS.ReadableStream (its own
  // branch below), so the two never collide.
  for (const [irName, rec] of RUNTIME_STREAM_CLASSES) {
    if (
      psym?.name === rec.lib &&
      checker.declarationsOf(psym).some(
        (d) =>
          ts.isClassDeclaration(d) &&
          ctx.isStdlibFile(d.getSourceFile()) &&
          !isNodeTypesPath(d.getSourceFile().fileName) &&
          isDeclaredInAmbientModule(d, "stream"),
      )
    ) {
      return { kind: "object", className: irName };
    }
  }
  if (
    (psym?.name === "Readable" &&
      checker.declarationsOf(psym).some(
        (d) =>
          (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
          ctx.isStdlibFile(d.getSourceFile()) &&
          isDeclaredInAmbientModule(d, "stream"),
      )) ||
    (psym?.name === "ReadableStream" &&
      checker.declarationsOf(psym).some(
        (d) =>
          ts.isInterfaceDeclaration(d) &&
          ctx.isStdlibFile(d.getSourceFile()) &&
          isDeclaredInAmbientNamespace(d, "NodeJS"),
      ))
  ) {
    return { kind: "childStream" };
  }
  // dgram.Socket: the same ambiguous "Socket" name disambiguated by its
  // enclosing ambient module — @types/node's `class Socket extends
  // EventEmitter` and the fallback declarations' interface both live
  // inside `declare module "dgram"`.
  if (
    psym?.name === "Socket" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "dgram"),
    )
  ) {
    return { kind: "dgramSocket" };
  }
  // node:test's TestContext — the test-body parameter (`test('x', (t) =>
  // ...)`). @types/node's `class TestContext` and the fallback
  // declarations' interface both live inside `declare module "node:test"`
  // (isDeclaredInAmbientModule answers for both spellings).
  if (
    psym?.name === "TestContext" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "test"),
    )
  ) {
    return { kind: "testCtx" };
  }
  // NodeJS.ErrnoException: @types/node's `interface ErrnoException extends
  // Error` (dns/fs callback error types). It IS an Error at runtime — map
  // it to the runtime %Error hierarchy like the lib Error interfaces
  // above; the optional errno/code/path/syscall extras fence per member
  // (the .stack stance). Provenance-checked like the rest.
  if (
    psym?.name === "ErrnoException" &&
    checker.declarationsOf(psym).some(
      (d) => ts.isInterfaceDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    return { kind: "object", className: "%Error" };
  }
  // http.Agent / https.Agent — the Agent VALUE is a checked-dynamic
  // handle (new http.Agent lowers to the dyn handle whose members
  // dispatch through the handle ops), so the TYPE maps to dyn: a typed
  // binding, parameter, or field carrying an Agent stays usable instead
  // of fencing at the declaration. Module-checked like the rest (https'
  // Agent extends http's; both live in their ambient modules).
  if (
    psym?.name === "Agent" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        (isDeclaredInAmbientModule(d, "http") || isDeclaredInAmbientModule(d, "https")),
    )
  ) {
    return { kind: "dyn" };
  }
  // http.IncomingMessage / http.ServerResponse — module-checked like
  // net.Server (the names repeat nowhere today, but provenance stays the
  // rule).
  if (
    (psym?.name === "IncomingMessage" || psym?.name === "ServerResponse") &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "http"),
    )
  ) {
    return psym.name === "IncomingMessage" ? { kind: "httpReq" } : { kind: "httpRes" };
  }
  // http2's compatibility surface (the allowHTTP1 lowering): the secure
  // server IS a net server (listen/close/address/emit ride the same
  // handle), and Http2ServerRequest/Response ARE the http req/res kinds —
  // every connection the lowering accepts is HTTP/1.1, exactly the case
  // where Node hands the compatibility objects the http.IncomingMessage /
  // ServerResponse surface. h2-only members (stream, session) fence per
  // member at their use sites (lower-server.ts). Module-checked like the
  // rest.
  if (
    (psym?.name === "Http2SecureServer" ||
      psym?.name === "Http2ServerRequest" ||
      psym?.name === "Http2ServerResponse") &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "http2"),
    )
  ) {
    return psym.name === "Http2SecureServer"
      ? { kind: "netServer" }
      : psym.name === "Http2ServerRequest"
        ? { kind: "httpReq" }
        : { kind: "httpRes" };
  }
  // The REAL h2 surface (scr_http2.c): the h2c server is a net server
  // like the secure one; sessions and streams are first-class handle
  // kinds (client and server flavors share a kind — the runtime handle
  // carries the role). Module-checked like the rest.
  if (
    (psym?.name === "Http2Server" || psym?.name === "Http2Session" ||
      psym?.name === "ClientHttp2Session" || psym?.name === "ServerHttp2Session" ||
      psym?.name === "ClientHttp2Stream" || psym?.name === "ServerHttp2Stream") &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "http2"),
    )
  ) {
    return psym.name === "Http2Server"
      ? { kind: "netServer" }
      : psym.name === "ClientHttp2Stream" || psym.name === "ServerHttp2Stream"
        ? { kind: "http2Stream" }
        : { kind: "http2Session" };
  }
  // http.ClientRequest (http.request/http.get results) — module-checked
  // like IncomingMessage.
  if (
    psym?.name === "ClientRequest" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "http"),
    )
  ) {
    return { kind: "httpClientReq" };
  }
  // NodeJS.ProcessEnv: @types/node's interface (Dict<string> plus a TZ?
  // member) maps to the PURE index-signature shape it structurally is —
  // `{ [k: string]: string | undefined }` (TZ is just another
  // string-or-undefined key and reads through the overflow like the rest).
  // What makes `process.env` as a VALUE representable (the snapshot
  // record) and ProcessEnv-typed parameters mappable. The fallback
  // declarations' anonymous env type takes the pureIndexShape path below
  // and interns the SAME shape.
  if (
    psym?.name === "ProcessEnv" &&
    checker.declarationsOf(psym).some(
      (d) => ts.isInterfaceDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    const value = withUndefinedArm(STRING, ctx.unions);
    if (!value) return null;
    return { kind: "record", shapeId: ctx.shapes.intern([], false, value, []) };
  }
  // Promise<T>: a reference to the lib Promise interface. The inner type
  // maps recursively; promise-of-unmappable stays unmappable.
  if (isStdlibInterface("Promise")) {
    const arg = checker.getTypeArguments(widened as ts.TypeReference)[0];
    if (!arg) return null;
    // Promise<never> — a throw-only async function's inference. Like sync
    // `never` in return position (declaredReturnType), the honest reading
    // is "void with a stronger guarantee": the promise only ever rejects,
    // so no await can observe a fulfillment value. `never` VALUES outside
    // a promise stay unmapped.
    if (arg.flags & ts.TypeFlags.Never) return { kind: "promise", inner: VOID };
    // Promise<any> in a STATIC build (untyped JS entries: `new
    // Promise((resolve) => ...)` infers any): the settled value rides the
    // dyn arm exactly like Promise<unknown> — every use of the awaited
    // value is checked-dynamic, the same honesty `unknown` gets. Dynamic
    // builds keep the jsval mapping below (an engine promise is one
    // handle).
    if (arg.flags & ts.TypeFlags.Any && !ctx.dynamic) return { kind: "promise", inner: DYN };
    const inner = mapPiece(arg, ctx);
    if (!inner) return null;
    return { kind: "promise", inner };
  }
  // Native collection iterators use checked runtime iterator objects.
  if (isStdlibInterface("MapIterator") || isStdlibInterface("SetIterator") || isStdlibInterface("ArrayIterator") || isStdlibInterface("StringIterator") || isStdlibInterface("Iterator") || isStdlibInterface("IteratorObject")) return DYN;
  // Iterable<T>: ANY iterable flows in (arrays, Sets, Map views, generators,
  // class iterators), so the parameter is checked-dynamic: for-of walks the
  // checked iterator protocol and checks each element to the loop
  // variable's type T. The call site boxes its concrete argument.
  if (isStdlibInterface("Iterable")) return DYN;
  // (And what `for await` walks: an async generator, a class, or an object with the method.)
  if (tsUntyped() && ASYNC_ITERABLES.some(isStdlibInterface)) return DYN;
  // (And `keys(): IterableIterator<K> { return this.map.keys(); }`: the iterator of a Map, a Set or a list is no generator.)
  if (tsUntyped() && isStdlibInterface("IterableIterator")) return DYN;
  // Generator<T, TReturn, TNext>, AsyncGenerator<T, TReturn, TNext> (and
  // the lib's IterableIterator<T, ...>, the older sync annotation spelling):
  // the generator kind. Channel normalization keeps the runtime honest:
  //   yield channel  — T must be a real value type (a generator that could
  //                    only yield undefined has no C value form); `never`
  //                    (a generator that never yields) rides the VOID
  //                    sentinel — the suspended branch is unreachable.
  //   return channel — void/undefined/never carry no value (VOID: the
  //                    done-value is the undefined arm); any/unknown ride
  //                    dyn; else the mapped type.
  //   next channel   — void/undefined/never mean valueless resumes (the
  //                    undefined UNIT: `.next()` sends nothing, yields are
  //                    statement-position); any/unknown ride dyn (`.next(v)`
  //                    boxes; the yield expression reads checked-dynamic);
  //                    else the mapped type (`.next(v)` requires its
  //                    argument — fenced at the call).
  // Mixed dyn/concrete value channels share checked storage, so either
  // branch of the result record has the same representation.
  if (isStdlibInterface("Generator") || isStdlibInterface("AsyncGenerator") || isStdlibInterface("IterableIterator")) {
    const args = checker.getTypeArguments(widened as ts.TypeReference);
    const channels = genChannels(args[0], args[1], args[2], ctx);
    if (!channels) return null;
    // The result record must exist too (its union must be legal), or
    // `.next()` could never answer — mapped generators always resume.
    if (!genResultRecord(channels.yieldT, channels.retT, ctx.shapes, unions)) return null;
    return {
      kind: "generator",
      ...(isStdlibInterface("AsyncGenerator") ? { async: true as const } : {}),
      ...channels,
    };
  }
  // IteratorResult<T, TReturn> — the checker's type of `g.next()` (an
  // alias for IteratorYieldResult<T> | IteratorReturnResult<TReturn>):
  // maps to the SAME interned record genResume answers, so `const r =
  // g.next()` binds without an annotation and reads flow.
  {
    const alias = widened.getAliasSymbol();
    if (
      alias?.name === "IteratorResult" &&
      checker.declarationsOf(alias).some(
        (d) => ts.isTypeAliasDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()),
      )
    ) {
      const targs = widened.getAliasTypeArguments() ?? [];
      const channels = genChannels(targs[0], targs[1], undefined, ctx);
      if (!channels) return null;
      return genResultRecord(channels.yieldT, channels.retT, ctx.shapes, unions);
    }
  }
  // PromiseSettledResult<T>'s parts: the lib's PromiseFulfilledResult<T> /
  // PromiseRejectedResult interfaces map to the documented HONEST SUBSET
  // record { status: string } — `value` (T) and `reason` (any) have no
  // record-field representation here (void fields don't exist; a jsval
  // field would absorb the record), and the manual-allSettled pattern this
  // mapping exists for (pMap) discards them. Construction literals still
  // EVALUATE a dropped initializer for its effects — the awaited mapper —
  // via the object-literal lowering's drop path. Both interfaces intern
  // the SAME shape, so the settled union collapses to one record arm and
  // status keeps its string reads/comparisons. SEMANTICS.md 46.
  // net/dgram AddressInfo and dgram RemoteInfo: stdlib interfaces over
  // data properties, interned EXPLICITLY (the record path's provenance
  // fence keeps .d.ts shapes out of the structural walk — the
  // PromiseFulfilledResult precedent). RemoteInfo's 'IPv4' | 'IPv6'
  // family widens to string here; the runtime only ever answers "IPv4"
  // (udp4 is the one lowered socket type).
  // child_process.ExecFileSyncOptionsWithStringEncoding: the exec-options
  // interface interned explicitly on the AddressInfo pattern, so a TYPED
  // options value (`const commandOptions: ExecFileSyncOptions... = {...}`,
  // a runner function's options parameter) flows to execFileSync/execSync
  // as a runtime record — the windows-ca command-runner idiom. The fields
  // are the members the exec lowering honestly implements: encoding
  // (required — the "WithStringEncoding" refinement), cwd/input/timeout,
  // stdio (the "pipe"/"ignore" string or 3-tuple forms — a runtime array
  // is string[]; unsupported runtime modes throw at the call), and the
  // accepted-but-inert maxBuffer/windowsHide. Members outside this set
  // (env, killSignal, shell, uid, ...) keep the shape unmatched — their
  // literals fence at the shape check instead of silently dropping.
  if (isStdlibInterface("ExecFileSyncOptionsWithStringEncoding")) {
    const optStr = withUndefinedArm(STRING, ctx.unions);
    const optNum = withUndefinedArm(F64, ctx.unions);
    const optBool = withUndefinedArm(BOOL, ctx.unions);
    const stdioArms = sortArms([arrayOf(STRING), STRING, UNDEFINED_T]);
    const stdio: IrType = { kind: "union", unionId: ctx.unions.intern(stdioArms) };
    if (!optStr || !optNum || !optBool) return null;
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: "cwd", type: optStr },
          { name: "encoding", type: STRING },
          { name: "input", type: optStr },
          { name: "maxBuffer", type: optNum },
          { name: "stdio", type: stdio },
          { name: "timeout", type: optNum },
          { name: "windowsHide", type: optBool },
        ],
        false,
        undefined,
        ["encoding", "cwd", "input", "timeout", "stdio", "maxBuffer", "windowsHide"],
      ),
    };
  }
  if (isStdlibInterface("AddressInfo")) {
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: "address", type: STRING },
          { name: "family", type: STRING },
          { name: "port", type: F64 },
        ],
        false,
        undefined,
        ["address", "family", "port"],
      ),
    };
  }
  // Filesystem options are data records. Keep their declared optional fields
  // instead of allowing arbitrary standard-library interfaces into records.
  if (
    (psym?.name === "FileReadOptions" || psym?.name === "ReadOptions" || psym?.name === "ReadOptionsWithBuffer" || psym?.name === "WriteOptions") &&
    checker.declarationsOf(psym).some((d) => ts.isInterfaceDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()) &&
      (isDeclaredInAmbientModule(d, "fs/promises") || isDeclaredInAmbientModule(d, "fs")))
  ) {
    const fields: { name: string; type: IrType }[] = [];
    for (const property of checker.getPropertiesOfType(widened)) {
      if (!["buffer", "offset", "length", "position"].includes(property.name)) return null;
      const type = mapType(checker.getTypeOfSymbol(property), ctx);
      if (!type) return null;
      fields.push({ name: property.name, type });
    }
    const order = fields.map((field) => field.name);
    fields.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    return { kind: "record", shapeId: ctx.shapes.intern(fields, false, undefined, order) };
  }
  // fs/promises FileReadResult<T> / FileWriteResult<T>: the two-field
  // null-prototype objects returned by FileHandle.read/write. The native
  // record does not model the prototype (unobservable through the lowered
  // surface); it preserves the caller buffer/string by reference.
  if (
    (psym?.name === "FileReadResult" || psym?.name === "FileWriteResult" || psym?.name === "FileReadvResult" || psym?.name === "FileWritevResult" || psym?.name === "ReadVResult" || psym?.name === "WriteVResult") &&
    checker.declarationsOf(psym).some(
      (d) =>
        ts.isInterfaceDeclaration(d) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        (isDeclaredInAmbientModule(d, "fs/promises") ||
          ((psym.name === "ReadVResult" || psym.name === "WriteVResult") && isDeclaredInAmbientModule(d, "fs"))),
    )
  ) {
    const args = checker.getTypeArguments(widened as ts.TypeReference);
    if (args.length !== 1) return null;
    const vector = psym.name === "FileReadvResult" || psym.name === "FileWritevResult" || psym.name === "ReadVResult" || psym.name === "WriteVResult";
    const emptyVector = vector && checker.isArrayType(args[0]!) &&
      (checker.getTypeArguments(args[0]! as ts.TypeReference)[0]!.flags & ts.TypeFlags.Never) !== 0;
    const payload = emptyVector ? arrayOf(bytesOf("u8")) : mapType(args[0]!, ctx);
    if (!payload || (vector
      ? !(payload.kind === "array" && payload.elem.kind === "bytes" && payload.elem.elem === "u8")
      : !(payload.kind === "string" || (payload.kind === "bytes" && payload.elem === "u8")))) {
      return null;
    }
    const count = psym.name === "FileReadResult" || psym.name === "FileReadvResult" || psym.name === "ReadVResult" ? "bytesRead" : "bytesWritten";
    const payloadName = vector ? "buffers" : "buffer";
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: payloadName, type: payload },
          { name: count, type: F64 },
        ],
        false,
        undefined,
        [count, payloadName],
      ),
    };
  }
  // fs.Dirent (readdirSync's withFileTypes rows): interned explicitly on
  // the AddressInfo pattern. The VISIBLE fields are Node's own keys (name,
  // parentPath — Object.keys order matches Node via declaredOrder); the
  // hidden %dtype field carries the entry kind (libuv's UV_DIRENT
  // encoding) that the isFile/isDirectory/isSymbolicLink call lowerings
  // read (lowerDirentMethodCall — the StringDecoder pattern, so the
  // %-field never surfaces through the lowered Dirent surface itself;
  // JSON.stringify of a Dirent would show it — the documented
  // internal-shape edge). @types/node declares Dirent<Name> generic over
  // the name's encoding — only the string instantiation maps (the
  // encoding:'buffer' readdir form has no lowering); the shipped fallback
  // declares it concrete (an interface; @types/node uses a class — both
  // provenance-checked, the Buffer/URL pattern).
  if (
    psym?.name === "Dirent" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    const args = checker.getTypeArguments(widened as ts.TypeReference);
    if (args.length > 1) return null;
    if (args.length === 1) {
      const t = args[0] && mapType(args[0], ctx);
      if (!t || t.kind !== "string") return null;
    }
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: "%dtype", type: F64 },
          { name: "name", type: STRING },
          { name: "parentPath", type: STRING },
        ],
        false,
        undefined,
        ["name", "parentPath"],
      ),
    };
  }
  // os.UserInfo (os.userInfo()'s result): a stdlib data interface interned
  // explicitly, the AddressInfo pattern. The shipped fallback declares it
  // concrete; @types/node declares UserInfo<T>, where only the string
  // instantiation maps (UserInfo<Buffer> — the encoding:'buffer' option —
  // stays unmapped; the call-site lowering fences the option form anyway).
  // shell is the declared `string | null` union; POSIX always answers the
  // string arm. Key order is Node's runtime insertion order (node_os.cc
  // builds uid, gid, username, homedir, shell), so Object.keys over the
  // record answers exactly Node.
  if (isStdlibInterface("UserInfo")) {
    const args = checker.getTypeArguments(widened as ts.TypeReference);
    if (args.length > 1) return null;
    if (args.length === 1) {
      const t = args[0] && mapType(args[0], ctx);
      if (!t || t.kind !== "string") return null;
    }
    const shellArms = sortArms([NULL_T, STRING]);
    const shell: IrType = { kind: "union", unionId: ctx.unions.intern(shellArms) };
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: "gid", type: F64 },
          { name: "homedir", type: STRING },
          { name: "shell", type: shell },
          { name: "uid", type: F64 },
          { name: "username", type: STRING },
        ],
        false,
        undefined,
        ["uid", "gid", "username", "homedir", "shell"],
      ),
    };
  }
  // crypto.X509Certificate — the Dirent-style data record: THREE visible
  // fields (fingerprint and the validFrom/validTo validity window, all
  // computed at construction by the new-expression lowering). Module-
  // checked like SecureContext; @types/node declares the class inside
  // `declare module "crypto"`, the shipped fallback mirrors it.
  // JSON.stringify of one shows the three fields where Node's
  // internal-slot object shows {} — the Dirent %dtype edge's cousin.
  if (
    psym?.name === "X509Certificate" &&
    checker.declarationsOf(psym).some(
      (d) =>
        (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) &&
        ctx.isStdlibFile(d.getSourceFile()) &&
        isDeclaredInAmbientModule(d, "crypto"),
    )
  ) {
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: "fingerprint", type: STRING },
          { name: "validFrom", type: STRING },
          { name: "validTo", type: STRING },
        ],
        false,
        undefined,
        ["fingerprint", "validFrom", "validTo"],
      ),
    };
  }
  // process.cpuUsage()/threadCpuUsage()'s {user, system} microsecond
  // record and resourceUsage()'s getrusage record — stdlib data
  // interfaces interned explicitly (the RemoteInfo pattern; declared
  // order is Node's own construction order, so Object.keys agrees).
  if (isStdlibInterface("CpuUsage")) {
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: "system", type: F64 },
          { name: "user", type: F64 },
        ],
        false,
        undefined,
        ["user", "system"],
      ),
    };
  }
  if (isStdlibInterface("ResourceUsage")) {
    const names = [
      "userCPUTime", "systemCPUTime", "maxRSS", "sharedMemorySize",
      "unsharedDataSize", "unsharedStackSize", "minorPageFault",
      "majorPageFault", "swappedOut", "fsRead", "fsWrite", "ipcSent",
      "ipcReceived", "signalsCount", "voluntaryContextSwitches",
      "involuntaryContextSwitches",
    ];
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [...names].sort().map((name) => ({ name, type: F64 })),
        false,
        undefined,
        names,
      ),
    };
  }
  if (isStdlibInterface("RemoteInfo")) {
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [
          { name: "address", type: STRING },
          { name: "family", type: STRING },
          { name: "port", type: F64 },
          { name: "size", type: F64 },
        ],
        false,
        undefined,
        ["address", "family", "port", "size"],
      ),
    };
  }
  // os.NetworkInterfaceInfoIPv4/IPv6 (the arms of networkInterfaces()'s
  // NetworkInterfaceInfo union): stdlib data interfaces interned explicitly,
  // the AddressInfo pattern. The family literal types widen to string
  // (RemoteInfo's rule); IPv4's optional scopeid is the undefined-armed
  // union (holding undefined at runtime — Node omits the key), IPv6's is a
  // plain number. Declared order is Node's runtime insertion order
  // (lib/os.js builds address..cidr then appends scopeid), so Object.keys
  // over a row answers exactly Node.
  if (isStdlibInterface("NetworkInterfaceInfoIPv4") || isStdlibInterface("NetworkInterfaceInfoIPv6")) {
    const v6 = psym!.name === "NetworkInterfaceInfoIPv6";
    const cidrArms = sortArms([NULL_T, STRING]);
    const cidr: IrType = { kind: "union", unionId: ctx.unions.intern(cidrArms) };
    const scopeid = v6 ? F64 : withUndefinedArm(F64, ctx.unions);
    if (!scopeid) return null;
    const fields = [
      { name: "address", type: STRING },
      { name: "cidr", type: cidr },
      { name: "family", type: STRING },
      { name: "internal", type: BOOL },
      { name: "mac", type: STRING },
      { name: "netmask", type: STRING },
      { name: "scopeid", type: scopeid },
    ];
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(fields, false, undefined, [
        "address", "netmask", "family", "mac", "internal", "cidr", "scopeid",
      ]),
    };
  }
  // PromiseFulfilledResult<T> { status, value: T } and PromiseRejectedResult
  // { status, reason: dyn } are two distinct records, so PromiseSettledResult<T>
  // is a discriminated union on `status` (the generic union mapping derives the
  // discriminant from the lib's literal types). A rejection reason is any value,
  // so it rides the checked-dynamic slot. A fulfilled value with no field
  // representation (void/unit, or unmappable) keeps the status-only subset:
  // construction literals still evaluate the dropped initializer for effects.
  if (isStdlibInterface("PromiseRejectedResult") && browserTarget()) {
    return {
      kind: "record",
      shapeId: ctx.shapes.intern(
        [{ name: "reason", type: DYN }, { name: "status", type: STRING }], false, undefined, ["status", "reason"]),
    };
  }
  if (isStdlibInterface("PromiseFulfilledResult") || isStdlibInterface("PromiseRejectedResult")) {
    const targ = checker.getTypeArguments(widened as ts.TypeReference)[0];
    const value = targ && !(targ.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Never)) ? mapType(targ, ctx) : null;
    // Off the browser target the settled records keep the honest { status } subset.
    if (browserTarget() && value && value.kind !== "void" && !isUnitType(value)) {
      return {
        kind: "record",
        shapeId: ctx.shapes.intern(
          [{ name: "status", type: STRING }, { name: "value", type: value }], false, undefined, ["status", "value"]),
      };
    }
    return {
      kind: "record",
      shapeId: ctx.shapes.intern([{ name: "status", type: STRING }], false, undefined, ["status"]),
    };
  }
  // Function types: exactly one call signature, no generics, and every
  // parameter positional — the supported closure surface. OPTIONAL
  // parameters (`ctx?: T` — no initializer, no rest) map as their
  // checker-given `T | undefined` union: optionality lives entirely in the
  // parameter TYPE, exactly the optional-record-field rule, and a call
  // that omits the argument completes it with the undefined arm (the
  // lowerer's trailing completion). DEFAULTED parameters (`x: T = e`) map
  // the same way — the completed-signature contract: the TYPE spells
  // `T | undefined`, the default's VALUE lives in the closure body's own
  // prologue (declareParams), and the undefined arm is what triggers it.
  // Rest parameters keep one typed-array ABI slot and mark the function
  // type as typed-rest. Indirect call sites pack source arguments into that
  // slot, so the native closure ABI remains fixed-width.
  // The chalk-style FUNCTION-WITH-PROPERTIES hybrid: an intersection of
  // exactly one callable part with plain data-property parts (`F & { bold:
  // F }` — Object.assign(fn, {...})'s type) maps to a RECORD carrying the
  // callable in a reserved `%call` field ('%' cannot appear in a TS
  // property name, so no user field collides). Calls through the value
  // read the slot (lowerRecordFieldCall / the call-value path), extraction
  // into a plain F slot reads it too (coerceToExpected), and Object.assign
  // constructs the record. Intersections that don't fit fall through to
  // the plain-func mapping below (historic behavior: the properties drop
  // from the type).
  if (widened.isIntersectionType() && checker.getConstructSignatures(widened).length === 0) {
    const hybrid = mapHybridCallableIntersection(widened, ctx);
    if (hybrid) return hybrid;
    // Recursive and Symbol-keyed callable objects need their complete live
    // property table; dropping those members into a plain closure loses data.
    if (!ctx.dynamic && checker.getCallSignatures(widened).length > 0 &&
        checker.getPropertiesOfType(widened).length > 0) return DYN;
  }
  if (tsUntyped() && widened.isUnionType() && callablesDiffer(widened, ctx)) return DYN;
  const callSigs = checker.getCallSignatures(widened);
  if (tsUntyped() && callSigs.length === 0 && describesAnything(widened, ctx)) return DYN;
  if (callSigs.length > 1) {
    const merged = mergedOverloadMethod(callSigs, ctx);
    if (merged) return merged;
    // Any other overloaded function as a value is an untyped one under the untyped fallback.
    if (tsUntyped() && checker.getConstructSignatures(widened).length === 0 && checker.getPropertiesOfType(widened).length === 0) return DYN;
  }
  if (callSigs.length === 1) {
    const sig = callSigs[0]!;
    // A function value that keeps its type parameters is an untyped function under the untyped fallback.
    if (sig.getTypeParameters().length) return tsUntyped() ? DYN : null;
    // A SYNTHESIZED rest param (tsc's JS inference for a function body
    // reading `arguments` — `(...args: any[]) => any` whose args symbol
    // has no declaration): the dotDotDot check below can't see it, and a
    // fixed-arity func mapping would LIE about the value's calling
    // convention. Detected by the param-count mismatch against the
    // signature's own declaration; unmappable like spelled rest.
    {
      const sigDecl = checker.signatureDeclaration(sig);
      const declParams = sigDecl !== undefined && ts.isFunctionLike(sigDecl) ? sigDecl.parameters : undefined;
      if (declParams !== undefined && declParams.length !== sig.getParameters().length) {
        return null;
      }
      // tsgo never SYNTHESIZES that rest param into the inferred signature
      // (5.9.3 did — the count mismatch above was the whole detector
      // there), so the declaration's own body answers directly.
      if (sigDecl !== undefined && ts.isFunctionLike(sigDecl) && bodyReadsArguments(sigDecl)) {
        return null;
      }
    }
    const params: IrType[] = [];
    let typedRest = false;
    let dynRest = false;
    let islandRest = false;
    for (const p of sig.getParameters()) {
      const decl = checker.valueDeclarationOf(p);
      const rest = decl !== undefined && ts.isParameter(decl) && decl.dotDotDotToken !== undefined;
      // JavaScript rest values retain the checked-dynamic/island runtime-
      // arity ABI selected by lambdaSignature. Treating an inferred any[]
      // declaration as a typed packed-array closure would bypass its boxed
      // spread/error semantics and change coverage classification.
      if (rest && decl !== undefined && isJsSourceFile(decl.getSourceFile())) return null;
      const optional =
        decl !== undefined &&
        ts.isParameter(decl) &&
        (decl.questionToken !== undefined || decl.initializer !== undefined);
      let pt = tsUntyped() && standsForCollection(p, ctx) ? DYN : mapPiece(checker.getTypeOfSymbol(p), ctx);
      if (decl && ts.isParameter(decl) && ts.isSetAccessorDeclaration(decl.parent) && isJsSourceFile(decl.getSourceFile())) pt = DYN;
      // An inferred JavaScript binding pattern consumes an iterable; it
      // does not require the caller's array to have exactly this length.
      const executor = decl && ts.isParameter(decl) ? decl.parent : null;
      const construction = executor?.parent;
      const constructorSymbol = construction && ts.isNewExpression(construction)
        ? checker.getSymbolAtLocation(construction.expression) : undefined;
      const nativeExecutor = executor && (ts.isArrowFunction(executor) || ts.isFunctionExpression(executor)) &&
        construction && ts.isNewExpression(construction) && construction.arguments?.[0] === executor &&
        ts.isIdentifier(construction.expression) && construction.expression.text === "Promise" &&
        constructorSymbol && checker.declarationsOf(constructorSymbol).some((site) => ctx.isStdlibFile(site.getSourceFile()));
      if (!nativeExecutor && decl && ts.isParameter(decl) && !decl.dotDotDotToken && !ts.isSetAccessorDeclaration(decl.parent) &&
          isJsSourceFile(decl.getSourceFile()) && (!decl.type || jsTypeIsDescription(decl)) &&
          !jsDocTagged(/@(?:param|type)\b/, decl.getSourceFile().text.slice(decl.parent?.pos ?? decl.pos, decl.getStart()))) pt = DYN;
      // declaredParamType's rule: a JSDoc number parameter some JavaScript call passes a maybe-BigInt is dyn (js-number-taint.ts).
      if (pt && decl && ts.isParameter(decl) && !decl.dotDotDotToken && isJsSourceFile(decl.getSourceFile()) && numberTaintFor(checker).paramMaybe(decl)) pt = DYN;
      if (pt) pt = jsOpenObjectType(decl, pt, ctx.shapes, ctx.unions);
      // Belt and braces for non-strict type worlds: an optional param's
      // ABI slot is always the undefined-armed union (strictNullChecks
      // already spells it that way; arm it here if the world didn't).
      if (optional && pt && pt.kind !== "void" && pt.kind !== "jsval" && pt.kind !== "dyn") {
        const armed = withUndefinedArm(pt, ctx.unions);
        if (!armed) return null;
        pt = armed;
      }
      const positions = rest && tsUntyped() ? tuplePositions(checker.getTypeOfSymbol(p), ctx) : null;
      if (positions) { params.push(...positions); continue; }
      if (!pt) return null;
      if (rest) {
        // `...args: any` (a TypeScript rest annotated any): the legacy variadic dyn form, like an unannotated JS rest.
        if (pt.kind === "dyn" && !isJsSourceFile(decl!.getSourceFile())) { dynRest = true; continue; }
        // Browser target: a rest array whose elements absorb it into a page value (`...inputs: (string | Record<string,
        // any>)[]`) is the page's own array of the surplus arguments (the island rest ABI).
        if (pt.kind === "jsval" && browserTarget() && nativeDyn()) islandRest = true;
        else if (pt.kind !== "array") return null;
        else typedRest = true;
      }
      // `(value: void) => void` (Promise<void>'s resolve) is callable with
      // no arguments — a void param is dropped, not a mapping failure.
      // In a large program that void is often a type argument (`(old: T, value: T) => boolean` for `T = void`), and calls
      // pass it: the position stays, untyped.
      if (pt.kind === "void" && !tsUntyped()) continue;
      params.push(pt.kind === "void" ? DYN : pt);
    }
    const retT = checker.getReturnTypeOfSignature(sig);
    // `() => never` (a throw-only lambda's inferred type) is assignable to
    // `() => void` and its calls never produce a value — map the return
    // like declaredReturnType does for declarations. JS null/undefined
    // returns can read mutable fields, so callable values use the same
    // checked-native return ABI as their implementations.
    const sigDecl = checker.signatureDeclaration(sig);
    const jsUnitReturn = sigDecl !== undefined && isJsSourceFile(sigDecl.getSourceFile()) &&
      (retT.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) !== 0;
    let ret = jsUnitReturn || (!ctx.dynamic && (retT.flags & ts.TypeFlags.Any) !== 0)
      ? DYN : retT.flags & ts.TypeFlags.Never
        // A JS body returning a `never[]` element (an empty literal's) returns a real value.
        ? (sigDecl !== undefined && isJsSourceFile(sigDecl.getSourceFile()) && bodyReturnsValue(sigDecl) ? DYN : VOID) : mapPiece(retT, ctx);
    if (sigDecl && ts.isGetAccessorDeclaration(sigDecl) && isJsSourceFile(sigDecl.getSourceFile())) ret = DYN;
    // A concise JS arrow returns its body's value even where inference says void (declaredReturnType's rule).
    if (ret?.kind === "void" && sigDecl && ts.isArrowFunction(sigDecl) && isJsSourceFile(sigDecl.getSourceFile()) &&
        !ts.isBlock(sigDecl.body) && !ts.isVoidExpression(sigDecl.body)) ret = DYN;
    if (sigDecl && isJsSourceFile(sigDecl.getSourceFile()) && ret?.kind === "array") ret = DYN;
    // declaredReturnType's rule for an async JavaScript function the checker reads as promising null or undefined alone.
    if (sigDecl && isJsSourceFile(sigDecl.getSourceFile()) && ret?.kind === "promise" && isUnitOnlyIrType(ret.inner, ctx.unions)) ret = { kind: "promise", inner: DYN };
    if (sigDecl && ts.isFunctionLike(sigDecl) && isJsSourceFile(sigDecl.getSourceFile()) && !sigDecl.type &&
        !jsDocTagged(/@returns?\b/, sigDecl.getSourceFile().text.slice(sigDecl.pos, sigDecl.getStart())) && ret?.kind === "record") ret = DYN;
    if (sigDecl && ts.isFunctionLike(sigDecl) && isJsSourceFile(sigDecl.getSourceFile()) && !sigDecl.type &&
        !jsDocTagged(/@returns?\b/, sigDecl.getSourceFile().text.slice(sigDecl.pos, sigDecl.getStart())) &&
        (ret?.kind === "date" || ret?.kind === "union" && ctx.unions.get(ret.unionId)?.arms.some((arm) => arm.kind === "func"))) ret = DYN;
    if (ret?.kind === "promise" && sigDecl && isJsSourceFile(sigDecl.getSourceFile()) && asyncReturnsEmpty(sigDecl)) ret = { ...ret, inner: withUndefinedArm(ret.inner, ctx.unions) ?? DYN };
    if (ret && sigDecl && isJsSourceFile(sigDecl.getSourceFile()) && functionCanReturnUndefined(sigDecl)) ret = withUndefinedArm(ret, ctx.unions) ?? ret;
    // SCRIPTC_JS_SPECULATIVE_TYPES=1: declaredReturnType's rule, so a callable value and its body agree.
    if (ret && sigDecl && ts.isFunctionLike(sigDecl)) ret = jsSpeculativeReturn(surelyKindsFor(checker), sigDecl, ret, (id) => ctx.unions.get(id)?.arms) ?? ret;
    // declaredReturnType's rule for a return untyped arithmetic can fill (a BigInt may arrive; js-number-taint.ts).
    if (ret && sigDecl && ts.isFunctionLike(sigDecl) && isJsSourceFile(sigDecl.getSourceFile()) && hasNumberArm(ret, (id) => ctx.unions.get(id)?.arms) &&
        numberTaintFor(checker).returnsMaybe(sigDecl)) ret = DYN;
    // And for a result an untyped value was assigned to (js-untyped-results.ts).
    if (ret && sigDecl && ts.isFunctionLike(sigDecl)) ret = untypedResult(checker, sigDecl, ret, (id) => ctx.unions.get(id)?.arms);
    if (!ret) return null;
    return typedRest
      ? { kind: "func", params, ret, rest: true, restAbi: "typed" }
      : islandRest ? { kind: "func", params, ret, rest: true, restAbi: "jsval" }
      : dynRest ? { kind: "func", params, ret, rest: true } : funcOf(params, ret);
  }
  // Records: object types whose members are all data properties (shorthand
  // methods in type position count — they're func-typed fields) with
  // mappable types; no call/construct signatures, no index signatures, not
  // a tuple, and declared in USER code (lib interfaces like
  // Function/Object/Iterable stay unmapped — the standard-library types are
  // a type world, not data shapes). Optional properties (`a?: T`) need no special handling: under
  // strictNullChecks the checker types them `T | undefined`, so the field
  // maps to an undefined-armed union — optionality lives entirely in the
  // field TYPE, which is also what keeps `{a: string}` and `{a?: string}`
  // distinct interned shapes (and makes `{a?: string}` and
  // `{a: string | undefined}` deliberately the SAME shape, matching tsc's
  // mutual assignability without exactOptionalPropertyTypes). Two
  // structurally identical types intern to one shapeId.
  //
  // Mapped-type results (`Partial<Config>`, `Record<"a" | "b", number>`,
  // Pick/Omit spellings) and intersections of object types resolve through
  // the SAME path: the member walk below asks the checker for the resolved
  // property list, so a utility type interns the identical shape its
  // longhand spelling would. Intersections are a distinct TypeFlag, hence
  // the widened condition.
  // A USER-declared child-process-shaped interface (the ngrok
  // NgrokChildProcess idiom — `spawn(...) as NgrokChildProcess`, declared
  // so tests can hand in mocks): every member is named on the lowered
  // ChildProcess surface AND at least two are the handle-defining ones
  // (kill/on/stdin/stdout/stderr/unref/exitCode — a data record like
  // `{ pid: number }` never qualifies). The TYPE maps to the child
  // handle: in a compiled program the only VALUE producer is spawn
  // itself (a mock object literal in this slot fences at its
  // construction site), and every member the interface may declare is
  // exactly a lowered child member WITH the corresponding handle type, so
  // uses typecheck against the interface and lower against the handle.
  // Names alone are insufficient: a record of stdout/stderr callbacks is
  // an ordinary data shape, not a child process.
  if (
    flags & ts.TypeFlags.Object &&
    callSigs.length === 0 &&
    psym !== undefined &&
    checker.declarationsOf(psym).length > 0 &&
    checker.declarationsOf(psym).every(
      (d) => ts.isInterfaceDeclaration(d) && !ctx.isStdlibFile(d.getSourceFile()),
    )
  ) {
    const CHILD_SURFACE = new Set([
      "pid", "exitCode", "killed", "kill", "on", "once", "off",
      "removeListener", "unref", "ref", "stdin", "stdout", "stderr",
      "send", "connected", "disconnect",
    ]);
    const CHILD_CORE = new Set(["kill", "on", "stdin", "stdout", "stderr", "unref", "exitCode", "send", "connected"]);
    const props = checker.getPropertiesOfType(widened);
    let core = 0;
    const childMemberType = (p: ts.Symbol): boolean => {
      if (["kill", "on", "once", "off", "removeListener", "unref", "ref"].includes(p.name)) {
        return checker.getCallSignatures(checker.getTypeOfSymbol(p)).length > 0;
      }
      const expected = p.name === "stdout" || p.name === "stderr" ? "childStream"
        : p.name === "stdin" ? "childWriter"
        : p.name === "killed" ? "bool" : "f64";
      const unit = p.name === "pid" ? "undefinedT" : p.name === "exitCode" || p.name === "stdin" || p.name === "stdout" || p.name === "stderr" ? "nullT" : null;
      const mapped = mapType(checker.getTypeOfSymbol(p), ctx);
      if (!mapped) return false;
      const arms = mapped.kind === "union" ? ctx.unions.get(mapped.unionId)?.arms : [mapped];
      return arms !== undefined && arms.some((arm) => arm.kind === expected) &&
        arms.every((arm) => arm.kind === expected || arm.kind === unit);
    };
    const childShaped =
      props.length > 0 &&
      props.every((p) => {
        if (!CHILD_SURFACE.has(p.name) || !childMemberType(p)) return false;
        if (CHILD_CORE.has(p.name)) core++;
        return true;
      });
    if (childShaped && core >= 2) return CHILD_T;
  }
  if (flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection) && callSigs.length === 0) {
    const viaAlias = mapGenericUtilityAlias(widened, ctx) ?? mapGenericRecordAlias(widened, ctx);
    if (viaAlias) return viaAlias;
    const record = mapRecordType(widened, ctx);
    if (record) return record;
  }
  // Unions. `boolean` is internally `true | false`, and narrowing produces
  // literal unions like `"a" | "b"` — parts that map to the SAME IR type
  // collapse (deduplicated by typeKey), so a single surviving arm is just
  // that type. Two or more distinct arms become a TAGGED union: the
  // typeKey-sorted arm list and discriminator are interned, and an arm's index
  // in that list is its runtime tag. `undefined` and `null` PARTS become
  // the unit arms undefinedT/nullT — strictNullChecks spells optionality
  // as exactly these unions (`string | undefined`, `number | null`), and
  // union membership is the only position where the units are
  // representable. Deliberately unmapped: any other unmappable part
  // (poisons the union), void parts, func arms (closure identity vs tag
  // interplay, later). RECURSIVE unions (`type Tree = Leaf | { children:
  // Tree[] }`, the optional-field spelling `a?: A` of a mutually recursive
  // pair) map as NAMED RECURSIVE UNIONS: a back-reference to an in-progress
  // union answers a placeholder id whose arms fill in when this frame
  // completes — the ShapeRegistry knot, mirrored (identity per checker
  // type; context-sensitive frames stay fenced).
  if (widened.isUnionType()) {
    if (unions.untypedKnots.has(widened)) return DYN;
    const knownRecursive = unions.recursiveUnionFor(widened);
    if (knownRecursive !== undefined) return { kind: "union", unionId: knownRecursive };
    if (unions.inProgress.has(widened)) {
      return { kind: "union", unionId: unions.recursiveRef(widened) };
    }
    unions.inProgress.add(widened);
    const frame = openFrame();
    const deferredParts: string[] = [];
    const sensitivityAtEntry = contextResolutions;
    try {
      const byKey = new Map<string, IrType>();
      const recordParts: { source: ts.Type; mapped: IrType & { kind: "record" } }[] = [];
      // Each member with the type it maps to: a union of layouts too (sharedUnionTags).
      const layoutParts: { source: ts.Type; mapped: IrType }[] = [];
      // `T | undefined` / `T | null` over an interface that has arms: the
      // flattened union keeps T's own record arm too (an object literal of T
      // builds it), exactly like T's arms union.
      const flattenedBases = new Set<string>();
      let flattenedUnions = 0;
      let unionIdOfFlattened = "";
      for (const part of ts.constituentTypes(widened)) {
        // TypeScript's client can retain impossible intersections in a
        // distributed union. They have no inhabitants and no runtime tag.
        if (checker.isNeverType(part)) continue;
        // `(string | Title) & Title` is `(string & Title) | Title` to the checker, where Title alone says as much.
        if (tsUntyped() && part.isIntersectionType() && ts.constituentTypes(part).some((own) => ts.constituentTypes(widened).includes(own)) &&
            ts.constituentTypes(part).some((own) => (own.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike)) !== 0)) continue;
        // A `void` PART is inhabited only by undefined (`Promise<void> |
        // void` return types, `string | void`): it becomes the undefinedT
        // unit arm, exactly like an undefined part — the value either
        // exists or is undefined, and the union tag is the test. Standalone
        // void stays VOID (the return-position mapping above).
        if (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) {
          byKey.set(typeKey(UNDEFINED_T), UNDEFINED_T);
          continue;
        }
        if (part.flags & ts.TypeFlags.Null) {
          byKey.set(typeKey(NULL_T), NULL_T);
          continue;
        }
        const mapped = mapType(part, ctx);
        // A jsval PART absorbs the union: `GeneratedFile | undefined` (a
        // package-declared arm) is one island handle — the engine's
        // undefined/null ARE handle values, and any data sibling is
        // representable in the engine too, so the handle is the one
        // runtime representation. Exactly tsc's own collapse for `any | T`
        // (which never even reaches here as a union). Sibling arms that
        // already mapped don't matter — and ones that would NOT map on
        // their own don't block the absorb either: a STATIC value of such
        // an arm flowing in still fences per-site at the marshal
        // (jsvalIn's boundary message).
        if (mapped?.kind === "jsval") return unionWithPage(widened, ctx);
        if (!mapped && process.env.SCRIPTC_DEBUG_MAPNULL && checker.typeToString(widened).startsWith(process.env.SCRIPTC_DEBUG_MAPNULL)) {
          console.error(`MAPNULL-UNION ${checker.typeToString(widened)} part ${checker.typeToString(part)} building=${String(ctx.armsBuildingHas?.(part))}`);
        }
        if (!mapped) {
          // Before failing the whole union, let a LATER jsval part absorb.
          for (const rest of ts.constituentTypes(widened)) {
            if (mapType(rest, ctx)?.kind === "jsval") return unionWithPage(widened, ctx);
          }
          return null;
        }
        if (mapped.kind === "void") {
          byKey.set(typeKey(UNDEFINED_T), UNDEFINED_T);
          continue;
        }
        // A part that maps to a union of its own (`ArrayLike<number>`):
        // its arms join this union (TypeScript's unions are flat; only a
        // mapped part can nest). A part whose union is still a placeholder
        // (a structural type whose arms are resolving, reached back through
        // `T | undefined`) joins once it has its arms.
        if (mapped.kind === "union" || mapped.kind === "record") layoutParts.push({ source: part, mapped });
        if (mapped.kind === "union") {
          if (unions.isPending(mapped.unionId)) {
            deferredParts.push(mapped.unionId);
            continue;
          }
          for (const arm of unions.get(mapped.unionId)?.arms ?? []) byKey.set(typeKey(arm), arm);
          flattenedUnions++;
          unionIdOfFlattened = mapped.unionId;
          const base = ctx.armsBaseOf?.(mapped.unionId);
          if (base !== undefined) flattenedBases.add(base);
          continue;
        }
        byKey.set(typeKey(mapped), mapped);
        if (mapped.kind === "record") recordParts.push({ source: part, mapped });
      }
      if (deferredParts.length > 0) {
        // This union's arms are its own parts' and those of the placeholder
        // parts once they have them: a placeholder of its own, finalized then.
        const own = [...byKey.values()];
        if (contextResolutions !== sensitivityAtEntry && unions.canonKey(widened) === undefined) return unions.waitingUnion(widened, own, deferredParts);
        const unionId = unions.recursiveRef(widened);
        const finish = (): void => {
          if (!unions.recursivePending(widened) || deferredParts.some((id) => unions.isPending(id))) return;
          const all = new Map<string, IrType>(own.map((arm) => [typeKey(arm), arm]));
          for (const id of deferredParts) for (const arm of unions.get(id)?.arms ?? []) all.set(typeKey(arm), arm);
          unions.noteSharedTags(unions.finalizeRecursive(widened, sortArms([...all.values()])), sharedUnionTags(layoutParts, ctx));
        };
        for (const id of deferredParts) unions.whenFinalized(id, finish);
        return { kind: "union", unionId };
      }
      const arms = [...byKey.values()];
      if (arms.length === 0) return F64; // same unreachable placeholder as standalone never
      // A single surviving UNIT arm cannot stand alone (degenerate — the
      // checker collapsed everything else away); anything else single is
      // just that type. A single arm UNDER A MINTED PLACEHOLDER cannot
      // stand either: back-references already handed out the union id, and
      // a one-armed union has no representation — fence the degenerate
      // recursive spelling honestly.
      if (arms.length === 1 && isUnitType(arms[0]!)) return null;
      if (arms.length === 1) {
        if (unions.recursivePending(widened)) return null;
        return arms[0]!;
      }
      // The `string | object`-family COLLAPSE (world unification lane 3):
      // a union with an 'object'/'unknown'/`{}`-flavored arm (dyn) beside
      // arms the checked-dynamic representation FAITHFULLY holds maps to
      // DYN WHOLESALE — the checked-dynamic tree's scalar kinds ARE the scalar arms (===,
      // typeof, switch dispatch all exact), typeof/Array.isArray/unit
      // narrowing on dyn already dispatches natively (dynTest +
      // maybeNarrow's validated scalar extraction), and engine-valued
      // arms ride the island kind (SCR_DYN_JSVAL), so no per-arm runtime
      // tag is ever needed and the component fence retires at these
      // sites. The domain is dynSubsumableUnionArm's: scalars, units, dyn
      // itself, and records/arrays inside the dynFrom conversion domain
      // (those enter as dyn data — the deep-copy stance, so identity and
      // mutation coupling with the source value end at the slot;
      // SEMANTICS.md). Arms with real typed representations whose
      // semantics would DEGRADE under the collapse — class instances,
      // Maps/Sets, functions (closure identity, `x === String`
      // narrowing), promises, regexes, generators, handles — keep their
      // existing union homes and fences below. In a recursive union (a
      // class-name helper's `type Part = Part[] | Record<string, any> |
      // string`) only this frame's own arms hold the placeholder, and it
      // closes with them: from here on the union is dyn wherever it is met.
      // (Arms that depend on a type parameter's binding say nothing about
      // the next one: such a recursive union keeps its fence.)
      if (
        arms.some((a) => a.kind === "dyn") &&
        arms.every((a) => dynSubsumableUnionArm(a, ctx)) &&
        (!unions.recursivePending(widened) || contextResolutions === sensitivityAtEntry)
      ) {
        if (unions.recursivePending(widened)) unions.untypedKnots.add(widened);
        return DYN;
      }
      // Promises alone (`Promise<void> | Promise<Status>`: a callback answering either of two async calls, a UI renderer's
      // runtime): one promise of their values' union, as JavaScript sees one thenable either way. A void value is the
      // undefined it settles with.
      if (!unions.recursivePending(widened) && arms.length >= 2 && arms.every((a) => a.kind === "promise")) {
        const inners: IrType[] = [];
        for (const arm of arms as (IrType & { kind: "promise" })[]) {
          const inner = arm.inner.kind === "void" ? UNDEFINED_T : arm.inner;
          if (!inners.some((x) => typeEquals(x, inner))) inners.push(inner);
        }
        if (inners.some((x) => x.kind === "dyn")) return { kind: "promise", inner: DYN };
        if (inners.length === 1) return { kind: "promise", inner: inners[0]! };
        if (!inners.some((x) => x.kind === "union" || x.kind === "void" || x.kind === "generator" || x.kind === "promise") && unionContainerArmsOk(inners)) {
          return { kind: "promise", inner: { kind: "union", unionId: unions.intern(sortArms([...inners])) } };
        }
      }
      // Arrays and fixed-length tuples of ONE element type (a UI renderer's `Affine | Projective`: a 6-tuple beside a
      // number[]) are that array: `.length`, indexing, `join` and `Array.from` read it as the array it is in
      // JavaScript. A tuple flowing in rebuilds as the array (widthCoerce's tuple-to-array copy), and a narrowing back
      // (`matrix as Affine`) rebuilds the tuple from it. Unit arms stay beside it.
      if (!unions.recursivePending(widened)) {
        const valued = arms.filter((a) => !isUnitType(a));
        const array = valued.find((a): a is IrType & { kind: "array" } => a.kind === "array");
        const tupleOf = (a: IrType): boolean => {
          if (a.kind !== "record" || array === undefined) return false;
          const shape = ctx.shapes.get(a.shapeId);
          return shape?.tuple === true && shape.fields.every((f) => typeEquals(f.type, array.elem));
        };
        // Tuples alone of one element type (`readonly ["transform", "opacity"] | readonly ["transform", "opacity",
        // "transform-origin"]` in a UI renderer's animation) are the array of that element type too.
        const tupleElement = (a: IrType): IrType | null => {
          if (a.kind !== "record") return null;
          const shape = ctx.shapes.get(a.shapeId);
          if (shape?.tuple !== true || shape.fields.length === 0) return null;
          return shape.fields.every((f) => typeEquals(f.type, shape.fields[0]!.type)) ? shape.fields[0]!.type : null;
        };
        const firstElement = array === undefined && valued.length >= 2 ? tupleElement(valued[0]!) : null;
        const elementArray: (IrType & { kind: "array" }) | undefined = array ??
          (firstElement !== null && valued.every((a) => { const e = tupleElement(a); return e !== null && typeEquals(e, firstElement); })
            ? { kind: "array", elem: firstElement } : undefined);
        const tupleOfElement = (a: IrType): boolean => elementArray !== undefined && a.kind === "record" &&
          ctx.shapes.get(a.shapeId)?.tuple === true && ctx.shapes.get(a.shapeId)!.fields.every((f) => typeEquals(f.type, elementArray.elem));
        if (elementArray !== undefined && valued.some(tupleOfElement) &&
            valued.every((a) => (a.kind === "array" && typeEquals(a, elementArray)) || tupleOfElement(a))) {
          const units = arms.filter((a) => isUnitType(a));
          if (units.length === 0) return elementArray;
          arms.splice(0, arms.length, elementArray, ...units);
        }
      }
      // An index record of V beside closed records whose fields are all V (a UI renderer's effect parameters:
      // `Record<string, number> | { amplitude: number } | { amount: number; speed: number }`, read across a
      // discriminated union's arms) is that index record: reads, keys and spreads see the dictionary it is in
      // JavaScript. A closed record flowing in is copied into it, the copy stance of the dyn collapse above.
      if (!unions.recursivePending(widened)) {
        const valued = arms.filter((a) => !isUnitType(a));
        const indexShapeOf = (a: IrType) => a.kind === "record" ? ctx.shapes.get(a.shapeId) : undefined;
        const indexArm = valued.find((a) => { const sh = indexShapeOf(a); return sh !== undefined && !sh.tuple && sh.indexValue !== undefined; });
        const iv = indexArm ? indexShapeOf(indexArm)!.indexValue! : undefined;
        if (iv !== undefined && valued.length >= 2 && valued.every((a) => {
          const sh = indexShapeOf(a);
          return sh !== undefined && !sh.tuple && (sh.indexValue === undefined || typeEquals(sh.indexValue, iv)) &&
            sh.fields.every((f) => typeEquals(f.type, iv));
        })) {
          const dictionary: IrType = { kind: "record", shapeId: ctx.shapes.intern([], false, iv) };
          const units = arms.filter((a) => isUnitType(a));
          if (units.length === 0) return dictionary;
          arms.splice(0, arms.length, dictionary, ...units);
        }
      }
      if (
        arms.some(
          (a) =>
            a.kind === "void" || a.kind === "union" ||
            // Browser target: a Date is an externref arm beside unit siblings only (`Date | undefined`).
            (a.kind === "date" && !(browserTarget() && arms.every((x) => x.kind === "date" || isUnitType(x)))) || a.kind === "dyn" ||
            a.kind === "generator",
        ) || !unionContainerArmsOk(arms)
      ) {
        return null;
      }
      sortArms(arms);
      const discriminant = unionDiscriminant(recordParts, arms, ctx);
      if (unions.recursivePending(widened)) {
        // The knot closed through this union. A frame that resolved
        // through context-sensitive hooks (generic type parameters, mixin
        // instantiations) cannot intern by checker-type identity — the
        // same ts.Type answers differently per instantiation — so
        // recursive generic-open unions stay fenced.
        if (contextResolutions !== sensitivityAtEntry && unions.canonKey(widened) === undefined) return null;
        const closed = unions.finalizeRecursive(widened, arms, discriminant);
        if (!discriminant) unions.noteSharedTags(closed, sharedUnionTags(layoutParts, ctx));
        return { kind: "union", unionId: closed };
      }
      const interned = unions.intern(arms, discriminant);
      if (!discriminant) unions.noteSharedTags(interned, sharedUnionTags(layoutParts, ctx));
      if (flattenedUnions === 1 && flattenedBases.size === 1 && recordParts.length === 0 && arms.every((a) => a.kind === "undefinedT" || a.kind === "nullT" || unions.get(unionIdOfFlattened)?.arms.some((f) => typeEquals(f, a)))) ctx.noteArmsUnion?.(interned, [...flattenedBases][0]!);
      return { kind: "union", unionId: interned };
    } finally {
      unions.inProgress.delete(widened);
      if (deferredParts.length === 0) closeFrame(frame, unions, widened);
    }
  }
  return null;
}

/** Retain a literal discriminator before widening erases its values. A
 * structural match alone is insufficient: `{ kind: "loop", body: ... }`
 * also fits a smaller `{ kind: "empty" }` record. Choosing that layout
 * makes a later switch on kind read fields outside the allocated object.
 *
 * Require one common, required data property with finite literal values.
 * Values may repeat within a single storage arm (several variants share a
 * shape), but never select different arms. Non-record arms keep their
 * ordinary kind checks. Types without an unambiguous discriminator retain
 * their structural boundary behavior. */
function unionDiscriminant(
  parts: { source: ts.Type; mapped: IrType & { kind: "record" } }[],
  arms: IrType[],
  ctx: TypeMapperCtx,
): IrUnionDiscriminant | undefined {
  if (arms.filter((arm) => arm.kind === "record").length < 2 || parts.length < 2) return undefined;
  const { checker } = ctx;
  // A tuple's layout holds its elements alone: its literal `length` (`[number, number] | [number, number, number]`)
  // is no slot to compare, and its index slots are no discriminant field (union-discriminants.ts discriminantField).
  if (parts.some((part) => checker.isTupleType(part.source))) return undefined;
  for (const candidate of checker.getPropertiesOfType(parts[0]!.source)) {
    if (candidate.name.startsWith("__@")) continue;
    const byTag = new Map<number, (string | number | boolean)[]>();
    const owner = new Map<string, number>();
    let complete = true;
    for (const part of parts) {
      const prop = checker.getPropertyOfType(part.source, candidate.name);
      if (!prop || prop.flags & (ts.SymbolFlags.Optional | ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) {
        complete = false;
        break;
      }
      const values = literalValues(checker.getTypeOfSymbol(prop));
      if (!values) { complete = false; break; }
      const tag = arms.findIndex((arm) => typeEquals(arm, part.mapped));
      const grouped = byTag.get(tag) ?? [];
      for (const value of values) {
        const key = JSON.stringify(value);
        const previous = owner.get(key);
        if (previous !== undefined && previous !== tag) { complete = false; break; }
        owner.set(key, tag);
        if (!grouped.includes(value)) grouped.push(value);
      }
      if (!complete) break;
      byTag.set(tag, grouped);
    }
    // Every record arm needs its case: an arm no constituent maps to (an
    // interface's own literal arm under interfaceClassArms, sharing a
    // member's discriminant value) leaves the field unable to select it,
    // so the union stays tag-only rather than carrying a partial table.
    if (complete && arms.some((arm, tag) => arm.kind === "record" && !byTag.has(tag))) complete = false;
    if (complete) {
      return {
        field: candidate.name,
        cases: [...byTag].sort(([a], [b]) => a - b).map(([tag, values]) => ({
          tag, values: values.sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0),
        })),
      };
    }
  }
  return undefined;
}

/** SharedUnionTags of a union's members; undefined when every member has one layout, or no required field tells the
 * members apart by literal values. */
function sharedUnionTags(parts: readonly { source: ts.Type; mapped: IrType }[], ctx: TypeMapperCtx): SharedUnionTags | undefined {
  if (parts.length < 2) return undefined;
  const { checker, unions } = ctx;
  const members = parts.map(({ source, mapped }) => {
    if (mapped.kind !== "union") return { source, arms: [mapped] };
    const base = ctx.armsBaseOf?.(mapped.unionId);
    const records = (unions.get(mapped.unionId)?.arms ?? []).filter((arm): arm is IrType & { kind: "record" } => arm.kind === "record");
    return { source, arms: records.sort((a, b) => Number(b.shapeId === base) - Number(a.shapeId === base)) };
  });
  if (!members.some((member) => member.arms.length > 1) || members.some((member) => checker.isTupleType(member.source))) return undefined;
  for (const candidate of checker.getPropertiesOfType(members[0]!.source)) {
    if (candidate.name.startsWith("__@")) continue;
    const arms = new Map<string, IrType[]>();
    const complete = members.every((member) => {
      const prop = checker.getPropertyOfType(member.source, candidate.name);
      if (!prop || prop.flags & (ts.SymbolFlags.Optional | ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) return false;
      return literalValues(checker.getTypeOfSymbol(prop))?.every((value) => {
        const key = JSON.stringify(value);
        if (arms.has(key)) return false;
        arms.set(key, member.arms);
        return true;
      }) ?? false;
    });
    if (complete) return { field: candidate.name, arms };
  }
  return undefined;
}

/** A class-derived interface or intersection can refine existing members
 * without changing the object's layout. Keep the unique program class as
 * its representation; structural lookalikes without a class base do not
 * qualify. Construction and coercion must still supply that actual class.
 * Undefined means no class view, while null is a recognized but unsupported
 * view: do not fall through and copy an identity-bearing object to a record. */
function mapClassView(type: ts.Type, ctx: TypeMapperCtx, seen = new Set<ts.Type>()): IrType | null | undefined {
  const { checker } = ctx;
  if (seen.has(type) || seen.size >= MAP_TYPE_MAX_DEPTH) return null;
  let bases: readonly ts.Type[];
  let viewCtx = ctx;
  if (type.isIntersectionType()) {
    bases = ts.constituentTypes(type);
  } else {
    const symbol = type.getSymbol();
    const declarations = symbol ? checker.declarationsOf(symbol) : [];
    if (declarations.length === 0 || !declarations.every(
      (decl) => ts.isInterfaceDeclaration(decl) && !ctx.isStdlibFile(decl.getSourceFile()),
    )) return undefined;
    const target = type.isTypeReference() ? type.getTarget() : type;
    if (target === undefined || !target.isClassOrInterface()) return undefined;
    bases = checker.getBaseTypes(target);
    if (type.isTypeReference() && target.isTypeReference()) {
      const params = checker.getTypeArguments(target);
      const args = checker.getTypeArguments(type);
      viewCtx = {
        ...ctx,
        canMemoizeType: () => false,
        resolveTypeParam: (param) => {
          contextResolutions++;
          const index = params.indexOf(param);
          const arg = index >= 0 ? args[index] : undefined;
          return arg && arg !== param ? mapType(arg, ctx) : ctx.resolveTypeParam?.(param) ?? null;
        },
        resolveTypeParamTs: (param) => {
          contextResolutions++;
          const index = params.indexOf(param);
          const arg = index >= 0 ? args[index] : undefined;
          return arg && arg !== param ? ctx.resolveTypeParamTs?.(arg) ?? arg : ctx.resolveTypeParamTs?.(param) ?? null;
        },
      };
    }
  }
  seen.add(type);
  try {
    let baseType: ts.Type | undefined;
    let representation: IrType | undefined;
    for (const base of bases) {
      const symbol = base.getSymbol();
      const declaration = symbol ? checker.valueDeclarationOf(symbol) : undefined;
      const classBase = declaration && (ts.isClassDeclaration(declaration) || ts.isClassExpression(declaration)) &&
        !declaration.getSourceFile().isDeclarationFile;
      const mapped = classBase ? mapType(base, viewCtx) : mapClassView(base, viewCtx, seen);
      if (mapped === null) return null;
      if (mapped === undefined) continue;
      if (mapped.kind !== "object" || (representation && !typeEquals(representation, mapped))) return null;
      baseType = base;
      representation = mapped;
    }
    if (!representation || !baseType) return undefined;
    if (checker.getCallSignatures(type).length || checker.getConstructSignatures(type).length ||
        checker.getIndexInfosOfType(type).length) return null;
    for (const property of checker.getPropertiesOfType(type)) {
      const original = checker.getPropertyOfType(baseType, property.name);
      if (!original) return null;
      if (original === property) continue;
      const originalDeclarations = checker.declarationsOf(original);
      const declarations = checker.declarationsOf(property);
      // Instantiating an inherited member can create a new symbol without
      // changing its declaration or ABI. Only refinements need validation.
      if (declarations.length > 0 && declarations.length === originalDeclarations.length &&
          declarations.every((declaration, index) => declaration === originalDeclarations[index])) continue;
      const before = checker.getTypeOfSymbol(original);
      const after = checker.getTypeOfSymbol(property);
      if (checker.getCallSignatures(before).length || checker.getCallSignatures(after).length) {
        const from = mapType(before, viewCtx);
        const to = mapType(after, viewCtx);
        if (!from || !to || !typeEquals(from, to)) return null;
      } else if (!checker.isTypeAssignableTo(after, before)) {
        return null;
      }
    }
    return representation;
  } finally {
    seen.delete(type);
  }
}

/** Interface views of native collections may inherit their runtime surface
 * and refine `has` into a type predicate. Keep declaration provenance and
 * require the same call ABI; extra fields or replacement methods need a
 * different representation. Value construction/coercion still has to prove
 * a native Map/Set, so structural mocks cannot acquire a native handle. */
function mapCollectionView(type: ts.Type, ctx: TypeMapperCtx, seen = new Set<ts.Type>()): IrType | null {
  if (!type.isTypeReference()) return null;
  const { checker } = ctx;
  const symbol = type.getSymbol();
  const declarations = symbol ? checker.declarationsOf(symbol) : [];
  if (declarations.length === 0 || !declarations.every(
    (decl) => ts.isInterfaceDeclaration(decl) && !ctx.isStdlibFile(decl.getSourceFile()),
  )) return null;
  const target = type.getTarget();
  if (target === undefined || !target.isClassOrInterface() || seen.has(target) || seen.size >= MAP_TYPE_MAX_DEPTH) return null;
  const bases = checker.getBaseTypes(target);
  if (bases.length !== 1) return null;
  if (checker.getCallSignatures(type).length || checker.getConstructSignatures(type).length ||
      checker.getIndexInfosOfType(type).length) return null;

  // Base declarations contain the interface's parameters, even when this
  // reference is instantiated. Resolve those through this reference before
  // mapping the base; never cache a template under one instantiation's ABI.
  const params = checker.getTypeArguments(target);
  const args = checker.getTypeArguments(type);
  const baseCtx: TypeMapperCtx = {
    ...ctx,
    canMemoizeType: () => false,
    resolveTypeParam: (param) => {
      contextResolutions++;
      const index = params.indexOf(param);
      const arg = index >= 0 ? args[index] : undefined;
      return arg && arg !== param ? mapType(arg, ctx) : ctx.resolveTypeParam?.(param) ?? null;
    },
    resolveTypeParamTs: (param) => {
      contextResolutions++;
      const index = params.indexOf(param);
      const arg = index >= 0 ? args[index] : undefined;
      return arg && arg !== param ? ctx.resolveTypeParamTs?.(arg) ?? arg : ctx.resolveTypeParamTs?.(param) ?? null;
    },
  };
  seen.add(target);
  try {
    const base = bases[0]!;
    const baseSymbol = base.getSymbol();
    const native = baseSymbol && ["Map", "ReadonlyMap", "Set", "ReadonlySet"].includes(baseSymbol.name) &&
      checker.declarationsOf(baseSymbol).some(
        (decl) => ts.isInterfaceDeclaration(decl) && ctx.isStdlibFile(decl.getSourceFile()),
      );
    const mapped = native ? mapType(base, baseCtx) : mapCollectionView(base, baseCtx, seen);
    if (mapped?.kind !== "map" && mapped?.kind !== "set") return null;
    const hasType = funcOf([mapped.kind === "map" ? mapped.key : mapped.elem], BOOL);
    for (const property of checker.getPropertiesOfType(type)) {
      const own = checker.declarationsOf(property).filter((decl) => !ctx.isStdlibFile(decl.getSourceFile()));
      if (own.length === 0) continue;
      if (property.name !== "has" || (property.flags & ts.SymbolFlags.Optional) ||
          !own.every((decl) => decl.kind === ts.SyntaxKind.MethodSignature)) return null;
      const method = mapType(checker.getTypeOfSymbol(property), ctx);
      if (!method || !typeEquals(method, hasType)) return null;
    }
    return mapped;
  } finally {
    seen.delete(target);
  }
}

/** The narrowed-type-parameter recognizer behind mapType's early return:
 * a union/intersection over exactly ONE type parameter whose companions
 * are all `{}`-empty shapes or the null/undefined units. Returns the
 * bound type filtered to the arms the companions allow, null when the
 * pattern matches but cannot map (unbound parameter, nothing left), and
 * undefined when the type is not this pattern at all (the caller falls
 * through to the ordinary mapping). */
function mapNarrowedTypeParam(type: ts.Type, ctx: TypeMapperCtx): IrType | null | undefined {
  const { checker, unions, resolveTypeParam } = ctx;
  if (!resolveTypeParam) return undefined;
  const isEmptyShape = (t: ts.Type): boolean =>
    (t.flags & ts.TypeFlags.Object) !== 0 &&
    checker.getPropertiesOfType(t).length === 0 &&
    checker.getCallSignatures(t).length === 0 &&
    checker.getConstructSignatures(t).length === 0 &&
    checker.getIndexInfosOfType(t).length === 0;
  let tp: ts.Type | null = null;
  let allowNonUnit = false;
  let allowUndefined = false;
  let allowNull = false;
  const visitCompanion = (c: ts.Type): boolean => {
    if (isEmptyShape(c)) return (allowNonUnit = true);
    if (c.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) return (allowUndefined = true);
    if (c.flags & ts.TypeFlags.Null) return (allowNull = true);
    // A companion UNION (`T & ({} | null)`): each part is an allowance.
    if (c.isUnionType()) return ts.constituentTypes(c).every(visitCompanion);
    return false;
  };
  const visitPart = (part: ts.Type): boolean => {
    if (!part.isIntersectionType()) return false;
    for (const p of ts.constituentTypes(part)) {
      if (p.flags & ts.TypeFlags.TypeParameter) {
        if (tp && tp !== p) return false; // two different parameters: not this pattern
        tp = p;
        continue;
      }
      if (!visitCompanion(p)) return false;
    }
    return true;
  };
  const parts: readonly ts.Type[] = type.isUnionType() ? ts.constituentTypes(type) : [type];
  if (!parts.every(visitPart) || !tp) return undefined;
  const bound = resolveTypeParam(tp);
  if (!bound) return null;
  if (bound.kind !== "union") return allowNonUnit ? bound : null;
  const def = unions.get(bound.unionId);
  if (!def) return null;
  const arms = def.arms.filter((a) =>
    a.kind === "undefinedT" ? allowUndefined : a.kind === "nullT" ? allowNull : allowNonUnit,
  );
  if (arms.length === 0) return null;
  if (arms.length === 1) return isUnitType(arms[0]!) ? null : arms[0]!;
  // Filtering preserves the canonical (typeKey-sorted) arm order.
  return { kind: "union", unionId: unions.intern(arms) };
}

/** `T[K]` inside a generic body, resolved through the instantiation's BOUND
 * checker types (the checker keeps indexed accesses over type parameters
 * symbolic). Object and index sides each resolve through resolveTypeParamTs
 * when they are type parameters; when the index lands on ONE literal key
 * (`K extends keyof T` bound to `"a"` — inference preserves the literal
 * there), the named property's type maps like a concrete member read. A
 * non-literal index (K bound to `string` or a key union) answers null: the
 * access has no one property type, and the per-site keyed-read machinery
 * (or its fences) owns the story. */
function mapBoundIndexedAccess(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { checker, resolveTypeParamTs } = ctx;
  if (!resolveTypeParamTs || !type.isIndexedAccessType()) return null;
  const resolveSide = (t: ts.Type | undefined): ts.Type | null =>
    t === undefined ? null : t.flags & ts.TypeFlags.TypeParameter ? resolveTypeParamTs(t) : t;
  const objT = resolveSide(type.getObjectType());
  const idxT = resolveSide(type.getIndexType());
  if (!objT || !idxT) return null;
  const key = idxT.isStringLiteralType()
    ? idxT.value
    : idxT.isNumberLiteralType()
      ? String(idxT.value)
      : null;
  if (key === null) return null;
  const prop = checker.getPropertyOfType(objT, key);
  if (!prop) return null;
  return mapType(checker.getTypeOfSymbol(prop), ctx);
}

const memberTypes = new WeakMap<ts.Type, IrType>();
/** `M[K]` in a generic class whose K is known only as text (the class has one instance for every key), under
 * experimentalTsUntyped: the type all members of M share, or an untyped value. */
function mapMemberByText(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  if (!tsUntyped() || !type.isIndexedAccessType()) return null;
  const bound = (t: ts.Type | undefined): boolean => t !== undefined && ((t.flags & ts.TypeFlags.Instantiable) === 0 ||
    ((t.flags & ts.TypeFlags.TypeParameter) !== 0 ? ctx.resolveTypeParam?.(t) != null : t.isIndexType() && bound(t.getTarget())));
  const obj = type.getObjectType();
  if (obj === undefined || !bound(obj) || !bound(type.getIndexType())) return null;
  if ((obj.flags & ts.TypeFlags.Instantiable) !== 0) return DYN;
  const known = memberTypes.get(obj);
  if (known) return known;
  const before = contextResolutions, references = backReferences;
  let shared: IrType | null = null;
  for (const member of ctx.checker.getPropertiesOfType(obj)) {
    const mapped = mapType(ctx.checker.getTypeOfSymbol(member), ctx);
    if (!mapped || (shared && !typeEquals(shared, mapped))) { shared = DYN; break; }
    shared = mapped;
  }
  const answer = shared ?? DYN;
  if (contextResolutions === before && backReferences === references) memberTypes.set(obj, answer);
  return answer;
}

/** `(...args: [a: A, b?: B]) => R` takes its arguments as `(a: A, b?: B) => R` does. Null when a position has no type here. */
function tuplePositions(type: ts.Type, ctx: TypeMapperCtx): IrType[] | null {
  if (!ctx.checker.isTupleType(type)) return null;
  const ref = type as ts.TupleTypeReference, args = ctx.checker.getTypeArguments(ref);
  const flags = (ref.elementFlags as ts.ElementFlags[] | undefined) ?? (ref.getTarget() as ts.TupleType | undefined)?.elementFlags as ts.ElementFlags[] | undefined;
  if (args.length === 0) return [];
  if (!flags || flags.some((f) => (f & (ts.ElementFlags.Required | ts.ElementFlags.Optional)) === 0)) return null;
  const types = args.map((arg, i) => {
    const mapped = mapPiece(arg, ctx);
    return mapped?.kind === "void" ? DYN : mapped && (flags[i]! & ts.ElementFlags.Optional) !== 0 && mapped.kind !== "dyn" && mapped.kind !== "jsval" ? withUndefinedArm(mapped, ctx.unions) : mapped;
  });
  return types.every((t): t is IrType => t !== null) ? types : null;
}

/** Whether a type still depends on a type parameter, and if that has a binding here: `T["requests"]`, `keyof T`. */
function openIn(type: ts.Type | undefined, ctx: TypeMapperCtx, depth = 0): "bound" | "unbound" | null {
  if (!type || depth > 5) return null;
  if (type.isTypeParameter()) return ctx.resolveTypeParam?.(type) ? "bound" : "unbound";
  if (type.isIndexType()) return openIn(type.getTarget(), ctx, depth + 1);
  if (type.isIndexedAccessType()) return openIn(type.getObjectType(), ctx, depth + 1) ?? openIn(type.getIndexType(), ctx, depth + 1);
  if (type.isConditionalType()) return openIn(type.getCheckType(), ctx, depth + 1);
  const parts = type.isUnionType() || type.isIntersectionType() ? ts.constituentTypes(type)
    : type.getAliasSymbol() ? type.getAliasTypeArguments() : type.isTypeReference() ? ctx.checker.getTypeArguments(type as ts.TypeReference) : [];
  const open = parts.map((part) => openIn(part, ctx, depth + 1));
  return open.find((part) => part === "unbound") ?? open.find((part) => part !== null) ?? null;
}

/** A mapped type of the program's own (experimentalTsUntyped) that a generic body leaves open (`{ [K in keyof T]: ReturnType<T[K]> }`),
 * or that describes a class by its members (`Proxied<Worker>`: the instance itself or a Proxy stands for it): an untyped value.
 * Undefined for any other. */
function untypedMappedType(type: ts.Type, ctx: TypeMapperCtx): IrType | null | undefined {
  const { checker } = ctx, alias = type.getAliasSymbol(), symbol = type.getSymbol();
  const node = symbol && checker.declarationsOf(symbol).find(ts.isMappedTypeNode);
  if (!node || !ctx.isProgramFile(node.getSourceFile())) return undefined;
  const keys = node.typeParameter.constraint, over = keys && ts.isTypeOperatorNode(keys) && keys.operator === ts.SyntaxKind.KeyOfKeyword ? keys.type : undefined;
  const from = alias ? type.getAliasTypeArguments() : over ? [checker.getTypeFromTypeNode(over)] : [];
  // Written out in a generic function's signature: its body fills such an object untyped, often bit by bit.
  if (!alias && from[0]?.isTypeParameter() && checker.declarationsOf(from[0].getSymbol()!).some((d) => d.parent !== undefined && ts.isFunctionLike(d.parent))) return DYN;
  const open = from.map((part) => openIn(part, ctx));
  if (open.includes("unbound")) { unboundParams++; return alias ? null : undefined; }
  if (open.includes("bound")) { contextResolutions++; return DYN; }
  return alias && over && from.some((part) => mapType(part, ctx)?.kind === "object") ? DYN : undefined;
}

/** `T extends A ? B : C`, which stays open inside a generic body (experimentalTsUntyped): the type B and C share, or the one
 * that isn't never; an untyped value when they differ, or when a branch is more than plain: a conditional type that builds
 * records of itself (`Serialized<T>`) unrolls without end. */
function mapBothBranches(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const branches = [type.getTrueType(), type.getFalseType()].filter((branch) => (branch.flags & ts.TypeFlags.Never) === 0);
  const plain = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.TypeParameter;
  if (branches.some((branch) => (branch.flags & plain) === 0)) {
    // `keyof T extends never`, `T["a"] extends B`: decided by a type parameter that is bound here.
    if (openIn(type, ctx) !== "bound") return null;
    contextResolutions++;
    return DYN;
  }
  // `T extends Option<infer R> ? R : never`: part of an argument nobody has resolved.
  if (branches.some((branch) => branch.isTypeParameter() && ctx.checker.declarationsOf(branch.getSymbol()!).some((d) => d.parent !== undefined && d.parent.kind === ts.SyntaxKind.InferType))) {
    contextResolutions++;
    return DYN;
  }
  const [first, second] = branches.map((branch) => mapType(branch, ctx));
  return second === undefined ? first ?? null : first && second ? (typeEquals(first, second) ? first : DYN) : null;
}

/** `Partial<T>` / `Readonly<T>` where T is a STILL-GENERIC type parameter —
 * the one mapped-type spelling a monomorphized body can contain that the
 * checker cannot resolve for us (`keyof T` is unknown inside the body, so
 * getPropertiesOfType returns nothing). The lowerer's binding can: Readonly
 * maps exactly like T (writes are tsc errors, trusted), and Partial arms
 * every field of T's record with undefined — precisely what the longhand
 * optional spelling produces, so the result interns to the same shape as
 * the concrete `Partial<Config>` at the call boundary. Other utility
 * aliases (Pick, Omit, Record, Required) need literal KEYS or the
 * optional/required distinction, which IR types deliberately do not carry
 * (`{a?: string}` and `{a: string | undefined}` are ONE shape) — those stay
 * unmapped inside generic bodies; their concrete uses resolve structurally
 * through mapRecordType. */
/** `Awaited<T>` where T is a STILL-GENERIC type parameter, resolved against
 * the lowerer's binding: promise kinds unwrap recursively (the alias's own
 * recursion), everything else is already its awaited self — including
 * jsval (the engine's await handles thenables natively). Null off the
 * shape (not the lib's Awaited over a bound parameter). */
/** True for a TypeNode spelling the `const` assertion (`e as const`). */
export function isConstAssertionTypeNode(t: ts.TypeNode): boolean {
  return (
    t.kind === ts.SyntaxKind.TypeReference &&
    ts.isIdentifier((t as ts.TypeReferenceNode).typeName) &&
    ((t as ts.TypeReferenceNode).typeName as ts.Identifier).text === "const"
  );
}

/** True when `n` sits inside a const assertion with only literal
 * structure between (object/array literals, property assignments,
 * parens) — the positions `as const` makes deeply readonly. */
export function underConstAssertion(n: ts.Node): boolean {
  for (let cur: ts.Node | undefined = n; cur !== undefined && !ts.isSourceFile(cur); cur = cur.parent) {
    if (ts.isAsExpression(cur)) return isConstAssertionTypeNode(cur.type);
    if (
      !ts.isPropertyAssignment(cur) &&
      !ts.isObjectLiteralExpression(cur) &&
      !ts.isArrayLiteralExpression(cur) &&
      !ts.isParenthesizedExpression(cur)
    ) {
      return false;
    }
  }
  return false;
}

/** The `aliases: []`-under-`as const` shape (see the member walk's tsgo
 * panic repair): a property symbol declared by a property assignment whose
 * initializer is an EMPTY array literal inside a const assertion — its
 * type is provably `readonly []`, whatever the panicked query answered. */
function constAssertedEmptyArrayProp(p: ts.Symbol, ctx: TypeMapperCtx): boolean {
  const d = ctx.checker.valueDeclarationOf(p);
  if (d === undefined || !ts.isPropertyAssignment(d)) return false;
  const init = d.initializer;
  // `a: [] as const` pins the field type by itself, wherever the literal sits.
  if (ts.isAsExpression(init) && isConstAssertionTypeNode(init.type)) {
    return ts.isArrayLiteralExpression(init.expression) && init.expression.elements.length === 0;
  }
  if (!ts.isArrayLiteralExpression(init) || init.elements.length > 0) return false;
  return underConstAssertion(d);
}

function mapGenericAwaitedAlias(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { resolveTypeParam } = ctx;
  if (!resolveTypeParam) return null;
  const alias = type.getAliasSymbol();
  if (!alias || alias.name !== "Awaited") return null;
  const aliasArgs = type.getAliasTypeArguments();
  const arg = aliasArgs[0];
  if (aliasArgs.length !== 1 || !arg) return null;
  if (!(arg.flags & ts.TypeFlags.TypeParameter)) return null;
  // Provenance: the STANDARD LIBRARY's alias, not a user's shadowing one.
  const isLibAlias = ctx.checker.declarationsOf(alias).some(
    (d) => ts.isTypeAliasDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()),
  );
  if (!isLibAlias) return null;
  const bound = resolveTypeParam(arg);
  if (!bound) return null;
  let r = bound;
  while (r.kind === "promise") r = r.inner;
  return r;
}

/** `T[K]` where T is a STILL-GENERIC type parameter, resolved against the
 * lowerer's binding — the checker keeps the access symbolic inside a
 * generic body (the mockable-clock module shape: a JSDoc-generic factory
 * whose declared return carries `implementation: T[K]` members). The
 * binding decides which field types the access can name: a string-LITERAL
 * index picks its one declared field (the index signature's value type for
 * an undeclared name); an all-keys index — `keyof T` over the same
 * parameter, or an index parameter whose own binding widened to plain
 * string — covers every declared field. The mapping answers only when
 * every covered field agrees on ONE IR type (the call boundary resolved
 * the same access against the concrete T, so the shapes intern equal), or
 * when the index is `keyof T` itself, whose value is one of the fields':
 * the union of their arms. */
function mapGenericIndexedAccess(type: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { resolveTypeParam, shapes } = ctx;
  if (!resolveTypeParam || !type.isIndexedAccessType()) return null;
  const obj = type.getObjectType();
  if (obj === undefined || !(obj.flags & ts.TypeFlags.TypeParameter)) return null;
  const bound = resolveTypeParam(obj);
  if (!bound || bound.kind !== "record") return null;
  const shape = shapes.get(bound.shapeId);
  if (!shape || shape.tuple) return null;
  const idx = type.getIndexType();
  if (idx === undefined) return null;
  let covered: IrType[] | null = null;
  if (idx.isStringLiteralType()) {
    const f = shape.fields.find((x) => x.name === idx.value);
    covered = f ? [f.type] : shape.indexValue ? [shape.indexValue] : null;
  } else {
    const allKeys =
      ((idx.flags & ts.TypeFlags.TypeParameter) !== 0 && resolveTypeParam(idx)?.kind === "string") ||
      (idx.isIndexType() && idx.getTarget() === obj);
    if (allKeys) {
      covered = shape.fields.map((f) => f.type);
      if (shape.indexValue) covered.push(shape.indexValue);
    }
  }
  if (!covered || covered.length === 0) return null;
  const first = covered[0]!;
  if (covered.every((t) => typeEquals(t, first))) return first;
  // `keyof T` over fields of several types (`const value = look[key]` in a loop over a record's keys): the value is one
  // of the fields', so it has every arm of theirs.
  if (!idx.isIndexType()) return null;
  const arms = new Map<string, IrType>();
  for (const t of covered) {
    for (const arm of t.kind === "union" ? ctx.unions.get(t.unionId)?.arms ?? [] : [t]) arms.set(typeKey(arm), arm);
  }
  const list = sortArms([...arms.values()]);
  return list.every((arm) => armHasUnionHome(arm, list.filter((other) => other !== arm && !isUnitType(other)).length))
    ? { kind: "union", unionId: ctx.unions.intern(list) } : null;
}

/** A record or tuple slot of a module namespace type on the web host under native dyn: the slot holds the namespace
 * object untyped code reads (Lowerer.moduleNamespaceObject builds it where the value is stored), a dyn value, so code
 * that meets the record through untyped access (a `Promise<[typeof ns]>` tuple the checker inferred for
 * `Promise.all([Promise.resolve(ns)])`) reads an object, never a bare namespace reference. */
function namespaceSlot(t: IrType): IrType {
  return t.kind === "moduleNs" && browserTarget() && nativeDyn() ? DYN : t;
}

/** `Record<K, V>` inside a generic body whose K is a type parameter bound to string (a UI renderer's
 * `defineEffect<P extends string>` building `Record<P, ParameterRange>`): the checker keeps the mapped type symbolic,
 * with no members and no index signature, but under the binding it is `Record<string, V>`, a pure index-signature
 * record, the shape the same alias over plain string interns. */
function mapGenericRecordAlias(widened: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { resolveTypeParam } = ctx;
  if (!resolveTypeParam) return null;
  const record = stdlibRecordAliasArgs(widened, ctx);
  if (!record) return null;
  const [key, value] = record;
  if (!(key.flags & ts.TypeFlags.TypeParameter) || resolveTypeParam(key)?.kind !== "string") return null;
  return stringKeyedRecord(value, ctx);
}

/** The key and value arguments of the standard library's `Record<K, V>` (under a `Readonly<…>` too), or null. */
function stdlibRecordAliasArgs(type: ts.Type, ctx: TypeMapperCtx): [ts.Type, ts.Type] | null {
  const stdlibAlias = (t: ts.Type, name: string): readonly ts.Type[] | null => {
    const alias = t.getAliasSymbol(), args = t.getAliasTypeArguments();
    if (!alias || alias.name !== name || !args?.length) return null;
    return ctx.checker.declarationsOf(alias).some((d) => ts.isTypeAliasDeclaration(d) && ctx.isStdlibFile(d.getSourceFile())) ? args : null;
  };
  const inner = stdlibAlias(type, "Readonly");
  if (inner?.length === 1) type = inner[0]!;
  if (!isMappedShape(type)) return null;
  const args = stdlibAlias(type, "Record");
  return args?.length === 2 ? [args[0]!, args[1]!] : null;
}

/** `Record<string, V>`: the pure index-signature record over V's mapping (null when V cannot be an index value). */
function stringKeyedRecord(valueTs: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const value = mapType(valueTs, ctx);
  if (value?.kind === "jsval") return pageMix();
  if (!value || !isSupportedIndexValue(value)) return null;
  return { kind: "record", shapeId: ctx.shapes.intern([], false, value, []) };
}

/** A member whose declared type keys a `Record` by its declaration's own type parameter (a UI renderer's
 * `interface ApplicationEffect<P extends string> { readonly parameters: Readonly<Record<P, ParameterRange>> }`): a
 * string-keyed record in every instantiation, `ApplicationEffect<"speed" | "strength">` at a call site as much as
 * `ApplicationEffect<string>` in the generic body that builds it, so the two agree on one shape (the body's
 * instantiation is shared by every literal key set). Null for every other member. */
function typeParamKeyedRecordMember(p: ts.Symbol, fieldTs: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const decls = ctx.checker.declarationsOf(p);
  if (decls.length !== 1) return null;
  const decl = decls[0]!;
  if (!(ts.isPropertySignature(decl) || ts.isPropertyDeclaration(decl)) || !decl.type) return null;
  const owner = decl.parent;
  const ownerParams = owner && (ts.isInterfaceDeclaration(owner) || ts.isClassDeclaration(owner)) ? owner.typeParameters
    : owner && ts.isTypeLiteralNode(owner) && owner.parent && ts.isTypeAliasDeclaration(owner.parent) ? owner.parent.typeParameters : undefined;
  if (!ownerParams?.length) return null;
  let node: ts.TypeNode = decl.type;
  while (ts.isParenthesizedTypeNode(node)) node = node.type;
  const refName = (n: ts.TypeNode): string | undefined => ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName) ? n.typeName.text : undefined;
  if (refName(node) === "Readonly" && (node as ts.TypeReferenceNode).typeArguments?.length === 1) node = (node as ts.TypeReferenceNode).typeArguments![0]!;
  if (refName(node) !== "Record" || (node as ts.TypeReferenceNode).typeArguments?.length !== 2) return null;
  const keyName = refName((node as ts.TypeReferenceNode).typeArguments![0]!);
  if (keyName === undefined || !ownerParams.some((tp) => tp.name.text === keyName)) return null;
  const record = stdlibRecordAliasArgs(fieldTs, ctx);
  if (!record) return null;
  const [key, value] = record;
  const stringKey = (k: ts.Type): boolean => (k.flags & (ts.TypeFlags.String | ts.TypeFlags.StringLiteral)) !== 0 ||
    ((k.flags & ts.TypeFlags.TypeParameter) !== 0 && ctx.resolveTypeParam?.(k)?.kind === "string") ||
    (k.isUnionType() && ts.constituentTypes(k).every(stringKey));
  return stringKey(key) ? stringKeyedRecord(value, ctx) : null;
}

function mapGenericUtilityAlias(widened: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { resolveTypeParam, shapes, unions } = ctx;
  if (!resolveTypeParam) return null;
  const alias = widened.getAliasSymbol();
  if (!alias || (alias.name !== "Partial" && alias.name !== "Readonly")) return null;
  const aliasArgs = widened.getAliasTypeArguments();
  const arg = aliasArgs[0];
  if (aliasArgs.length !== 1 || !arg) return null;
  // `Partial<Panels[K]>` with K bound to one key is the same question about that member's type.
  const indexed = arg.isIndexedAccessType();
  if (!indexed && !(arg.flags & ts.TypeFlags.TypeParameter)) return null;
  // Provenance: the STANDARD LIBRARY's alias, not a user's shadowing one.
  const isLibAlias = ctx.checker.declarationsOf(alias).some(
    (d) => ts.isTypeAliasDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()),
  );
  if (!isLibAlias) return null;
  const bound = indexed ? mapBoundIndexedAccess(arg, ctx) : resolveTypeParam(arg);
  if (!bound) return null;
  // Readonly<X> is type-level only: the same runtime shape as X whatever X is
  // (record, union of records, array, tuple, primitive) — it distributes over
  // unions and keeps element types.
  if (alias.name === "Readonly") return bound;
  if (bound.kind !== "record") return null;
  const shape = shapes.get(bound.shapeId);
  if (!shape) return null;
  // Partial over an index-signature shape would need `V | undefined`
  // overflow arming; no generic body needs it yet — stay unmapped.
  if (shape.indexValue) return null;
  const fields: { name: string; type: IrType }[] = [];
  for (const f of shape.fields) {
    const armed = withUndefinedArm(f.type, unions);
    if (!armed) return null;
    fields.push({ name: f.name, type: armed });
  }
  // Fields inherit the source shape's canonical (name-sorted) order — and
  // its declaration order (mapped types preserve property order in TS).
  const originalOrder = shape.declaredOrder;
  const shapeId = shapes.intern(fields, false, undefined, originalOrder);
  if (originalOrder !== undefined) {
    shapes.inheritDeclaredOrder(shapeId, originalOrder, bound.shapeId);
  }
  return { kind: "record", shapeId };
}

/** The UNIT-ONLY slot type: the interned `null | undefined` union, the one
 * representation the IR already has for values that are nothing but units.
 * Bindings and fields whose CHECKER type is a bare unit (`null`,
 * `undefined`, `void` in value position, or unions of only those) ride it:
 * the runtime value is always one of the two interned unit instances, the
 * tag is the narrowing test (`x === null`, `typeof x === "undefined"`),
 * and JSON keeps Node's split (null serializes, undefined omits). The type
 * admits an arm the checker may not spell (a `null`-typed slot gets an
 * undefined arm too) — the representation is coarser than the TS type,
 * exactly like literal widening, and tsc has already rejected every write
 * that could inhabit the extra arm. */
export function unitOnlyUnion(unions: UnionRegistry): IrType {
  const arms = [NULL_T, UNDEFINED_T];
  sortArms(arms);
  return { kind: "union", unionId: unions.intern(arms) };
}

/** The IteratorResult record of a generator's value channels: `{ done:
 * boolean, value: V }` where V is dyn (an any/unknown channel) or the
 * canonical union of the yield arms, the return arms (when the return
 * channel carries a value), and `undefined` (an exhausted `.next()`
 * answers undefined). ONE shape per channel pair — `g.next()`'s lowering,
 * `.return()`, `.throw()`, the for-of desugar, and mapType's
 * IteratorResult alias mapping all intern through here, so reads agree.
 * Null when the combined union would be illegal (a container arm beside
 * data arms, a regex/Date arm — kinds with no narrowing test here): such
 * generators stay unmapped. */
export function genResultRecord(
  yieldT: IrType,
  retT: IrType,
  shapes: ShapeRegistry,
  unions: UnionRegistry,
): (IrType & { kind: "record" }) | null {
  let valueT: IrType;
  if (yieldT.kind === "dyn" || retT.kind === "dyn") {
    valueT = DYN;
  } else {
    const byKey = new Map<string, IrType>();
    const add = (t: IrType): boolean => {
      if (t.kind === "void") return true; // no value on this channel
      if (t.kind === "union") {
        for (const a of unions.get(t.unionId)?.arms ?? []) byKey.set(typeKey(a), a);
        return true;
      }
      if (
        t.kind === "regex" || t.kind === "date" ||
        t.kind === "jsval" || t.kind === "generator"
      ) {
        return false; // no legal union arm exists for these kinds
      }
      byKey.set(typeKey(t), t);
      return true;
    };
    if (!add(yieldT) || !add(retT)) return null;
    byKey.set(typeKey(UNDEFINED_T), UNDEFINED_T);
    const arms = [...byKey.values()];
    // Containers keep the shared nullable-only rule. Generator function
    // payloads retain their existing unit-only boundary too.
    if (
      !unionContainerArmsOk(arms) || arms.some(
        (a) => a.kind === "func" && !arms.every((b) => b === a || isUnitType(b)),
      )
    ) {
      return null;
    }
    if (arms.every(isUnitType) && arms.length < 2) {
      // The degenerate no-value generator (never yields, void return):
      // the slot still needs a readable undefined — the unit-only union.
      valueT = unitOnlyUnion(unions);
    } else {
      sortArms(arms);
      valueT = { kind: "union", unionId: unions.intern(arms) };
    }
  }
  return {
    kind: "record",
    shapeId: shapes.intern([
      { name: "done", type: BOOL },
      { name: "value", type: valueT },
    ], false, undefined, ["value", "done"]),
  };
}

/** True when a checker type is inhabited ONLY by the unit values —
 * undefined (or `void`, whose runtime inhabitant is undefined) and null,
 * or a union of just those. The positions that today fence VOID (record
 * fields, tuple/array elements, variable slots) substitute unitOnlyUnion
 * for these; RETURN positions keep the VOID mapping (a void return is not
 * a value). */
/** An IR type that holds null or undefined alone: a unit, or a union of units. */
export function isUnitOnlyIrType(t: IrType, unions: UnionRegistry): boolean {
  if (isUnitType(t)) return true;
  return t.kind === "union" && unions.get(t.unionId)?.arms.every(isUnitType) === true;
}

export function isUnitOnlyTsType(t: ts.Type, resolveTypeParam?: TypeParamResolver): boolean {
  const UNIT = ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Null;
  let parts: readonly ts.Type[];
  try {
    parts = t.isUnionType() ? ts.constituentTypes(t) : [t];
  } catch (e) {
    // typescript-go panics describing some unions' members (isBufferViewType's note): such a union is not known to
    // be unit-only, the conservative answer.
    if (isCheckerPanic(e)) return false;
    throw e;
  }
  return parts.every((p) => {
    if ((p.flags & UNIT) !== 0) return true;
    // `const value = await work()` in a generic body: Awaited<T>, T bound to void.
    const param = p.getAliasSymbol()?.name === "Awaited" ? p.getAliasTypeArguments()[0] ?? p : p;
    if ((param.flags & ts.TypeFlags.TypeParameter) === 0) return false;
    let bound = resolveTypeParam?.(param);
    while (param !== p && bound?.kind === "promise") bound = bound.inner;
    return bound?.kind === "void";
  });
}

/** IR-level `t | undefined`, canonicalized and fenced exactly like the
 * ts-union branch of mapType (typeKey-sorted arms, deduplicated;
 * Date/dyn/void arms unrepresentable; a func arm IS representable — the
 * result is exactly the nullable-callback shape mapType's union branch
 * admits, `(() => void) | undefined`) so the interned union is IDENTICAL
 * to what mapping the checker's own `T | undefined` produces. */
export function withUndefinedArm(t: IrType, unions: UnionRegistry): IrType | null {
  return withUnitArm(t, "undefinedT", unions);
}

/** Preserve a nullish runtime value that JavaScript inference omitted. */
export function withUnitArm(t: IrType, kind: "nullT" | "undefinedT", unions: UnionRegistry): IrType | null {
  const unit: IrType = { kind };
  if (t.kind === "jsval") return t;
  if (t.kind === "union") {
    const def = unions.get(t.unionId);
    if (!def) return null;
    if (def.arms.some((a) => a.kind === "date")) return null;
    if (def.arms.some((a) => a.kind === kind)) return t;
    const arms = [...def.arms, unit];
    sortArms(arms);
    return { kind: "union", unionId: unions.transform(def, arms) };
  }
  if (
    t.kind === "void" || t.kind === "date" || t.kind === "dyn" ||
    // A bare unit field type cannot occur (units live only inside unions),
    // but guard against constructing a single-arm union from one.
    isUnitType(t)
  ) {
    return null;
  }
  const arms = [t, unit];
  sortArms(arms);
  return { kind: "union", unionId: unions.intern(arms) };
}

/** The chalk-shape recognizer behind mapType's hybrid branch: an
 * intersection with ONE call signature whose callable part maps to a func
 * and whose other parts are plain object refinements over data properties
 * (no construct signatures, no class identity, no index signatures). The
 * result interns a record of the data properties plus the reserved
 * `%call` slot holding the callable. `declaredOrder` lists only the DATA
 * properties — Object.keys over the hybrid answers the enumerable
 * assigned keys, which is also Node's answer for Object.assign(fn, obj)
 * (a function's own length/name are non-enumerable). Null whenever the
 * shape doesn't fit — the caller falls through to the plain-func mapping. */
function mapHybridCallableIntersection(widened: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { checker, shapes } = ctx;
  if (!widened.isIntersectionType()) return null;
  if (checker.getCallSignatures(widened).length !== 1) return null;
  let funcPart: ts.Type | null = null;
  for (const part of ts.constituentTypes(widened)) {
    if (checker.getCallSignatures(part).length > 0) {
      if (funcPart) return null; // exactly one callable part
      funcPart = part;
      continue;
    }
    const partSym = part.getSymbol();
    if (
      (part.flags & ts.TypeFlags.Object) === 0 ||
      checker.getConstructSignatures(part).length > 0 ||
      (partSym !== undefined && (partSym.flags & ts.SymbolFlags.Class) !== 0) ||
      checker.getIndexInfosOfType(part).length > 0
    ) {
      return null;
    }
  }
  if (!funcPart) return null;
  const fn = mapType(funcPart, ctx);
  if (!fn || fn.kind !== "func") return null;
  const fields: { name: string; type: IrType }[] = [{ name: "%call", type: fn }];
  const declaredOrder: string[] = [];
  for (const p of checker.getPropertiesOfType(widened)) {
    if (p.flags & (ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) return null;
    const pt = mapType(checker.getTypeOfSymbol(p), ctx);
    // No jsval absorb here: an island-entangled hybrid is not this shape.
    if (!pt || pt.kind === "void" || pt.kind === "jsval") return null;
    fields.push({ name: p.name, type: pt });
    declaredOrder.push(p.name);
  }
  if (fields.length === 1) return null; // no properties — it is just F
  fields.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { kind: "record", shapeId: shapes.intern(fields, false, undefined, declaredOrder) };
}

/** A conventional primitive brand has one runtime-carrying primitive (or
 * typed-array) part and one or more phantom object parts whose fields are literal marker
 * values. The marker can use a string or unique-symbol key, can be imported
 * from a declaration file, and can be expressed through a generic alias;
 * none of those facts changes the runtime value. Empty `{}` refinements are
 * the marker-free form of the same primitive narrowing.
 *
 * Arbitrary primitive/object intersections do not erase here. A companion
 * with a class identity, call/construct/index signature, accessor, or a
 * non-literal value field might describe runtime behavior, so it retains the
 * SC2008 refusal instead of borrowing the primitive representation. */
function mapBrandedPrimitiveIntersection(widened: ts.Type, ctx: TypeMapperCtx): IrType | null {
  if (!widened.isIntersectionType()) return null;
  const { checker, resolveTypeParam, resolveTypeParamTs } = ctx;
  const primitivePart = (part: ts.Type): IrType | null => {
    const base = checker.getBaseTypeOfLiteralType(part);
    if (base.flags & ts.TypeFlags.Number) return F64;
    if (base.flags & ts.TypeFlags.String) return STRING;
    if (base.flags & (ts.TypeFlags.Boolean | ts.TypeFlags.BooleanLiteral)) return BOOL;
    if (base.flags & (ts.TypeFlags.ESSymbol | ts.TypeFlags.UniqueESSymbol)) return SYMBOL_T;
    if (base.flags & (ts.TypeFlags.BigInt | ts.TypeFlags.BigIntLiteral)) return BIGINT_T;
    if (base.flags & ts.TypeFlags.TypeParameter) {
      const bound = resolveTypeParam?.(base) ?? null;
      if (bound && (bound.kind === "f64" || bound.kind === "bigint" || bound.kind === "string" || bound.kind === "bool" || bound.kind === "symbol")) {
        contextResolutions++;
        return bound;
      }
    }
    return null;
  };
  const markerValue = (value: ts.Type): boolean => {
    if (
      value.flags &
      (ts.TypeFlags.StringLiteral |
        ts.TypeFlags.NumberLiteral |
        ts.TypeFlags.BigIntLiteral |
        ts.TypeFlags.BooleanLiteral |
        ts.TypeFlags.UniqueESSymbol |
        ts.TypeFlags.EnumLiteral |
        ts.TypeFlags.Never |
        ts.TypeFlags.Undefined |
        ts.TypeFlags.Void |
        ts.TypeFlags.Null)
    ) {
      return true;
    }
    if (value.isUnionType()) return ts.constituentTypes(value).every(markerValue);
    if (value.flags & ts.TypeFlags.TypeParameter) {
      const bound = resolveTypeParamTs?.(value) ?? null;
      if (bound) {
        contextResolutions++;
        return markerValue(bound);
      }
    }
    return false;
  };
  // A typed array carries a brand the same way (`Float32Array & { readonly
  // __brand: "Mat4" }`): the value is the typed array.
  const typedArrayPart = (part: ts.Type): IrType | null => {
    const symbol = part.getSymbol();
    if (!symbol || !checker.declarationsOf(symbol).some((d) => ctx.isStdlibFile(d.getSourceFile()))) return null;
    const mapped = mapType(part, ctx);
    return mapped?.kind === "bytes" ? mapped : null;
  };
  let primitive: IrType | null = null;
  let markerParts = 0;
  for (const part of ts.constituentTypes(widened)) {
    const mappedPrimitive = primitivePart(part) ?? typedArrayPart(part);
    if (mappedPrimitive) {
      if (primitive && !typeEquals(primitive, mappedPrimitive)) return null;
      primitive = mappedPrimitive;
      continue;
    }
    const partSym = part.getSymbol();
    const props = checker.getPropertiesOfType(part);
    if (
      (part.flags & ts.TypeFlags.Object) === 0 ||
      checker.getCallSignatures(part).length > 0 ||
      checker.getConstructSignatures(part).length > 0 ||
      checker.getIndexInfosOfType(part).length > 0 ||
      (partSym !== undefined && (partSym.flags & ts.SymbolFlags.Class) !== 0) ||
      props.some(
        (prop) =>
          (prop.flags & (ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) !== 0 ||
          !markerValue(checker.getTypeOfSymbol(prop)),
      )
    ) {
      return null;
    }
    markerParts++;
  }
  return primitive && markerParts > 0 ? primitive : null;
}

/** True for MAPPED-type results — `Partial<Config>`, `Record<"a", n>`,
 * whatever `Pick`/`Omit` reduce to. Their shape is computed by the checker,
 * not declared anywhere: the only declaration behind them is the utility
 * type's `{ [P in keyof T]: ... }` machinery in lib.es5.d.ts. */
/** The declaration file of @scriptc/types (installed, pnpm-linked or the
 * workspace package). */
const CONTRACT_TYPES_FILE = /[\\/](?:@scriptc[\\/]types|packages[\\/]types)[\\/]index\.d\.ts$/;

/** `Immutable<T>` over a class, interface or object literal type resolves to
 * a mapped type declared in @scriptc/types; TypeScript drops the alias, but
 * homomorphic mapped members keep their original declarations. The source
 * type is the non-generic declaration that declares every member (the most
 * derived class or interface). Null for every other type. Ported from
 * upstream scriptc's type mapper. */
function immutableSourceType(type: ts.Type, ctx: TypeMapperCtx): ts.Type | null {
  if (!isMappedShape(type)) return null;
  const { checker } = ctx;
  const symbol = type.getSymbol();
  const decl = symbol ? symbol.declarations[0] : undefined;
  if (decl === undefined || !CONTRACT_TYPES_FILE.test(decl.path)) return null;
  const props = checker.getPropertiesOfType(type);
  const seen = new Set<ts.Node>();
  for (const prop of props) {
    const owner = checker.declarationsOf(prop)[0]?.parent;
    if (owner === undefined || seen.has(owner)) continue;
    seen.add(owner);
    let source: ts.Type | null = null;
    if (ts.isTypeLiteralNode(owner)) source = checker.getTypeFromTypeNode(owner);
    else if (
      (ts.isClassDeclaration(owner) || ts.isInterfaceDeclaration(owner)) &&
      owner.name !== undefined &&
      (owner.typeParameters?.length ?? 0) === 0
    ) {
      const ownerSymbol = checker.getSymbolAtLocation(owner.name);
      if (ownerSymbol) source = checker.getDeclaredTypeOfSymbol(ownerSymbol);
    }
    if (source !== null && checker.getPropertiesOfType(source).length === props.length) return source;
  }
  return null;
}

function isMappedShape(t: ts.Type): boolean {
  return (
    (t.flags & ts.TypeFlags.Object) !== 0 &&
    ((t as ts.ObjectType).objectFlags & ts.ObjectFlags.Mapped) !== 0
  );
}

/** The record path's provenance fence. Declared shapes (object literals,
 * interfaces, type literals) must come from user code or an explicitly
 * mapped external type surface, never an arbitrary .d.ts — the empty
 * ambient interfaces (Object, Function, Boolean, ...) exist only to
 * satisfy tsc and must not become zero-field records. Checker-COMPUTED
 * shapes (mapped-type results, intersections) have no user declaration to
 * point at: mapped types pass here and get per-MEMBER provenance in the
 * field walk instead; an intersection passes when every part is itself an
 * ordinary provenance-passing object type (class parts keep their nominal
 * identity and never flatten into a struct). */
function recordProvenanceOk(t: ts.Type, ctx: TypeMapperCtx): boolean {
  const { checker } = ctx;
  if (t.isIntersectionType()) {
    return ts.constituentTypes(t).every(
      (part) => {
        const partSym = part.getSymbol();
        return (part.flags & ts.TypeFlags.Object) !== 0 &&
          !(partSym && partSym.flags & ts.SymbolFlags.Class) &&
          checker.getCallSignatures(part).length === 0 &&
          checker.getConstructSignatures(part).length === 0 &&
          recordProvenanceOk(part, ctx);
      },
    );
  }
  if (isMappedShape(t)) return true;
  const tSym = t.getSymbol();
  const decls = tSym ? checker.declarationsOf(tSym) : undefined;
  if (!decls || decls.length === 0) {
    // Inferred destructuring parameters can have a synthesized anonymous
    // shape with no declaration or member symbols to trace to a source.
    return checker.getPropertiesOfType(t).every((property) => checker.declarationsOf(property).every((decl) =>
      !decl.getSourceFile().isDeclarationFile || ctx.isExternalTypeFile(decl.getSourceFile())));
  }
  return !decls.some((d) => {
    const sf = d.getSourceFile();
    return sf.isDeclarationFile && !ctx.isExternalTypeFile(sf);
  });
}

/** True when `p` is a TYPE-ONLY brand member: a symbol-keyed property
 * (`readonly [storageBufferBrand]?: true`) every declaration of which keys
 * it by an identifier naming an AMBIENT `unique symbol` constant (`declare
 * const storageBufferBrand: unique symbol`, or a const in a declaration
 * file). Such a constant has no runtime value, so no program can read,
 * write, enumerate or spread the key: the member exists only for the
 * checker's nominal typing and the record shape leaves it out. Any other
 * symbol key (a real `Symbol()` const, a well-known symbol, a parameter)
 * is not one. */
export function isTypeOnlyBrandKey(p: ts.Symbol, checker: ts.TypeChecker): boolean {
  if (!p.name.startsWith("__@")) return false;
  const decls = checker.declarationsOf(p);
  if (decls.length === 0) return false;
  for (const decl of decls) {
    if (!ts.isPropertySignature(decl) && !ts.isPropertyDeclaration(decl)) return false;
    const name = decl.name;
    if (!ts.isComputedPropertyName(name) || !ts.isIdentifier(name.expression)) return false;
    let key = checker.getSymbolAtLocation(name.expression);
    if (key && key.flags & ts.SymbolFlags.Alias) key = checker.getAliasedSymbol(key);
    if (!key) return false;
    const keyDecls = checker.declarationsOf(key);
    if (keyDecls.length !== 1) return false;
    const keyDecl = keyDecls[0]!;
    if (!ts.isVariableDeclaration(keyDecl) || keyDecl.initializer !== undefined) return false;
    if (!keyDecl.type || keyDecl.type.kind !== ts.SyntaxKind.TypeOperator ||
        (keyDecl.type as ts.TypeOperatorNode).operator !== ts.SyntaxKind.UniqueKeyword) return false;
    const list = keyDecl.parent;
    if (!ts.isVariableDeclarationList(list) || (list.flags & ts.NodeFlags.Const) === 0) return false;
    const statement = list.parent;
    const ambient = keyDecl.getSourceFile().isDeclarationFile ||
      (ts.isVariableStatement(statement) && !!ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword));
    if (!ambient) return false;
  }
  return true;
}

/** A GENERIC-callable member type (`m<T>(x: T): T` / `f: <T>(x: T) => T` in
 * an object type): pure function-shaped — call signatures only, every one
 * carrying its own type parameters — with no data properties, no construct
 * signatures, no index signatures. Such members are EXCLUDED from record
 * shapes instead of failing them: no single closure slot can hold a generic
 * function, so the shape keeps its data fields and calls of the member
 * monomorphize per call site against the defining declaration (see
 * lower-calls.ts, lowerObjLitGenericMethodCall). Node's JSON.stringify drops
 * function-valued properties, so serialization of the shape stays exact;
 * Object.keys over such a shape omits the member (a pin — every excluded
 * member is a function the key walk would name). */
export function isGenericCallableMemberType(t: ts.Type, checker: ts.TypeChecker): boolean {
  const sigs = checker.getCallSignatures(t);
  if (sigs.length === 0 || !sigs.every((s) => s.getTypeParameters().length > 0)) return false;
  return (
    checker.getConstructSignatures(t).length === 0 &&
    checker.getPropertiesOfType(t).length === 0 &&
    checker.getIndexInfosOfType(t).length === 0
  );
}

/** The computed pieces of a record shape mapRecordTypeInner hands back for
 * the OUTER frame to intern — or, when a back-reference minted a recursive
 * placeholder for the type mid-construction, to finalize INTO that
 * placeholder (the named-recursive-shape knot). */
interface RecordShapeParts {
  fields: { name: string; type: IrType }[];
  indexValue?: IrType;
  declaredOrder?: string[];
}

function mapRecordType(widened: ts.Type, ctx: TypeMapperCtx): IrType | null {
  const { shapes } = ctx;
  // A type whose recursive shape already finalized answers its id straight
  // off the registry (identity is per checker type; remapping would walk
  // the same members to the same answer).
  const knownRecursive = shapes.recursiveShapeFor(widened);
  if (knownRecursive !== undefined) return { kind: "record", shapeId: knownRecursive };
  // A BACK-REFERENCE to a shape currently being mapped (`interface
  // TreeNode { label: string; children: TreeNode[] }` reaching TreeNode
  // through its own field walk — directly or through arrays, unions,
  // optionals, Maps): the recursive knot. Answer a NAMED RECURSIVE SHAPE —
  // a placeholder shape-table entry whose fields fill in when the outer
  // frame completes (finalizeRecursive below). Backends represent records
  // as heap references, so the self-reference is an ordinary pointer.
  if (shapes.inProgress.has(widened)) {
    return { kind: "record", shapeId: shapes.recursiveRef(widened) };
  }
  shapes.inProgress.add(widened);
  const frame = openFrame();
  const sensitivityAtEntry = contextResolutions;
  const dbgNull = DEBUG_MAPNULL && ctx.checker.typeToString(widened) === process.env.SCRIPTC_DEBUG_MAPNULL
    ? (why: string): null => { console.error(`MAPNULL ${process.env.SCRIPTC_DEBUG_MAPNULL}: ${why}`); return null; } : (): null => null;
  try {
    const inner = mapRecordTypeInner(widened, ctx);
    if (inner === null) return dbgNull("inner"); // a pending placeholder, if minted, stays unfinalized (prunes as unreachable)
    if (!("fields" in inner)) {
      // A whole-type answer (the jsval/dyn absorbs, the header-family
      // canonical shape). If a back-reference minted a placeholder for
      // this very type meanwhile, the two answers disagree — fence rather
      // than leave references to a shape that is not this type's mapping.
      if (shapes.recursivePending(widened) && inner.kind !== "jsval" && inner.kind !== "dyn") return dbgNull("whole-type answer vs placeholder");
      return inner;
    }
    if (shapes.recursivePending(widened)) {
      // The knot closed through this shape. Context-sensitive frames
      // (generic type parameters, mixin instantiations) cannot intern by
      // checker-type identity — fence recursive generic-open shapes.
      if (contextResolutions !== sensitivityAtEntry && shapes.canonKey(widened) === undefined) return dbgNull("context-sensitive recursive frame");
      return {
        kind: "record",
        shapeId: shapes.finalizeRecursive(widened, inner.fields, inner.indexValue, inner.declaredOrder),
      };
    }
    // A nested frame over this very type (reached through a hook mid-field-walk) may have finalized its recursive shape while
    // this frame ran: identity is per checker type, so that id stands — interning here would mint a second shape for it.
    {
      const finalized = shapes.recursiveShapeFor(widened);
      if (finalized !== undefined) return { kind: "record", shapeId: finalized };
    }
    // A record with no typed payload contract is a view of an existing
    // object, including across parameters and returns. Building a native
    // struct for it would copy a checked-dynamic object at each boundary
    // and sever mutation/identity. Keep the same representation as unknown;
    // constrained records and tuples retain their native layouts.
    if (
      (inner.fields.length > 0 || inner.indexValue !== undefined) &&
      inner.fields.every((field) => field.type.kind === "dyn") &&
      (inner.indexValue === undefined || inner.indexValue.kind === "dyn")
    ) return DYN;
    const refined = refinedConstituentShape(widened, inner, ctx);
    if (refined !== null) return { kind: "record", shapeId: refined };
    return { kind: "record", shapeId: shapes.intern(inner.fields, false, inner.indexValue, inner.declaredOrder) };
  } finally {
    shapes.inProgress.delete(widened);
    closeFrame(frame, shapes, widened);
  }
}

/** Where a declared order was written: an object literal's file and offset. Structurally equal shapes keep one key
 * order; among candidates of equal priority the literal that comes first in the source wins, so the choice never
 * depends on the order the checker created the types in (union constituents are ordered by type id). */
const declaredOrderSites = new WeakMap<string[], string>();

/** The keys of a type with accessors, each accessor named once, by the declared order that leaves them out. */
const accessorOrders = new WeakMap<string[], string[]>();

/** A record's layout as text: its field names and types, in any order. */
export function recordLayoutKey(fields: readonly { name: string; type: IrType }[]): string {
  return fields.map((f) => `${f.name}:${typeKey(f.type)}`).sort().join("\n");
}

/** An object literal's members in a checker-independent order: its own members in source order, then the members it
 * only gains from normalization (the `b?: undefined` a literal in `[{ a: 1 }, { b: 2 }]` is given for its sibling's
 * key), by name. tsgo shares one synthetic `x?: undefined` symbol per name across the whole program and lists a
 * normalized literal's members by symbol creation, so the raw order depends on what was checked before (another
 * entry of a batched program, for one). A literal with a spread keeps the checker's order: its spread keys are its
 * own and come first, as JS defines. Other types keep the checker's order too. */
function literalMemberOrder(widened: ts.Type, props: ts.Symbol[], checker: TypeMapperCtx["checker"]): { props: ts.Symbol[]; site?: string } {
  const sym = widened.getSymbol();
  const decls = sym ? checker.declarationsOf(sym) : [];
  const lit = decls.length === 1 && ts.isObjectLiteralExpression(decls[0]!) ? decls[0]! : undefined;
  if (!lit) return { props };
  const file = lit.getSourceFile().fileName;
  const site = `${file}\0${String(lit.pos).padStart(12, "0")}`;
  if (lit.properties.some((m) => ts.isSpreadAssignment(m))) return { props, site };
  const ownAt = (p: ts.Symbol): number | undefined => {
    const d = checker.valueDeclarationOf(p) ?? checker.declarationsOf(p)[0];
    return d && d.getSourceFile().fileName === file && d.pos >= lit.pos && d.end <= lit.end ? d.pos : undefined;
  };
  const own: [ts.Symbol, number][] = [], gained: ts.Symbol[] = [];
  for (const p of props) {
    const at = ownAt(p);
    if (at !== undefined) own.push([p, at]);
    else if (p.flags & ts.SymbolFlags.Optional) gained.push(p);
    else return { props, site };
  }
  if (gained.length === 0) return { props, site };
  own.sort((a, b) => a[1] - b[1]);
  gained.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { props: [...own.map(([p]) => p), ...gained], site };
}

/** Whether a candidate order replaces the current one at EQUAL priority: only an earlier literal site does. */
function earlierSite(candidate: string[], current: string[] | undefined): boolean {
  const a = declaredOrderSites.get(candidate), b = current && declaredOrderSites.get(current);
  return a !== undefined && b !== undefined && a < b;
}

/** A refinement intersection (`Expr & { kind: "mul" }`, which the checker reduces to `Mul & { kind: "mul" }`) keeps
 * the shape of the constituent it refines when the refinement changes no field's representation. Recursive
 * declarations own distinct shape ids even when their layouts coincide (`Add` and `Mul` both `{ kind; left; right }`),
 * and the structural key names only the first of them, so interning the intersection by structure could select a
 * lookalike: a different arm of the very union the value is narrowed from. Constituents still being mapped are left
 * alone, so this never mints a recursive placeholder. (Upstream b2ac0d5ff.) */
function refinedConstituentShape(widened: ts.Type, parts: RecordShapeParts, ctx: TypeMapperCtx): string | null {
  if (!widened.isIntersectionType()) return null;
  const { checker, shapes } = ctx;
  const names = checker.getPropertiesOfType(widened).map((prop) => prop.name);
  let found: string | null = null;
  for (const part of ts.constituentTypes(widened)) {
    if ((part.flags & ts.TypeFlags.Object) === 0 || shapes.inProgress.has(part)) continue;
    const own = new Set(checker.getPropertiesOfType(part).map((prop) => prop.name));
    if (own.size !== names.length || !names.every((name) => own.has(name))) continue;
    const mapped = mapType(part, ctx);
    if (mapped?.kind !== "record") continue;
    const shape = shapes.get(mapped.shapeId);
    if (
      !shape ||
      shape.tuple ||
      shape.fields.length !== parts.fields.length ||
      !shape.fields.every((field, i) => field.name === parts.fields[i]!.name && typeEquals(field.type, parts.fields[i]!.type)) ||
      (shape.indexValue === undefined) !== (parts.indexValue === undefined) ||
      (shape.indexValue !== undefined && !typeEquals(shape.indexValue, parts.indexValue!))
    ) continue;
    if (found !== null && found !== mapped.shapeId) return null;
    found = mapped.shapeId;
  }
  return found;
}

/** `M & { open: boolean }` in an instance where M is a record: what `{ ...model, open: true }` has as its type. The other
 * parts name fields the record has, with the types it has, so the value is that record; a field it lacks is added. A field
 * of another type is neither. */
function refinedTypeParameter(widened: ts.Type, ctx: TypeMapperCtx): IrType | null {
  if (!widened.isIntersectionType()) return null;
  const { checker, shapes } = ctx;
  const parts = ts.constituentTypes(widened);
  const parameters = parts.filter((part) => (part.flags & ts.TypeFlags.TypeParameter) !== 0);
  const bound = parameters.length === 1 ? ctx.resolveTypeParam?.(parameters[0]!) : null;
  const shape = bound?.kind === "record" ? shapes.get(bound.shapeId) : undefined;
  if (!bound || !shape || shape.tuple || shape.indexValue || shape.fields.some((field) => field.name.startsWith("%"))) return null;
  contextResolutions++;
  const added: { name: string; type: IrType }[] = [];
  for (const part of parts) {
    if (part === parameters[0]) continue;
    if (!recordProvenanceOk(part, ctx) || (part.flags & ts.TypeFlags.Object) === 0 || (part.getSymbol()?.flags ?? 0) & ts.SymbolFlags.Class ||
        checker.getCallSignatures(part).length > 0 || checker.getIndexInfosOfType(part).length > 0) return null;
    for (const prop of checker.getPropertiesOfType(part)) {
      if (prop.name.startsWith("__@") || prop.flags & (ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) return null;
      const own = checker.getTypeOfSymbol(prop);
      const field = shape.fields.find((f) => f.name === prop.name) ?? added.find((f) => f.name === prop.name);
      // `results: []` has the type never[].
      const elem = field?.type.kind === "array" && checker.isArrayType(own) ? checker.getTypeArguments(own as ts.TypeReference)[0] : undefined;
      if (elem && (elem.flags & ts.TypeFlags.Never) !== 0) continue;
      const type = mapType(own, ctx);
      // (What is meant to be unknown, and the record's type, is the record's type.)
      if (!type || type.kind === "void" || type.kind === "jsval" || field && type.kind !== "dyn" && !typeEquals(field.type, type)) return null;
      if (!field) added.push({ name: prop.name, type });
    }
  }
  if (added.length === 0) return bound;
  const fields = [...shape.fields.map(({ name, type }) => ({ name, type })), ...added].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { kind: "record", shapeId: shapes.intern(fields, false, undefined, [...(shape.declaredOrder ?? shape.fields.map((f) => f.name)), ...added.map((f) => f.name)]) };
}

/** `Readonly<S>` / `Partial<S>` / `Required<S>` (the standard library's) over S = the type of an
 * OBJECT LITERAL (what `Object.freeze({ ...dict })` infers; a spread keeps each member's original
 * declaration, so a DOM dictionary's fields point into the lib). The shape is the literal's data
 * record whatever file its members were declared in; the per-member lib-provenance fence is for
 * utility types over a lib INTERFACE (`Readonly<Date>`). */
function modifierOverObjectLiteralShape(widened: ts.Type, ctx: TypeMapperCtx): boolean {
  const alias = widened.getAliasSymbol(), args = widened.getAliasTypeArguments();
  if (!alias || args?.length !== 1 || !MODIFIER_ALIASES.has(alias.name)) return false;
  if (!ctx.checker.declarationsOf(alias).some((d) => ts.isTypeAliasDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()))) return false;
  const sym = args[0]!.getSymbol();
  if (!sym) return false;
  const decls = ctx.checker.declarationsOf(sym);
  return decls.length > 0 && decls.every((d) => ts.isObjectLiteralExpression(d));
}

/** The type of an object literal that has a computed string key no literal type names, and no spread. */
function runtimeKeyedLiteral(type: ts.Type, ctx: TypeMapperCtx): boolean {
  const symbol = type.getSymbol();
  const literal = symbol && ctx.checker.declarationsOf(symbol).find(ts.isObjectLiteralExpression);
  return literal !== undefined && !literal.properties.some(ts.isSpreadAssignment) && literal.properties.some((p) =>
    ts.isPropertyAssignment(p) && ts.isComputedPropertyName(p.name) && (ctx.checker.getTypeAtLocation(p.name.expression).flags & ts.TypeFlags.String) !== 0);
}

function mapRecordTypeInner(widened: ts.Type, ctx: TypeMapperCtx): IrType | RecordShapeParts | null {
  const { checker, shapes } = ctx;
  if (checker.getConstructSignatures(widened).length > 0) return null;
  if (checker.isTupleType(widened) || checker.isArrayLikeType(widened)) return null;
  // ENUM OBJECTS (`typeof e` — the enum used as a first-class value) look
  // exactly like a number-keyed hybrid (member fields + the reverse-map
  // index signature), but the VALUE has no lowering: an enum identifier in
  // value position resolves to nothing. Mapping the type would strand the
  // reference sites, so the enum-object type stays unmapped and badType
  // names the construct.
  const widenedSym = widened.getSymbol();
  if (widenedSym !== undefined && (widenedSym.flags & ts.SymbolFlags.Enum) !== 0) return null;
  // An index signature maps to a hybrid shape: declared fields keep
  // struct slots, undeclared keys ride the shape's overflow map, valued
  // uniformly by the signature's value type (`unknown` → dyn — a model-pricing table's
  // ModelPricing; `Record<string, T>` resolves here too, declared-field-
  // free). STRING and NUMBER key domains both compile — JS object keys ARE
  // strings (`o[1]` reads `o["1"]`), so a number-keyed signature is the
  // same string-keyed store with every access canonicalized through the
  // JS-exact number formatter (the access lowerings own that step). The
  // `string & {}` key — the special-intersection idiom mapped types use to
  // keep a literal-key union wide (`Record<(string & {}) | "left", T>`) —
  // is a string key: every part is string-flavored or the empty refinement.
  // BOTH signatures at once (string + number) collapse into the one store
  // when their value types intern identically (tsc requires only
  // assignability; unequal slots would need a per-key answer the store
  // cannot give). The value domain is the overflow store's
  // (isSupportedIndexValue): the map-value kinds plus 'unknown', functions
  // (the command-registry pattern), Maps/Sets, and nested index-signature
  // records; everything else stays unmapped.
  let indexValue: IrType | undefined;
  const indexInfos = checker.getIndexInfosOfType(widened);
  if (indexInfos.length > 0) {
    const stringKey = (k: ts.Type): boolean =>
      (k.flags & ts.TypeFlags.String) !== 0 ||
      (k.isIntersectionType() &&
        ts.constituentTypes(k).every(
          (p) =>
            (p.flags & ts.TypeFlags.String) !== 0 ||
            ((p.flags & ts.TypeFlags.Object) !== 0 &&
              checker.getPropertiesOfType(p).length === 0 &&
              checker.getCallSignatures(p).length === 0 &&
              checker.getConstructSignatures(p).length === 0 &&
              checker.getIndexInfosOfType(p).length === 0),
        ));
    // Every key at once: `Omit<any, "class">` (a props type computed from an untyped function's parameter) is a mapped type
    // over string, number and symbol keys, all `any`. The string signature's `any` absorbs the shape, as below.
    if (indexInfos.length > 2) {
      const all = indexInfos.find((info) => stringKey(info.keyType));
      if (all === undefined) return null;
      if (nativeAnyEnabled() && (all.valueType.flags & ts.TypeFlags.Any) !== 0) return DYN;
      return mapType(all.valueType, ctx)?.kind === "jsval" ? pageMix() : null;
    }
    let v: IrType | null = null;
    for (const info of indexInfos) {
      if (!stringKey(info.keyType) && !(info.keyType.flags & ts.TypeFlags.Number)) return null;
      const iv = mapType(info.valueType, ctx);
      // A jsval-valued signature absorbs the shape: `Record<string,
      // JSONValue>` (a package's own JSON alias) and `Record<string, any>`
      // are one island object — the overflow map has no handle slot, and
      // island objects hold arbitrary engine values natively.
      if (iv?.kind === "jsval") return pageMix();
      if (!iv || !isSupportedIndexValue(iv)) return null;
      if (v !== null && !typeEquals(v, iv)) return null;
      v = iv;
    }
    indexValue = v!;
  }
  // A regex match result's `groups` (the lib's `{ [key: string]: string }` of RegExpExecArray / RegExpMatchArray)
  // is the match's own null-prototype object, shared with untyped code: a dyn value on the browser target.
  if (browserTarget() && indexValue?.kind === "string") {
    const gsym = widened.getSymbol();
    if (gsym !== undefined && checker.declarationsOf(gsym).some((d) =>
      ts.isTypeLiteralNode(d) && ts.isPropertySignature(d.parent) && ts.isIdentifier(d.parent.name) && d.parent.name.text === "groups" &&
      ctx.isStdlibFile(d.getSourceFile()))) return DYN;
  }
  // The HEADER-FAMILY canonicalization: an index-signature shape whose
  // slot carries a `string[]` arm (alongside string/number/undefined —
  // nothing else) is the http header world: @types/node's
  // IncomingHttpHeaders and OutgoingHttpHeaders both declare ~60 OPTIONAL
  // well-known members over a Dict slot, and every literal SPREAD of them
  // (`{ ...req.headers, host }`) inherits those phantom members — struct
  // slots they are not; they are well-known KEYS of the slot. All such
  // shapes intern as ONE pure index-signature record over the canonical
  // OUTGOING slot `number | string | string[] | undefined` (numbers join
  // type-level only — parsed header values are strings), provided every
  // declared member's type fits inside the slot. Identical shapes make
  // the proxy's forwarded-header build (`{ ...req.headers }` into an
  // outgoing literal) a plain copy instead of an arm-wise re-tag the
  // merge machinery cannot do.
  if (indexValue?.kind === "union") {
    const slotDef = ctx.unions.get(indexValue.unionId);
    const armOk = (a: IrType): boolean =>
      a.kind === "f64" || a.kind === "string" || a.kind === "undefinedT" ||
      (a.kind === "array" && a.elem.kind === "string");
    // A pure Dict<string[]> is the distinct-header shape, not a general
    // outgoing-header slot: retain its precise string[] | undefined value
    // so reads from a materialized headersDistinct/trailersDistinct record
    // can use array methods without an assertion.
    const distinctOnly = slotDef !== undefined &&
      checker.getPropertiesOfType(widened).length === 0 &&
      slotDef.arms.length === 2 &&
      slotDef.arms.some((a) => a.kind === "array" && a.elem.kind === "string") &&
      slotDef.arms.some((a) => a.kind === "undefinedT");
    // Header slots are Dict<…>: their value always carries `undefined`. A
    // total slot over the same arms (`Record<string, string | number |
    // readonly string[]>`, a message's arguments) is ordinary data: widening
    // it with undefined would make its own values unreadable as declared.
    if (
      slotDef !== undefined && !distinctOnly &&
      slotDef.arms.some((a) => a.kind === "undefinedT") &&
      slotDef.arms.some((a) => a.kind === "array" && a.elem.kind === "string") &&
      slotDef.arms.every(armOk)
    ) {
      const armsRaw = [F64, STRING, arrayOf(STRING), UNDEFINED_T];
      sortArms(armsRaw);
      const canonical: IrType = { kind: "union", unionId: ctx.unions.intern(armsRaw) };
      const fits = (t: IrType | null): boolean => {
        if (!t) return false;
        if (t.kind === "union") {
          const def = ctx.unions.get(t.unionId);
          return def !== undefined && def.arms.every(armOk);
        }
        return armOk(t);
      };
      if (checker.getPropertiesOfType(widened).every((p) => fits(mapType(checker.getTypeOfSymbol(p), ctx)))) {
        return { kind: "record", shapeId: shapes.intern([], false, canonical, []) };
      }
    }
  }
  // Provenance keeps LIB type worlds out — but a PURE string index
  // signature with no declared members is structurally Record<string, V>
  // wherever it is declared (the lib's Object.fromEntries return type
  // `{ [k: string]: T }` — a data shape, not an API surface). Members, if
  // any, still walk the per-member provenance below.
  const pureIndexShape = indexValue !== undefined && checker.getPropertiesOfType(widened).length === 0;
  // The ANONYMOUS empty object type (`var v: {}` — the checker's shared
  // `{}` intrinsic carries a declaration-less `__type` symbol, so
  // declaration provenance has nothing to inspect): structurally the empty
  // record. tsc admits ANY non-nullish assignment into a `{}` slot;
  // non-record values fence at their assignment site (the exact-shape
  // stance), records of other shapes at theirs — the declaration itself is
  // representable.
  const anonSym = widened.getSymbol();
  const anonymousEmpty =
    (anonSym === undefined || checker.declarationsOf(anonSym).length === 0) &&
    !widened.isIntersectionType() &&
    indexValue === undefined &&
    checker.getPropertiesOfType(widened).length === 0;
  if (!recordProvenanceOk(widened, ctx) && !pureIndexShape && !anonymousEmpty) return refinedTypeParameter(widened, ctx);
  // Checker-computed shapes (no user declaration) need two extra fences in
  // the member walk below; see the comments there.
  const computed = widened.isIntersectionType() || isMappedShape(widened);
  // Browser target: a utility type over a page object's type (`Pick<Instance, "exports" | "memory">` behind an alias of
  // the program's own, so the Pick alias rule above never sees it), where every member is declared by a declaration
  // file's interface or class that is itself a page value: the page object, whose members these are.
  if (computed && ctx.dynamic && browserTarget() && isMappedShape(widened)) {
    const props = checker.getPropertiesOfType(widened);
    const pageMember = (p: ts.Symbol): boolean => {
      const decls = checker.declarationsOf(p);
      return decls.length > 0 && decls.every((d) => {
        const owner = d.parent;
        if (!d.getSourceFile().isDeclarationFile || ctx.isExternalTypeFile(d.getSourceFile()) || owner === undefined) return false;
        if (!(ts.isInterfaceDeclaration(owner) || ts.isClassDeclaration(owner)) || owner.name === undefined || (owner.typeParameters?.length ?? 0) > 0) return false;
        const ownerSym = checker.getSymbolAtLocation(owner.name);
        return ownerSym !== undefined && mapType(checker.getDeclaredTypeOfSymbol(ownerSym), ctx)?.kind === "jsval";
      });
    };
    if (props.length > 0 && props.every(pageMember)) return JSVAL;
  }
  {
    // Type-only brand keys (`readonly [brand]?: true` keyed by an ambient
    // `declare const brand: unique symbol`) have no runtime key at all: no
    // code can read or write them, so they are not part of the shape.
    const literal = literalMemberOrder(widened, checker.getPropertiesOfType(widened).filter((property) => !isTypeOnlyBrandKey(property, checker)), checker);
    const props = literal.props;
    // Symbol-keyed records use the checked object's descriptor table. A
    // checker-internal __@ name is not a string field in a native struct.
    if (props.some((property) => property.name.startsWith("__@"))) return DYN;
    // A computed shape with NO members is not a real empty record: inside a
    // generic body `Partial<T>` resolves to no members at all (keyof T is
    // still unknown there) — interning `{}` would be silently wrong. The
    // degenerate empties (`Partial<{}>`, `Omit<C, keyof C>`) go with it.
    // An INDEX-SIGNATURE shape is exempt: `Record<string, T>` legitimately
    // has zero declared members — the signature is the shape.
    if (computed && props.length === 0 && !indexValue) return null;
    // A DECLARED empty object type — `{}` (spelled or the checker's shared
    // intrinsic), `interface Empty {}` — is tsc's TOP type over non-nullish
    // values: every number, string, record, array, function, or class
    // instance is assignable into the slot, so the exact-record stance
    // cannot hold it. It lowers like `unknown` (the dyn), the same rule
    // as `object` and the lib's `Object`: assignments convert at the site
    // (sources outside the checked-dynamic tree fence there, exactly as unknown does), reads
    // narrow back out through the same checked casts. The type INFERRED
    // from an empty object literal (`const o = {}`) stays the empty record
    // — it describes a value the program built, not an annotation that
    // admits everything — and computed empties (`Partial<T>` in a generic
    // body) returned null above. Empty shapes WITH an index signature
    // (`Record<string, T>`) are not empty: the signature is the shape.
    if (
      props.length === 0 &&
      indexValue === undefined &&
      checker.getCallSignatures(widened).length === 0 &&
      checker.getConstructSignatures(widened).length === 0 &&
      !(anonSym !== undefined && checker.declarationsOf(anonSym).some((d) => ts.isObjectLiteralExpression(d)))
    ) {
      return DYN;
    }
    const fields: { name: string; type: IrType }[] = [];
    // The fields' types in one batched request, then the per-type queries the mapping of each asks, pipelined: only the
    // checker's memo is filled, with the answers the loop's own queries would get.
    checker.prefetchTypesOfSymbols(props);
    checker.prefetchShapeQueries(props.flatMap((p) => { const t = checker.memoizedTypeOfSymbol(p); return t ? [t] : []; }));
    for (const p of props) {
      if ((p.flags & (ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) !== 0 && !(tsUntyped() && isDeclaredGetter(p, checker))) {
        // OBJECT-LITERAL get/set accessors (TS sources): the property has
        // no data slot — the shape carries reserved closure fields instead
        // (`%get:x` invoked per read, `%set:x` per write; see
        // accessorSlotProp in ir/ir.ts). Type-literal and interface
        // accessor MEMBERS map the same way so accessor records cross
        // annotated boundaries (`function f(p: { get x(): number })`) —
        // tsc lets a plain DATA property satisfy such a member, but the
        // exact-shape stance turns that into a loud shape-mismatch fence
        // at the literal, never a silent split. JS-file literals keep
        // their existing paths (the CJS export-table narrowing and the
        // checked-dynamic fallback), and .d.ts declarations stay out with
        // the rest of the lib's type worlds.
        const decls = checker.declarationsOf(p);
        const getDecl = decls.find((d) => ts.isGetAccessorDeclaration(d));
        const setDecl = decls.find((d) => ts.isSetAccessorDeclaration(d));
        const accessorOwned =
          decls.length > 0 &&
          decls.every(
            (d) =>
              (ts.isGetAccessorDeclaration(d) || ts.isSetAccessorDeclaration(d)) &&
              d.parent !== undefined &&
              (ts.isObjectLiteralExpression(d.parent) ||
                ts.isInterfaceDeclaration(d.parent) ||
                d.parent.kind === ts.SyntaxKind.TypeLiteral) &&
              !d.getSourceFile().isDeclarationFile &&
              !isJsSourceFile(d.getSourceFile()),
          );
        if (!accessorOwned || (!getDecl && !setDecl)) return null;
        // Symbol-keyed accessors have no foldable literal name to fill at
        // the literal — no slot to make.
        if (p.name.startsWith("__@")) return null;
        // An index-signature shape stores accessor NAMES nowhere the keyed
        // read/walk machinery can answer (the overflow would miss where
        // Node dispatches the getter) — those shapes stay unmapped.
        if (indexValue !== undefined) return null;
        let readT: IrType | null = null;
        if (getDecl) {
          readT = mapType(checker.getTypeOfSymbol(p), ctx);
          if (readT === null || readT.kind === "jsval") return null;
        }
        let writeT: IrType | null = null;
        if (setDecl) {
          const param = (setDecl as ts.SetAccessorDeclaration).parameters[0];
          if (!param) return null;
          writeT = mapType(checker.getTypeAtLocation(param), ctx);
          // A void/unit-typed write slot has no value form; DIVERGENT
          // getter/setter types stay out too (one property, one type —
          // the class-accessor stance).
          if (writeT === null || writeT.kind === "void" || writeT.kind === "jsval" || isUnitType(writeT)) return null;
          // Variant accessors (TS 5.1: `get m(): M` with `set m(v: M | null)`)
          // keep two closure slots, so the read and write types may differ.
        }
        if (readT !== null || getDecl) fields.push({ name: `%get:${p.name}`, type: funcOf([], readT ?? VOID) });
        if (writeT !== null) fields.push({ name: `%set:${p.name}`, type: funcOf([writeT], VOID) });
        continue;
      }
      // Computed shapes carry provenance per MEMBER: a utility type over a
      // lib interface (`Readonly<Date>`) is still the lib's type world, not
      // a data shape. Synthesized members (a literal-key Record's) have no
      // declarations and pass.
      if (
        computed && !modifierOverObjectLiteralShape(widened, ctx) &&
        checker.declarationsOf(p).some((d) => {
          const sf = d.getSourceFile();
          return sf.isDeclarationFile && !ctx.isExternalTypeFile(sf);
        })
      ) {
        return null;
      }
      const fieldTs = checker.getTypeOfSymbol(p);
      // GENERIC-callable members leave the shape (no single closure slot
      // can hold them — see isGenericCallableMemberType): the shape keeps
      // its data fields, and calls of the member monomorphize per call
      // site against the defining object literal's declaration.
      // Under experimentalTsUntyped the member is an untyped function.
      const genericMember = isGenericCallableMemberType(fieldTs, checker);
      if (genericMember && !tsUntyped()) continue;
      let pt = genericMember ? DYN : typeParamKeyedRecordMember(p, fieldTs, ctx) ?? mapPiece(fieldTs, ctx);
      // tsgo PANICS computing `readonly []` through the symbol-type query
      // (the TupleType conversion — the facade's panic fence answers
      // `any`), which would absorb the whole shape into the dynamic tier.
      // The declaration pins the truth syntactically: a property whose
      // initializer is an EMPTY array literal inside a const assertion IS
      // the empty tuple — map it exactly as the tuple branch does (the
      // unit-element array; see the `[] as const` rule there).
      if ((pt === null || pt.kind === "jsval") && (fieldTs.flags & ts.TypeFlags.Any) !== 0 && constAssertedEmptyArrayProp(p, ctx)) {
        pt = arrayOf(unitOnlyUnion(ctx.unions));
      }
      if (pt === null && !ctx.dynamic && (fieldTs.flags & ts.TypeFlags.Any) !== 0) pt = DYN;
      // Unit-only FIELDS (`{ msg?: undefined }` — the discriminated-union
      // absent-field idiom — and `{ p: undefined }` spellings): the
      // unit-only union. The runtime value is the interned unit, JSON
      // omits the undefined arm exactly like an omitted optional.
      if (pt?.kind === "void" && isUnitOnlyTsType(fieldTs, ctx.resolveTypeParam)) pt = unitOnlyUnion(ctx.unions);
      // dyn FIELDS map now (`{ v: unknown }`, `[string, unknown]` tuples):
      // the slot carries a dyn value exactly like an `unknown`-valued
      // overflow entry — same RC adapters, same dynFrom conversion on the
      // way in, same checked casts on the way out. (JSON.stringify of a
      // dyn-field-bearing shape keeps its fence: jsonSafe stays false.)
      if ((!pt || pt.kind === "void") && process.env.SCRIPTC_DEBUG_FIELDNULL && (process.env.SCRIPTC_DEBUG_FIELDNULL === "*" || checker.typeToString(widened).startsWith(process.env.SCRIPTC_DEBUG_FIELDNULL))) {
        console.error(`FIELDNULL ${checker.typeToString(widened).slice(0, 50)} .${p.name}: ${checker.typeToString(fieldTs).slice(0, 80)} -> ${JSON.stringify(pt)}`);
      }
      if (!pt || pt.kind === "void") return null;
      // A DATA property spelled like a reserved accessor slot (`{ "%get:x":
      // v }` — a string-literal key): mapping it would collide with the
      // accessor dispatch, so the shape stays unmapped.
      if (accessorSlotProp(p.name) !== null) return null;
      // Keep ambient abort handles in a native record slot under --dynamic:
      // an options record with `signal?: AbortSignal` must not turn its
      // unrelated static fields into island properties. Browser target: a
      // page value (a GPU handle, a DOM node, an untyped slot) is an opaque
      // slot of the native record, so its compiled members stay compiled.
      // Elsewhere, other bare jsval fields absorb the record into one island
      // object.
      if (pt.kind === "jsval" && !(ctx.dynamic && (browserTarget() || isAmbientAbortHandleType(fieldTs, ctx)))) return JSVAL;
      pt = ctx.heldMember?.(p, namespaceSlot(pt)) ?? namespaceSlot(pt);
      fields.push({ name: p.name, type: pt });
      // A string field declared as a union of string literals (the closed set a discriminant or mode field holds).
      if (pt.kind === "string" && ((fieldTs.flags & ts.TypeFlags.StringLiteral) !== 0
        || ((fieldTs.flags & ts.TypeFlags.Union) !== 0 && ts.constituentTypes(fieldTs).length > 0 && ts.constituentTypes(fieldTs).every((c: ts.Type) => (c.flags & ts.TypeFlags.StringLiteral) !== 0)))) {
        let closed = closedStringFieldsOf.get(fields) as Set<string> | undefined;
        if (!closed) closedStringFieldsOf.set(fields, (closed = new Set()));
        closed.add(p.name);
      }
    }
    // interfaceClassArms: slots for the optional fields of wider types this
    // record stands in for (see TypeMapperCtx.extraRecordFields). An extra
    // whose type does not map is left out; a write to it keeps its fence.
    const own = fields.length;
    for (const extra of ctx.extraRecordFields?.(widened) ?? []) {
      if (fields.some((f) => f.name === extra.name)) continue;
      const et = mapType(extra.type, ctx);
      if (!et || et.kind === "void") continue;
      fields.push({ name: extra.name, type: et });
    }
    if (fields.length > own) ctx.noteGainedLayout?.(recordLayoutKey(fields));
    // getPropertiesOfType yields DECLARATION order (interface/alias/literal
    // source order) — captured before the canonical sort so Object.keys/
    // entries/values can emit it (SEMANTICS.md 36). Two rules compose:
    // accessor slots stay out like every '%'-field (key-order surfaces
    // over accessor-carrying shapes fence by name at their lowerings),
    // and JS's own-key order applies — integer-like keys (canonical array
    // indices, from folded numeric computed keys and quoted numeric keys)
    // enumerate FIRST ascending, then string keys in insertion order
    // (OrdinaryOwnPropertyKeys) — Object.keys/JSON/inspect all read it.
    const declaredOrder = esOwnKeyOrder(fields.filter((f) => accessorSlotProp(f.name) === null).map((f) => f.name));
    if (literal.site !== undefined) declaredOrderSites.set(declaredOrder, literal.site);
    if (declaredOrder.length < fields.length) {
      const keys = fields.map((f) => accessorSlotProp(f.name)?.prop ?? f.name);
      accessorOrders.set(declaredOrder, esOwnKeyOrder([...new Set(keys)]));
    }
    fields.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    // A `Record` over a union of literal keys claims no key order: its members follow the key union, an order no
    // program wrote, and the values of the type take the order of the literal or code that built them.
    // `{ [key]: id, note: "n" }`: a literal with a key known at run time is a dictionary. Its other properties are entries
    // of it too, when they have the dictionary's value type, and keep their place among the keys.
    if (indexValue && fields.length > 0 && fields.every((f) => typeEquals(f.type, indexValue!)) && runtimeKeyedLiteral(widened, ctx)) return { fields: [], indexValue };
    if (stdlibRecordAliasArgs(widened, ctx) !== null) return { fields, ...(indexValue ? { indexValue } : {}) };
    return { fields, ...(indexValue ? { indexValue } : {}), declaredOrder };
  }
}

/* ── Component-fence classification (SC2009) ───────────────────────────────
 * badType's post-hoc classifiers: given a type mapType REJECTED, decide
 * whether the failure lives in a COMPONENT of an otherwise supported shape
 * — and if so, name it. Pure description: these run only on the failure
 * path (the build already carries a diagnostic for the site), mirror
 * mapType's own rules, and never change what maps. Probing through mapType
 * here is safe for the same reason badType's dynamic probe is: anything
 * interned on the way belongs to a build that is not emitted. */

/** The recognized stdlib containers and the slot name each type-argument
 * position plays in their messages. */
const STDLIB_CONTAINERS: Record<string, { role: (i: number) => string }> = {
  Map: { role: (i) => (i === 0 ? "key" : "value") },
  ReadonlyMap: { role: (i) => (i === 0 ? "key" : "value") },
  Set: { role: () => "element" },
  ReadonlySet: { role: () => "element" },
  Promise: { role: () => "value" },
  Generator: { role: (i) => ["yield", "return", "next"][i] ?? "channel" },
  AsyncGenerator: { role: (i) => ["yield", "return", "next"][i] ?? "channel" },
};

/** The `string | object`-family collapse domain (mapTypeInner's union
 * rule): arms the checked-dynamic representation holds FAITHFULLY, so a
 * union carrying a dyn arm beside only these maps to DYN wholesale.
 * Scalars and units are the checked-dynamic tree's own kinds (value-exact ===/typeof);
 * records and arrays qualify exactly when the dynFrom conversion can
 * build them (canConvertToDyn — JSON-safe data plus bytes-bearing
 * composites), entering as dyn data under the documented deep-copy
 * stance. Everything else — class instances, Maps/Sets, functions
 * (closure identity and `x === String` narrowing live in the typed union
 * machinery), promises, regexes, generators, handles, nested unions —
 * would DEGRADE (identity, methods, dispatch) riding dyn, so those arms
 * keep their existing homes and fences. */
function dynSubsumableUnionArm(arm: IrType, ctx: TypeMapperCtx): boolean {
  switch (arm.kind) {
    case "dyn":
    case "f64":
    case "string":
    case "bool":
    case "undefinedT":
    case "nullT":
      return true;
    // Native dyn: a bigint is a boxed i64 in the slot (typeof "bigint", ===, switch dispatch exact).
    case "bigint":
      return nativeDyn();
    case "record":
    case "array":
      return canConvertToDyn(arm, (id) => ctx.shapes.get(id), (id) => ctx.unions.get(id));
    // Native object model: a class instance held in a dyn slot IS the instance (identity, methods, dispatch and
    // instanceof all survive), so a class arm, or a union of class arms an interface maps to, rides the collapse
    // exactly (`key: Renderable | object`).
    case "object":
      return nativeDyn();
    // Native object model: a typed array in a dyn slot is its view over module memory (storage shared, kind kept),
    // and a whole-buffer u8 value stays the raw ArrayBuffer, so `ArrayBufferView | ArrayBuffer` (BufferSource,
    // WebGPU's GPUAllowSharedBufferSource) rides the collapse exactly.
    case "bytes":
      return nativeDyn();
    case "union":
      return nativeDyn() && (ctx.unions.get(arm.unionId)?.arms ?? []).every((a) => a.kind === "object" || isUnitType(a) || dynSubsumableUnionArm(a, ctx));
    default:
      return false;
  }
}

/** Arm kinds with no home in a compiled union (mapTypeInner's union rule):
 * no runtime narrowing test exists against sibling data arms. */
function armHasUnionHome(arm: IrType, siblingCount: number): boolean {
  switch (arm.kind) {
    case "void":
    case "union":
    case "regex":
    case "generator":
    case "dyn":
      return false;
    // Containers map only beside unit siblings; data siblings have no
    // supported runtime narrowing test against them.
    case "date":
      if (!browserTarget()) return false;
      return siblingCount === 0;
    case "map":
    case "set":
    case "promise":
      return siblingCount === 0;
    default:
      return true;
  }
}

/** When an unmapped type is a SUPPORTED container/composite whose failure
 * lives in a component, answer a message tail naming the component (the
 * SC2009 story); null when the shape itself is the blocker (the caller
 * falls through to the other fences). Stdlib container heads (Map, Set,
 * Promise, generators) ALWAYS answer — their shapes have lowerings, so a
 * later "no lowering" claim about them would be false. */
export function describeComponentBlocker(widened: ts.Type, ctx: TypeMapperCtx): string | null {
  const { checker } = ctx;
  const text = (t: ts.Type): string => checker.typeToString(t);

  // Stdlib container references (provenance, not the name — a user's own
  // `interface Map` is a record shape and keeps the record stories).
  const psym = widened.getSymbol();
  const container =
    psym !== undefined &&
    Object.prototype.hasOwnProperty.call(STDLIB_CONTAINERS, psym.name) &&
    checker.declarationsOf(psym).some(
      (d) => ts.isInterfaceDeclaration(d) && ctx.isStdlibFile(d.getSourceFile()),
    )
      ? psym.name
      : undefined;
  if (container !== undefined) {
    const spec = STDLIB_CONTAINERS[container]!;
    const args = checker.getTypeArguments(widened as ts.TypeReference);
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!;
      const role = spec.role(i);
      const mapped = mapType(arg, ctx);
      if (!mapped) {
        return `the ${container} shape is supported, but its ${role} type '${text(arg)}' does not compile`;
      }
      if ((container === "Map" || container === "ReadonlyMap") && i === 0 && !isSupportedMapKey(mapped, mapped.kind === "union" ? ctx.unions.get(mapped.unionId)?.arms : undefined)) {
        return `the ${container} shape is supported, but '${text(arg)}' is outside its supported key domain (numbers, strings, booleans, bigints, identity references, or supported unions)`;
      }
      if ((container === "Map" || container === "ReadonlyMap") && i === 1 && !isSupportedMapValue(mapped)) {
        return `the ${container} shape is supported, but '${text(arg)}' values have no Map slot yet`;
      }
      if ((container === "Set" || container === "ReadonlySet") && !isSupportedSetElem(mapped, mapped.kind === "union" ? ctx.unions.get(mapped.unionId)?.arms : undefined)) {
        return `the ${container} shape is supported, but '${text(arg)}' is outside its supported element domain (numbers, strings, booleans, bigints, identity references, or supported unions)`;
      }
    }
    // Every argument passed the per-slot checks and the type still failed:
    // a composition rule the slots alone don't show (a generator's channel
    // interplay, a promise wrapper rule). Still the container's story.
    return `the ${container} shape is supported, but this instantiation's type arguments are outside the supported set`;
  }

  // Arrays: the element is the failure by construction (a mappable element
  // makes the array map).
  if (checker.isArrayType(widened)) {
    const elemTs = checker.getTypeArguments(widened as ts.TypeReference)[0];
    if (elemTs === undefined) return null;
    const elem = mapType(elemTs, ctx);
    if (!elem) {
      return `the array shape is supported, but its element type '${text(elemTs)}' does not compile`;
    }
    return `the array shape is supported, but '${text(elemTs)}' elements have no array representation yet`;
  }

  // Tuples: name the first element whose type does not map. Optional/rest
  // tuples in static builds are dynamic-representable and never get here
  // (badType's dynamic probe speaks first).
  if (checker.isTupleType(widened)) {
    for (const arg of checker.getTypeArguments(widened as ts.TypeReference)) {
      const et = mapType(arg, ctx);
      if (et?.kind === "void" && isUnitOnlyTsType(arg, ctx.resolveTypeParam)) continue;
      if (!et || et.kind === "void") {
        return `the tuple shape is supported, but its element type '${text(arg)}' does not compile`;
      }
    }
    return null;
  }

  // Unions: name the first arm that does not compile, or the first mapped
  // arm kind with no union home. Unions have no symbol, so a null answer
  // falls through to the residual fence, never to a false lib claim.
  if (widened.isUnionType()) {
    const parts = ts.constituentTypes(widened);
    const UNIT = ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Null;
    const dataArms = parts.filter((p) => (p.flags & UNIT) === 0);
    // A union carrying an 'object'/'unknown'-flavored arm rides the
    // checked-dynamic representation WHOLESALE when every sibling is
    // dyn-subsumable (mapTypeInner's collapse) — so when such a union
    // still failed, the story is the sibling that CANNOT ride the
    // collapse, never the dyn arm itself.
    const mappedArms = dataArms.map((p) => ({ p, mapped: mapType(p, ctx) }));
    if (mappedArms.some(({ mapped }) => mapped?.kind === "dyn")) {
      const blocker = mappedArms.find(
        ({ mapped }) => mapped !== null && !dynSubsumableUnionArm(mapped, ctx),
      );
      if (blocker) {
        return `the union shape is supported, and unions in the 'string | object' family ride the checked-dynamic representation wholesale, but '${text(blocker.p)}' arms have a typed representation whose semantics (identity, methods, dispatch) do not survive that collapse`;
      }
      // Every sibling subsumable and the union STILL failed: the
      // recursive-placeholder fence (a degenerate spelling) — no per-arm
      // story is true, so the residual fence speaks.
      return null;
    }
    for (const { p: part, mapped } of mappedArms) {
      if (!mapped) {
        return `the union shape is supported, but its arm '${text(part)}' does not compile`;
      }
      if (!armHasUnionHome(mapped, dataArms.length - 1)) {
        return `the union shape is supported, but '${text(part)}' arms have no home in a compiled union yet (no runtime narrowing test exists against sibling arms)`;
      }
    }
    return null;
  }

  // Single-signature, non-generic function types: a parameter type or the
  // return type carries the failure. Typed rest parameters use their array
  // type here like any other completed ABI slot. (Generic and
  // overloaded signatures have their own fences — SC2005/SC2007 — and
  // badType runs those first.)
  const callSigs = checker.getCallSignatures(widened);
  if (callSigs.length === 1) {
    const sig = callSigs[0]!;
    if (sig.getTypeParameters().length > 0) return null;
    const sigDecl = checker.signatureDeclaration(sig);
    if (
      sigDecl !== undefined &&
      ts.isFunctionLike(sigDecl) &&
      (sigDecl.parameters.length !== sig.getParameters().length ||
        bodyReadsArguments(sigDecl))
    ) {
      return `the function shape is supported, but its signature is variadic ('arguments'-reading), and a compiled signature is fixed-arity`;
    }
    for (const p of sig.getParameters()) {
      const pTs = checker.getTypeOfSymbol(p);
      if (!mapType(pTs, ctx)) {
        return `the function shape is supported, but its parameter '${p.name}' has type '${text(pTs)}', which does not compile`;
      }
    }
    const retTs = checker.getReturnTypeOfSignature(sig);
    if ((retTs.flags & ts.TypeFlags.Never) === 0 && !mapType(retTs, ctx)) {
      return `the function shape is supported, but its return type '${text(retTs)}' does not compile`;
    }
    return null;
  }

  return null;
}

/** An overloaded METHOD signature in project source (`setBindGroup(i, g, offsets?)` beside `setBindGroup(i, g, data, start, len)`):
 * at run time it is ONE function, so its value type is the merge of its overloads, each position the union of the
 * types the overloads give it (undefined-armed where an overload omits it or makes it optional) and the one return
 * type they all share. Calls still typecheck against the chosen overload; the callee sees exactly the arguments
 * passed, as in JS. Null (the member stays unmapped, loudly) for generic or rest overloads, differing returns, or a
 * position union with no compiled home. */
function mergedOverloadMethod(sigs: readonly ts.Signature[], ctx: TypeMapperCtx): IrType | null {
  const { checker } = ctx;
  const perSig: { params: { type: IrType; optional: boolean }[]; ret: IrType }[] = [];
  for (const sig of sigs) {
    if (sig.getTypeParameters().length) return null;
    const decl = checker.signatureDeclaration(sig);
    if (decl === undefined || decl.kind !== ts.SyntaxKind.MethodSignature || !ts.isFunctionLike(decl) || decl.getSourceFile().isDeclarationFile || isJsSourceFile(decl.getSourceFile())) return null;
    const params: { type: IrType; optional: boolean }[] = [];
    for (const p of decl.parameters ?? []) {
      if (p.dotDotDotToken) return null;
      const sym = p.name ? checker.getSymbolAtLocation(p.name) : undefined;
      const t = sym ? mapType(checker.getTypeOfSymbol(sym), ctx) : null;
      if (!t || t.kind === "void") return null;
      params.push({ type: t, optional: p.questionToken !== undefined || p.initializer !== undefined });
    }
    const retT = checker.getReturnTypeOfSignature(sig);
    const ret = retT.flags & ts.TypeFlags.Never ? VOID : mapType(retT, ctx);
    if (!ret) return null;
    perSig.push({ params, ret });
  }
  const ret = perSig[0]!.ret;
  if (!perSig.every((s) => typeEquals(s.ret, ret))) return null;
  const width = Math.max(...perSig.map((s) => s.params.length));
  const params: IrType[] = [];
  for (let i = 0; i < width; i++) {
    const arms = new Map<string, IrType>();
    const add = (t: IrType) => {
      for (const arm of t.kind === "union" ? ctx.unions.get(t.unionId)?.arms ?? [t] : [t]) arms.set(typeKey(arm), arm);
    };
    for (const s of perSig) {
      const at = s.params[i];
      if (at === undefined || at.optional) add(UNDEFINED_T);
      if (at !== undefined) add(at.type);
    }
    const list = sortArms([...arms.values()]);
    if (list.length === 1) { params.push(list[0]!); continue; }
    const data = list.filter((a) => !isUnitType(a));
    // A page value holds its own undefined and null.
    if (data.length === 1 && data[0]!.kind === "jsval") { params.push(JSVAL); continue; }
    if (tsUntyped() && data.some((a) => a.kind === "jsval")) { params.push(DYN); continue; }
    if (data.some((a) => !armHasUnionHome(a, data.length - 1)) || !unionContainerArmsOk(list)) return null;
    params.push({ kind: "union", unionId: ctx.unions.intern(list) });
  }
  return funcOf(params, ret);
}

/** The record-member arm of the component fence: a USER record shape
 * blocked by ONE member's type. Runs AFTER badType's stdlib/npm/index-
 * signature routing, so what reaches it is a plain data shape; a null
 * answer (no member pinpointed — provenance fences, accessor rules, shape
 * knots) keeps the residual SC2001 story. */
export function describeRecordMemberBlocker(widened: ts.Type, ctx: TypeMapperCtx): string | null {
  const { checker } = ctx;
  if ((widened.flags & ts.TypeFlags.Object) === 0) return null;
  if (checker.getCallSignatures(widened).length > 0) return null;
  if (checker.getConstructSignatures(widened).length > 0) return null;
  if (checker.isTupleType(widened) || checker.isArrayLikeType(widened)) return null;
  if (checker.getIndexInfosOfType(widened).length > 0) return null;
  const widenedSym = widened.getSymbol();
  if (widenedSym !== undefined && (widenedSym.flags & ts.SymbolFlags.Enum) !== 0) return null;
  const computed = isMappedShape(widened);
  for (const p of checker.getPropertiesOfType(widened)) {
    // Accessor members and symbol-keyed members have their own multi-shaped
    // rules (mapRecordTypeInner) — no single-member claim is honest there.
    if ((p.flags & (ts.SymbolFlags.GetAccessor | ts.SymbolFlags.SetAccessor)) !== 0) continue;
    if (p.name.startsWith("__@")) continue;
    // Computed shapes over LIBRARY members (`Readonly<Date>`): the record
    // fence there is per-member PROVENANCE (mapRecordTypeInner's rule), not
    // any one member's type — that story stays with the residual fence.
    if (
      computed &&
      checker.declarationsOf(p).some((d) => {
        const sf = d.getSourceFile();
        return sf.isDeclarationFile && !ctx.isExternalTypeFile(sf);
      })
    ) {
      return null;
    }
    const fieldTs = checker.getTypeOfSymbol(p);
    if (isGenericCallableMemberType(fieldTs, checker)) continue;
    let pt = mapType(fieldTs, ctx);
    if (pt?.kind === "void" && isUnitOnlyTsType(fieldTs, ctx.resolveTypeParam)) pt = unitOnlyUnion(ctx.unions);
    if (!pt || pt.kind === "void") {
      // The path down to the innermost part that does not map: a large interface's member types nest (a method's
      // descriptor's member's element), and the member's own type alone rarely names the culprit.
      const path = traceUnmapped(fieldTs, ctx, 0, new Set());
      if (process.env.SCRIPTC_DEBUG_BLOCKER) console.error(`BLOCKER ${checker.typeToString(widened).slice(0, 60)} .${p.name} -> ${path}`);
      return `the record shape is supported, but its member '${p.name}' has type '${checker.typeToString(fieldTs)}', which does not compile (${path.length > 400 ? path.slice(0, 400) + "…" : path})`;
    }
  }
  return null;
}

/** Debug only (SCRIPTC_DEBUG_BLOCKER): the path from an unmapped type down
 * to the innermost part that does not map. */
function traceUnmapped(t: ts.Type, ctx: TypeMapperCtx, depth: number, seen: Set<ts.Type>): string {
  const { checker } = ctx;
  const name = checker.typeToString(t).slice(0, 70);
  if (depth > 12 || seen.has(t)) return `${name} (cycle)`;
  seen.add(t);
  const parts: Array<[string, ts.Type]> = [];
  if (t.isUnionType()) for (const arm of ts.constituentTypes(t)) parts.push(["|", arm]);
  // Arrays and tuples: the elements, not the Array interface's methods.
  if (!t.isUnionType() && (checker.isArrayType(t) || checker.isTupleType(t))) {
    for (const [i, elem] of checker.getTypeArguments(t as ts.TypeReference).entries()) parts.push([`[${i}]`, elem]);
    for (const [label, part] of parts) {
      let mapped: IrType | null = null;
      try { mapped = mapType(part, ctx); } catch { mapped = null; }
      if (!mapped || mapped.kind === "void") return `${name} ${label} ${traceUnmapped(part, ctx, depth + 1, seen)}`;
    }
    return `${name} [leaf]`;
  }
  for (const sig of checker.getCallSignatures(t)) {
    for (const param of sig.getParameters()) parts.push([`(${param.name})`, checker.getTypeOfSymbol(param)]);
    parts.push(["=>", checker.getReturnTypeOfSignature(sig)]);
  }
  if (!t.isUnionType() && checker.getCallSignatures(t).length === 0 && (t.flags & ts.TypeFlags.Object) !== 0) {
    for (const p of checker.getPropertiesOfType(t)) {
      if (p.name.startsWith("__@")) continue;
      parts.push([`.${p.name}`, checker.getTypeOfSymbol(p)]);
    }
  }
  for (const [label, part] of parts) {
    if (seen.has(part) || (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)) !== 0) continue;
    let mapped: IrType | null = null;
    try { mapped = mapType(part, ctx); } catch { mapped = null; }
    if (!mapped || mapped.kind === "void" && label !== "=>") return `${name} ${label} ${traceUnmapped(part, ctx, depth + 1, seen)}`;
  }
  return `${name} [leaf]`;
}

/** `ArrayLike<number>`: a union of number[] and every typed-array kind. */
export function numericArrayLikeType(unions: UnionRegistry): IrType {
  const arms: IrType[] = [arrayOf(F64), ...(["u8", "u8c", "i8", "u16", "i16", "u32", "i32", "f32", "f64"] as const).map((elem) => bytesOf(elem))];
  sortArms(arms);
  return { kind: "union", unionId: unions.intern(arms) };
}

/** `ArrayBufferView`: a union of every typed-array kind. */
export function typedArrayViewType(unions: UnionRegistry): IrType {
  const arms: IrType[] = (["u8", "u8c", "i8", "u16", "i16", "u32", "i32", "f32", "f64"] as const).map((elem) => bytesOf(elem));
  sortArms(arms);
  return { kind: "union", unionId: unions.intern(arms) };
}
