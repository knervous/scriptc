// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { InternalCompilerError } from "../../errors.js";
import { BOOL, F64, STRING, isUnitType, shapeHasAccessorSlots, typeEquals, typeKey } from "../../ir/ir.js";
import type { IrExpr, IrFunction, IrRecordShape, IrStmt, IrType, IrUnionDef, SrcLoc } from "../../ir/ir.js";
import type { WidthLift } from "./width-lift.js";
import { discriminantField, discriminantOwners } from "../union-discriminants.js";
import type { SharedUnionTags } from "../type-mapper.js";

type Literal = string | number | boolean;

export interface UnionRetagRoute {
  tag: number;
  lift: WidthLift;
  values: Literal[];
}

export type UnionRetagArm =
  | { kind: "trap" }
  /** A record arm whose own tag picks the target arm (recordUnionWrapHelper). */
  | { kind: "tagged" }
  | { kind: "direct"; route: UnionRetagRoute }
  | { kind: "discriminant"; field: string; fieldType: IrType; routes: UnionRetagRoute[] }
  /** A class arm whose instances may be any of several destination subclasses (an arm keeps the ancestor only, so a
   * union of `SceneNodeObject` carries meshes and lights alike): each destination by its runtime class, else the trap. */
  | { kind: "classes"; routes: { tag: number; className: string }[] };

export interface RecordUnionWrapPlan {
  field: string;
  fieldType: IrType;
  routes: UnionRetagRoute[];
  /** Where a record with any other tag goes; without it the tags are all there are. */
  other?: { tag: number; lift: WidthLift };
}

/** Recursive variants can retain distinct ids for the same field layout.
 * An independently inferred record may intern to either id, so that id
 * alone cannot select its semantic destination when wrapping into a union. */
export function planRecordUnionWrap(
  source: IrRecordShape,
  to: IrUnionDef,
  shapeOf: (id: string) => IrRecordShape | undefined,
): RecordUnionWrapPlan | null {
  const discriminant = to.discriminant;
  if (!discriminant || source.tuple || source.indexValue || shapeHasAccessorSlots(source)) return null;
  const fieldType = discriminantField(source, discriminant.field);
  if (!fieldType) return null;
  const routes: UnionRetagRoute[] = [];
  for (let tag = 0; tag < to.arms.length; tag++) {
    const arm = to.arms[tag]!;
    if (arm.kind !== "record") continue;
    const target = shapeOf(arm.shapeId);
    if (!target || target.tuple || target.indexValue || target.fields.length !== source.fields.length) continue;
    let same = true;
    for (let i = 0; i < source.fields.length; i++) {
      const a = source.fields[i]!, b = target.fields[i]!;
      if (a.name !== b.name || !typeEquals(a.type, b.type)) { same = false; break; }
    }
    if (!same) continue;
    const entry = discriminant.cases.find((candidate) => candidate.tag === tag);
    if (!entry) return null;
    routes.push({ tag, lift: { how: arm.shapeId === source.id ? "copy" : "width" }, values: entry.values });
  }
  if (routes.length < 2 || discriminantOwners(to, shapeOf) === null) return null;
  return { field: discriminant.field, fieldType, routes };
}

/** A record that several arms of a discriminated union can take (`{ kind, scale }` beside `{ kind, id?, scale }` and
 * `{ kind, id?, scale, school? }`): its own tag field names the arm, read when the value is converted. `fits` has the
 * arms it converts into, with each conversion. */
export function planFittingUnionWrap(
  source: IrRecordShape,
  to: IrUnionDef,
  shapeOf: (id: string) => IrRecordShape | undefined,
  fits: readonly { tag: number; lift: WidthLift }[],
): RecordUnionWrapPlan | null {
  const discriminant = to.discriminant;
  if (!discriminant || source.tuple || source.indexValue || shapeHasAccessorSlots(source)) return null;
  const fieldType = discriminantField(source, discriminant.field);
  if (!fieldType || discriminantOwners(to, shapeOf) === null) return null;
  const routes: UnionRetagRoute[] = [];
  for (const { tag, lift } of fits) {
    const values = discriminant.cases.find((entry) => entry.tag === tag)?.values;
    const arm = to.arms[tag];
    if (!values || arm?.kind !== "record" || !typeEquals(discriminantField(shapeOf(arm.shapeId), discriminant.field) ?? arm, fieldType)) return null;
    routes.push({ tag, lift, values });
  }
  return routes.length === 0 ? null : { field: discriminant.field, fieldType, routes };
}

/** planFittingUnionWrap for a union whose members have several layouts (SharedUnionTags): each literal takes the arm of
 * its member that is the record's own layout, else the first one the record converts into. */
export function planSharedUnionWrap(
  source: IrRecordShape,
  to: IrUnionDef,
  shapeOf: (id: string) => IrRecordShape | undefined,
  fits: readonly { tag: number; lift: WidthLift }[],
  shared: SharedUnionTags,
): RecordUnionWrapPlan | null {
  if (source.tuple || source.indexValue || shapeHasAccessorSlots(source)) return null;
  const fieldType = discriminantField(source, shared.field);
  if (!fieldType) return null;
  const routes: UnionRetagRoute[] = [];
  for (const [key, owners] of shared.arms) {
    const own = owners.flatMap((owner) => fits.filter((fit) => typeEquals(to.arms[fit.tag]!, owner)));
    const fit = own.find((candidate) => candidate.lift.how === "copy") ?? own[0];
    if (!fit) continue;
    const arm = to.arms[fit.tag]!;
    if (arm.kind !== "record" || !typeEquals(discriminantField(shapeOf(arm.shapeId), shared.field) ?? arm, fieldType)) return null;
    const value = JSON.parse(key) as Literal;
    const route = routes.find((candidate) => candidate.tag === fit.tag);
    if (route) route.values.push(value);
    else routes.push({ tag: fit.tag, lift: fit.lift, values: [value] });
  }
  if (routes.length === 0) return null;
  // The same union can be an interface's (`{ type: string }`), where the tag is any text: its own layout, else the arm that
  // keeps most of its fields.
  const kept = ({ tag }: { tag: number }): number => {
    const arm = to.arms[tag]!, fields = arm.kind === "record" ? shapeOf(arm.shapeId)?.fields ?? [] : [];
    return fields.filter((field) => source.fields.some((own) => own.name === field.name)).length;
  };
  const other = fits.find((fit) => fit.lift.how === "copy") ?? fits.reduce((best, fit) => kept(fit) > kept(best) ? fit : best);
  return { field: shared.field, fieldType, routes, other: { tag: other.tag, lift: other.lift } };
}

/** Pure conversion planning. A source storage tag need not denote just
 * one semantic variant: refinements can coalesce recursive record layouts.
 * When both unions name the same discriminant, its values select target
 * tags, and every selected payload conversion must independently validate.
 * Planning never interns a helper or caches a recursive assumption. */
export function planUnionRetag(
  from: IrUnionDef,
  to: IrUnionDef,
  shapeOf: (id: string) => IrRecordShape | undefined,
  widthLift: (src: IrType, dst: IrType) => WidthLift | null,
  trappable?: ReadonlySet<number>,
  subclassArms?: (src: IrType) => { tag: number; className: string }[],
  sameTags = false,
): UnionRetagArm[] | null {
  const result: UnionRetagArm[] = [];
  const target: IrType = { kind: "union", unionId: to.id };
  const discriminant = from.discriminant;
  const useDiscriminant = discriminant !== undefined && discriminant.field === to.discriminant?.field;
  const owners = useDiscriminant ? discriminantOwners(to, shapeOf) : null;
  if (useDiscriminant && (owners === null || discriminantOwners(from, shapeOf) === null)) return null;
  // Large unions otherwise compare every source arm with every destination.
  // Keys narrow the search; exact ABI equality still resolves collisions.
  // Keep small conversions allocation-light and rebuild for each registry view.
  const indexed = from.arms.length >= 4 && to.arms.length >= 8;
  const identities = new Map<string, number[]>();
  if (indexed) to.arms.forEach((arm, tag) => {
    const key = typeKey(arm);
    const tags = identities.get(key);
    if (tags) tags.push(tag);
    else identities.set(key, [tag]);
  });
  for (let tag = 0; tag < from.arms.length; tag++) {
    const source = from.arms[tag]!;
    const identity = indexed
      ? identities.get(typeKey(source))?.find((candidate) => typeEquals(to.arms[candidate]!, source)) ?? -1
      : to.arms.findIndex((arm) => typeEquals(arm, source));
    if (isUnitType(source)) {
      result.push(identity < 0 ? { kind: "trap" } : {
        kind: "direct", route: { tag: identity, lift: { how: "copy" }, values: [] },
      });
      continue;
    }
    // A class arm the destination has only subclasses of: the checker may prove the arm itself absent (an `in` test
    // that its declared type fails), but its instances can be those subclasses; the runtime class picks the arm.
    const subclasses = identity < 0 && source.kind === "object" ? subclassArms?.(source) ?? [] : [];
    if (subclasses.length > (trappable?.has(tag) ? 0 : 1)) {
      result.push({ kind: "classes", routes: subclasses });
      continue;
    }
    // A checker-proven absent arm retains any exact representation, as
    // before. Otherwise the narrowing path needs no structural conversion.
    if (identity < 0 && trappable?.has(tag)) {
      result.push({ kind: "trap" });
      continue;
    }
    if (useDiscriminant && discriminant && owners && source.kind === "record") {
      const entry = discriminant.cases.find((candidate) => candidate.tag === tag);
      const fieldType = discriminantField(shapeOf(source.shapeId), discriminant.field);
      if (!entry || !fieldType) return null;
      const routes: UnionRetagRoute[] = [];
      for (const value of entry.values) {
        // Narrowing can remove semantic cases without changing a storage
        // arm. Retain that exact representation for omitted literals, while
        // explicit owners still select their own payload layouts.
        const destination = owners.get(JSON.stringify(value)) ?? (identity >= 0 ? identity : undefined);
        if (destination === undefined) return null;
        const existing = routes.find((route) => route.tag === destination);
        if (existing) {
          if (!existing.values.includes(value)) existing.values.push(value);
          continue;
        }
        const lift = widthLift(source, to.arms[destination]!);
        if (lift === null) return null;
        routes.push({ tag: destination, lift, values: [value] });
      }
      if (routes.length === 1) result.push({ kind: "direct", route: routes[0]! });
      else result.push({ kind: "discriminant", field: discriminant.field, fieldType, routes });
      continue;
    }
    // A source that is not tagged as the target is can hold, in one layout, several of its members or another one's.
    if (identity >= 0 && !sameTags && source.kind === "record" && widthLift(source, target)?.how === "discriminantWrap") {
      result.push({ kind: "tagged" });
      continue;
    }
    if (identity >= 0) {
      result.push({ kind: "direct", route: { tag: identity, lift: { how: "copy" }, values: [] } });
      continue;
    }
    // Unannotated unions retain the unique-width-arm rule. A discriminant
    // present on just one side cannot establish correspondence.
    const lift = widthLift(source, target);
    if (lift?.how === "discriminantWrap") {
      result.push({ kind: "tagged" });
      continue;
    }
    if (!lift || lift.how !== "liftWrap") return null;
    const inner = widthLift(source, lift.arm);
    if (!inner) return null;
    result.push({ kind: "direct", route: { tag: lift.tag, lift: inner, values: [] } });
  }
  return result;
}

function typeError(message: string, loc: SrcLoc): IrStmt {
  return {
    kind: "throw",
    value: {
      kind: "libCall", fn: "error.new",
      args: [{ kind: "strLit", value: message, type: STRING, loc }],
      type: { kind: "object", className: "%TypeError" }, loc,
    },
    loc,
  };
}

function literalTest(field: IrExpr, literal: Literal, loc: SrcLoc): IrExpr {
  if (typeof literal === "string") {
    return {
      kind: "strEq", negated: false, left: field,
      right: { kind: "strLit", value: literal, type: STRING, loc }, type: BOOL, loc,
    };
  }
  const right: IrExpr = typeof literal === "number"
    ? { kind: "numLit", value: literal, type: F64, loc }
    : { kind: "boolLit", value: literal, type: BOOL, loc };
  return { kind: "bin", op: "===", left: field, right, type: BOOL, loc };
}

export function buildRecordUnionWrap(
  name: string,
  source: IrType & { kind: "record" },
  to: IrUnionDef,
  plan: RecordUnionWrapPlan,
  loc: SrcLoc,
  applyLift: (lift: WidthLift, value: IrExpr, dst: IrType) => IrExpr,
): IrFunction {
  const input: IrExpr = { kind: "varRef", localId: "v.0", type: source, loc };
  const field: IrExpr = { kind: "varRef", localId: "kind.0", type: plan.fieldType, loc };
  const result: IrType = { kind: "union", unionId: to.id };
  const body: IrStmt[] = [{ kind: "varDecl", localId: "kind.0", init: {
    kind: "recordGet", obj: input, shapeId: source.shapeId, field: plan.field, type: plan.fieldType, loc,
  }, loc }];
  const wrapped = (route: { tag: number; lift: WidthLift }): IrStmt => ({ kind: "return", value: {
    kind: "unionWrap", unionId: to.id, tag: route.tag,
    value: applyLift(route.lift, input, to.arms[route.tag]!), type: result, loc,
  }, loc });
  for (const route of plan.routes) {
    let cond: IrExpr | null = null;
    for (const literal of route.values) {
      const test = literalTest(field, literal, loc);
      cond = cond === null ? test : { kind: "logical", op: "||", left: cond, right: test, type: BOOL, loc };
    }
    if (cond === null) throw new InternalCompilerError("lowerer bug: empty record discriminator route");
    body.push({ kind: "if", cond, then: [wrapped(route)], else_: null, loc });
  }
  body.push(plan.other ? wrapped(plan.other) : typeError(`invalid '${plan.field}' discriminant in record conversion`, loc));
  return {
    name, params: [{ localId: "v.0", name: "value", type: source }], returnType: result,
    locals: [
      { id: "v.0", name: "value", type: source, mutable: false },
      { id: "kind.0", name: "kind", type: plan.fieldType, mutable: false },
    ], body, loc,
  };
}

/** Emit the already validated routes using ordinary typed IR. Each field
 * read uses the source shape; each result uses its own destination shape.
 * Identity routes retain the original payload and width routes copy it.
 * The caller interns the helper before invoking this build phase. */
export function buildUnionRetag(
  name: string,
  from: IrUnionDef,
  to: IrUnionDef,
  plan: UnionRetagArm[],
  loc: SrcLoc,
  applyLift: (lift: WidthLift, value: IrExpr, dst: IrType) => IrExpr,
  formatType: (type: IrType) => string,
  identity = false,
): IrFunction {
  if (plan.length !== from.arms.length) throw new InternalCompilerError("lowerer bug: incomplete union retag plan");
  const fromType: IrType = { kind: "union", unionId: from.id };
  const toType: IrType = { kind: "union", unionId: to.id };
  const input: IrExpr = { kind: "varRef", localId: "u.0", type: fromType, loc };
  const fn: IrFunction = {
    name, params: [{ localId: "u.0", name: "u", type: fromType }], returnType: toType,
    locals: [{ id: "u.0", name: "u", type: fromType, mutable: false }], body: [], loc,
  };
  // An identity retag (`identity`, the LLVM lane): every arm the value can hold is copied unchanged into an equal arm
  // at the same index of the target, so the value is already the target union (unionRetype: the same box). The arms
  // it cannot hold still throw first.
  const kept = plan.flatMap((arm, tag) => arm.kind === "trap" ? [] : [tag]);
  if (identity && kept.length > 0 && kept.every((tag) => {
    const arm = plan[tag]!;
    return arm.kind === "direct" && arm.route.tag === tag && arm.route.lift.how === "copy" && to.arms[tag] !== undefined && typeEquals(from.arms[tag]!, to.arms[tag]!);
  })) {
    plan.forEach((arm, tag) => {
      if (arm.kind !== "trap") return;
      const what = isUnitType(from.arms[tag]!) ? (from.arms[tag]!.kind === "undefinedT" ? "undefined" : "null") : `a '${formatType(from.arms[tag]!)}' value`;
      fn.body.push({
        kind: "if", cond: { kind: "unionIsTag", unionId: from.id, tag, negated: false, value: input, type: BOOL, loc },
        then: [typeError(`${what} is not representable in the target union (a value narrowed or asserted past it still held it)`, loc)], else_: null, loc,
      });
    });
    fn.body.push({ kind: "return", value: { kind: "unionRetype", fromId: from.id, unionId: to.id, tags: kept, value: input, type: toType, loc }, loc });
    return fn;
  }
  for (let tag = 0; tag < from.arms.length; tag++) {
    const arm = from.arms[tag]!;
    const armPlan = plan[tag]!;
    const statements: IrStmt[] = [];
    if (armPlan.kind === "trap") {
      const what = isUnitType(arm) ? (arm.kind === "undefinedT" ? "undefined" : "null") : `a '${formatType(arm)}' value`;
      statements.push(typeError(`${what} is not representable in the target union (a value narrowed or asserted past it still held it)`, loc));
    } else if (armPlan.kind === "classes") {
      const payload: IrExpr = { kind: "unionNarrow", unionId: from.id, tag, value: input, type: arm, loc };
      for (const route of armPlan.routes) {
        const dst = to.arms[route.tag]!;
        statements.push({
          kind: "if", cond: { kind: "instanceOf", value: payload, className: route.className, type: BOOL, loc },
          then: [{ kind: "return", value: {
            kind: "unionWrap", unionId: to.id, tag: route.tag, value: applyLift({ how: "downcast" }, payload, dst), type: toType, loc,
          }, loc }], else_: null, loc,
        });
      }
      statements.push(typeError(`a '${formatType(arm)}' value of another class is not representable in the target union (a value narrowed or asserted past it still held it)`, loc));
    } else {
      const payload: IrExpr = isUnitType(arm)
        ? { kind: "unitLit", unit: arm.kind === "undefinedT" ? "undefined" : "null", type: arm, loc }
        : { kind: "unionNarrow", unionId: from.id, tag, value: input, type: arm, loc };
      if (armPlan.kind === "tagged") {
        statements.push({ kind: "return", value: applyLift({ how: "discriminantWrap" }, payload, toType), loc });
      } else if (armPlan.kind === "direct") {
        const route = armPlan.route;
        statements.push({
          kind: "return", value: {
            kind: "unionWrap", unionId: to.id, tag: route.tag,
            value: applyLift(route.lift, payload, to.arms[route.tag]!), type: toType, loc,
          }, loc,
        });
      } else {
        if (arm.kind !== "record") throw new InternalCompilerError("lowerer bug: discriminant on non-record arm");
        // Capture once after testing the source tag. Reusing a field read
        // would repeatedly retain the payload and would obscure ownership.
        const localId = `kind.${tag}`;
        fn.locals.push({ id: localId, name: "kind", type: armPlan.fieldType, mutable: false });
        statements.push({
          kind: "varDecl", localId,
          init: { kind: "recordGet", obj: payload, shapeId: arm.shapeId, field: armPlan.field, type: armPlan.fieldType, loc }, loc,
        });
        const field: IrExpr = { kind: "varRef", localId, type: armPlan.fieldType, loc };
        for (const route of armPlan.routes) {
          let cond: IrExpr | null = null;
          for (const literal of route.values) {
            const test = literalTest(field, literal, loc);
            cond = cond === null ? test : { kind: "logical", op: "||", left: cond, right: test, type: BOOL, loc };
          }
          if (cond === null) throw new InternalCompilerError("lowerer bug: empty discriminant route");
          statements.push({
            kind: "if", cond,
            then: [{ kind: "return", value: {
              kind: "unionWrap", unionId: to.id, tag: route.tag,
              value: applyLift(route.lift, payload, to.arms[route.tag]!), type: toType, loc,
            }, loc }], else_: null, loc,
          });
        }
        statements.push(typeError(`invalid '${armPlan.field}' discriminant in union conversion`, loc));
      }
    }
    fn.body.push({
      kind: "if", cond: { kind: "unionIsTag", unionId: from.id, tag, negated: false, value: input, type: BOOL, loc },
      then: statements, else_: null, loc,
    });
  }
  fn.body.push({
    kind: "throw", value: { kind: "strLit", value: "scriptc: internal error: invalid union tag", type: STRING, loc }, loc,
  });
  return fn;
}
