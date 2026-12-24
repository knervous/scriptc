// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { nodeThrowExpr, varRef } from "../../../ir/build.js";
import * as ts from "../../ts7/adapter.js";
import { withoutParenthesesAssertions } from "../../outer-expressions.js";
import type { Lowerer } from "../lowerer.js";
import { narrowStoredClassValue } from "../class-unions.js";
import { markSloppyRecordWrites } from "../frozen-records.js";
import {
  BOOL,
  DYN,
  NULL_T,
  UNDEFINED_T,
  VOID,
  type IrExpr,
  type IrStmt,
  type IrType,
  type SrcLoc,
  isUnitType,
  sortArms,
  typeEquals,
} from "../../../ir/ir.js";
import { keyedHelperName } from "../stable-names.js";
import { buildUnionNarrow } from "../union-narrow.js";
import { locOf, isJsSourceFile } from "../../program.js";
import { wasmGcEmitterTarget, wasmGcLaneTarget } from "../../browser-target.js";
import { classCallbackStore, isClassCallback } from "../class-callbacks.js";

/** One class or record arm of a union receiver and its declared field. */
interface UnionFieldArm {
  receiver: IrType & { kind: "record" | "object" };
  type: IrType;
  /** A record field declared `?:` on a checked-dynamic slot: it has the
   * ABSENT marker state, so a delete can write it. */
  optional?: true;
}

/** The declared data field `name` of a class or record arm, or null when the
 * arm has none (accessors, index signatures and other kinds included). */
function unionFieldArm(lowerer: Lowerer, arm: IrType, name: string): UnionFieldArm | null {
  if (arm.kind === "record") {
    const field = lowerer.shapes.get(arm.shapeId)?.fields.find((f) => f.name === name);
    return field
      ? { receiver: arm, type: field.type, ...(field.optional === true ? { optional: true } : {}) }
      : null;
  }
  if (arm.kind === "object") {
    const type = lowerer.classes.get(arm.className)?.fields.get(name);
    return type ? { receiver: arm, type } : null;
  }
  return null;
}

/** The arm's slot read on a value ALREADY narrowed to `field.receiver`. */
function armMemberRead(
  obj: IrExpr,
  field: UnionFieldArm,
  name: string,
  loc: IrExpr["loc"],
): IrExpr {
  return field.receiver.kind === "record"
    ? {
        kind: "recordGet",
        obj,
        shapeId: field.receiver.shapeId,
        field: name,
        type: field.type,
        loc,
      }
    : {
        kind: "fieldGet",
        obj,
        className: field.receiver.className,
        field: name,
        type: field.type,
        loc,
      };
}

/** The arm's slot read from `union`, assuming the runtime tag is `tag`. */
function unionFieldRead(
  unionId: string,
  tag: number,
  union: IrExpr,
  field: UnionFieldArm,
  name: string,
  loc: IrExpr["loc"],
): IrExpr {
  return armMemberRead(
    { kind: "unionNarrow", unionId, tag, value: union, type: field.receiver, loc },
    field,
    name,
    loc,
  );
}

/** `receiver` restricted to the arms the checker still allows at `site`.
 * Lowering erases flow narrowing, so a value the checker narrowed — by an
 * early return, a discriminant test, an optional-chain guard — still
 * carries the wider union it was stored as, and a member only the ruled-out
 * arms refuse stays unreadable and unwritable. The site's checker type names
 * exactly the arms still possible: retag into that sub-union (the stranded
 * arms become traps, as at every `narrowedRetagHelper` use) or, when the
 * site names a single arm, narrow through that arm's checked helper. Null
 * when the site is not a genuine narrowing of the stored union. */
export function narrowedUnionView(
  lowerer: Lowerer,
  site: ts.Node,
  receiver: IrExpr,
  loc: SrcLoc,
): { value: IrExpr; arm: (IrType & { kind: "record" | "object" }) | null } | null {
  if (receiver.type.kind !== "union") return null;
  const fromId = receiver.type.unionId;
  const siteT = lowerer.mapTypeOf(lowerer.typeOf(site));
  if (!siteT || siteT.kind === "void") return null;
  if (siteT.kind !== "union") {
    if (lowerer.armTag(fromId, siteT) < 0) return null;
    const helper = lowerer.narrowedArmHelper(fromId, siteT, loc);
    if (!helper) return null;
    const value = lowerer.checkedNarrowCall(helper, receiver, siteT, loc);
    return {
      value,
      arm: siteT.kind === "record" || siteT.kind === "object" ? siteT : null,
    };
  }
  if (siteT.unionId === fromId) return null;
  const helper = lowerer.narrowedRetagHelper(site, fromId, siteT.unionId, loc);
  if (!helper) return null;
  return {
    value: { kind: "call", callee: helper, args: [receiver], type: siteT, loc },
    arm: null,
  };
}

/** The member `field` of the single arm a narrowed receiver proved. */
export function narrowedArmRead(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression,
  value: IrExpr,
  arm: IrType & { kind: "record" | "object" },
): IrExpr | null {
  const field = unionFieldArm(lowerer, arm, access.name.text);
  if (!field) return null;
  return armMemberRead(value, field, access.name.text, locOf(access));
}

/** Whether `converted` is `value` itself or `value` wrapped into a union,
 * upcast to a base class, or boxed into the checked-dynamic representation:
 * conversions that cannot fail. Checked narrowings (a union into one of its
 * arms) don't count. */
function isWidening(converted: IrExpr, value: IrExpr): boolean {
  if (converted === value) return true;
  return (
    (converted.kind === "unionWrap" ||
      converted.kind === "upcast" ||
      converted.kind === "dynFrom") &&
    isWidening(converted.value, value)
  );
}

/** The field type every arm's field converts into without a check (an
 * identical type, a union wrap, or a class upcast), or null. Candidates
 * are the arms' own field types, probed with the arms' slot reads. */
function sharedFieldType(
  lowerer: Lowerer,
  unionId: string,
  union: IrExpr,
  fields: UnionFieldArm[],
  name: string,
  loc: IrExpr["loc"],
  widest: boolean,
): IrType | null {
  for (let candidate = 0; candidate < fields.length; candidate++) {
    const target = fields[candidate]!.type;
    let accepted = true;
    for (let tag = 0; tag < fields.length && accepted; tag++) {
      const from = widest ? fields[tag]! : fields[candidate]!;
      const to = widest ? target : fields[tag]!.type;
      const probe = unionFieldRead(unionId, widest ? tag : candidate, union, from, name, loc);
      const converted = lowerer.coerceToExpected(probe, to);
      accepted = typeEquals(converted.type, to) && isWidening(converted, probe);
    }
    if (accepted) return target;
  }
  return null;
}

/** A data part of the field read's static type whose values `await` and an
 * async `return` would adopt as thenables (a callable `then` that is not a
 * promise), or null. The join below mints a union the type mapper did not:
 * a promise arm beside such a part would take the maybe-promise union tag,
 * whose non-promise arms the lowerings treat as plain values, so the part's
 * `then` would never be called (maybePromiseUnionOk keeps that shape out of
 * mapped unions). */
function fieldThenablePart(lowerer: Lowerer, access: ts.PropertyAccessExpression): ts.Type | null {
  const { checker } = lowerer;
  const type = lowerer.typeOf(access);
  const skip =
    ts.TypeFlags.Undefined |
    ts.TypeFlags.Void |
    ts.TypeFlags.Null |
    ts.TypeFlags.Any |
    ts.TypeFlags.Unknown;
  for (const part of type.isUnionType() ? ts.constituentTypes(type) : [type]) {
    if (part.flags & skip) continue;
    if (lowerer.mapTypeOf(part)?.kind === "promise") continue;
    const then = checker.getPropertyOfType(part, "then");
    if (then === undefined) continue;
    const member = checker.getTypeOfSymbolAtLocation(then, access);
    for (const arm of member.isUnionType() ? ts.constituentTypes(member) : [member]) {
      if (
        arm.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown) ||
        checker.getCallSignatures(arm).length > 0
      )
        return part;
    }
  }
  return null;
}

/** Read a data field from a union of classes and records whose arms declare
 * it with DIFFERENT but compatible types (`T | undefined` beside `T`, a base
 * class beside a subclass, `T` beside `unknown`). Each tag reads its own slot
 * and converts it to the widest arm type, so the result has one
 * representation; the caller narrows it to the checker's flow type. Unit
 * arms, accessors, and fields without a common type keep their existing
 * fences. */
export function lowerUnionFieldRead(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression,
  receiver: IrExpr,
): IrExpr | null {
  if (receiver.type.kind !== "union" || isJsSourceFile(ts.getSourceFileOfNode(access))) return null;
  const unionId = receiver.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms || arms.length < 2) return null;
  const name = access.name.text;
  const fields: UnionFieldArm[] = [];
  for (const arm of arms) {
    const field = unionFieldArm(lowerer, arm, name);
    if (!field || field.type.kind === "void" || isUnitType(field.type)) return null;
    fields.push(field);
  }
  const loc = locOf(access);
  let type = sharedFieldType(lowerer, unionId, receiver, fields, name, loc, true);
  if (type === null) {
    // No single arm type holds every field. When each arm's field converts
    // into one representable union of the distinct field types, read each
    // tag's slot and retag the answer into that union (Atomics.waitAsync's
    // `value`: the immediate string beside the promise arm).
    // Union arms are flat: a field that is itself a union contributes its
    // arms, not a nested union.
    const parts: IrType[] = [];
    const add = (t: IrType): void => {
      if (t.kind === "union") {
        const nested = lowerer.unions.get(t.unionId);
        if (nested !== undefined) {
          for (const arm of nested.arms) add(arm);
          return;
        }
      }
      if (!parts.some((p) => typeEquals(p, t))) parts.push(t);
    };
    for (const field of fields) add(field.type);
    if (parts.length < 2) return null;
    // The join can put a promise arm beside a data arm the type mapper never
    // vetted: a data part declaring a callable `then` would be treated as a
    // plain value by `await` and an async `return` (which dispatch on the
    // union tag), so its adoption would never run. Programs that read such a
    // union were refused before the join existed; keep that refusal.
    if (
      parts.some((part) => part.kind === "promise") &&
      fieldThenablePart(lowerer, access) !== null
    )
      return null;
    const joined: IrType = {
      kind: "union",
      unionId: lowerer.unions.intern(sortArms(parts)),
    };
    const converts = fields.every((field, tag) => {
      const probe = unionFieldRead(unionId, tag, receiver, field, name, loc);
      return typeEquals(lowerer.coerceToExpected(probe, joined).type, joined);
    });
    if (!converts) return null;
    type = joined;
  }
  const object = lowerer.declareHiddenLocal("%unionReadObject", receiver.type);
  const objectRef = varRef(object.id, object.type, loc);
  let dispatch: IrExpr = lowerer.coerceToExpected(
    unionFieldRead(unionId, fields.length - 1, objectRef, fields[fields.length - 1]!, name, loc),
    type,
  );
  for (let tag = fields.length - 2; tag >= 0; tag--) {
    dispatch = {
      kind: "ternary",
      cond: { kind: "unionIsTag", unionId, tag, value: objectRef, negated: false, type: BOOL, loc },
      then: lowerer.coerceToExpected(
        unionFieldRead(unionId, tag, objectRef, fields[tag]!, name, loc),
        type,
      ),
      else_: dispatch,
      type,
      loc,
    };
  }
  const init: IrStmt = { kind: "varDecl", localId: object.id, init: receiver, loc };
  return { kind: "seqExpr", stmts: [init], result: dispatch, type, loc };
}

/** Assign a common data field without projecting the union's objects into
 * a new structural shape. Each tag writes the original payload, so
 * aliases and identity-keyed collections observe the mutation. Arms may
 * declare the field with different types when one of them converts into
 * every other without a check (`T` beside `T | undefined`, a subclass
 * beside its base), or when one arm declares the field `unknown`/`any`
 * beside specific arms (`T | undefined` beside `unknown`) and the value is
 * converted per arm. A union of unrelated static storage types (a
 * `string` arm beside a `number` arm) keeps its refusal: there is no
 * dynamic arm to make the write meaningful, and the read path refuses the
 * same shape. Accessors, missing fields, and unrelated storage types retain
 * their own fences.
 *
 * What that dispatch refuses, this fork's write plan (planUnionFieldWrite)
 * answers: an element write whose key is statically one name, a class arm
 * written through its setter (virtual when a subclass overrides it), an arm
 * whose slot is narrower than the declared field type (a checked retag into
 * it), and the `undefined` / `null` literal over differing optional slots. */
export function lowerUnionFieldWrite(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  rhs: ts.Expression,
  /** The statically known key of an element write (`o[k] = v`, k a literal or a literal-bound key parameter). */
  elementKey?: string,
): IrExpr | null {
  // In WasmGC and page programs the fork's plan answers first, as it did alone before the rebase: the value keeps the
  // declared field type (an optional arm takes undefined as itself) and each arm retags it into its own slot.
  if (wasmGcLaneTarget()) {
    const planned = lowerPlannedUnionFieldWrite(lowerer, access, rhs, elementKey);
    if (planned) return planned;
  }
  if (ts.isPropertyAccessExpression(access)) {
    const receiver = unionWriteReceiver(lowerer, access);
    if (receiver) {
      const direct = unionFieldWriteInto(lowerer, access, rhs, receiver);
      if (direct) return direct;
      // An arm the checker ruled out at this site vetoed the dispatch (a
      // `string | null` field written on a discriminated entry whose header arm
      // returned early): dispatch over the arms the site still allows. Only a
      // refusal gains this lowering — the stored-union dispatch above runs
      // first, unchanged.
      const narrowed = narrowedUnionView(
        lowerer,
        withoutParenthesesAssertions(access.expression),
        receiver,
        locOf(access),
      );
      if (narrowed?.value && !narrowed.arm) {
        const viaView = unionFieldWriteInto(lowerer, access, rhs, narrowed.value);
        if (viaView) return viaView;
      }
    }
  }
  return lowerPlannedUnionFieldWrite(lowerer, access, rhs, elementKey);
}

/** The write through this fork's plan (planUnionFieldWrite): the receiver is
 * retained, the value evaluated once, and each tag writes its own slot. The
 * assignment's value is the stored value. */
function lowerPlannedUnionFieldWrite(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  rhs: ts.Expression,
  elementKey: string | undefined,
): IrExpr | null {
  let unitRhs: ts.Node | undefined = rhs;
  while (unitRhs !== undefined && ts.isParenthesizedExpression(unitRhs)) unitRhs = unitRhs.expression;
  const unit =
    unitRhs !== undefined && ts.isIdentifier(unitRhs) && unitRhs.text === "undefined"
      ? "undefined"
      : unitRhs !== undefined && unitRhs.kind === ts.SyntaxKind.NullKeyword
        ? "null"
        : undefined;
  const plan = planUnionFieldWrite(lowerer, access, elementKey, unit);
  if (!plan) return null;
  const { receiver, loc } = plan;
  const object = lowerer.declareHiddenLocal("%unionWriteObject", receiver.type);
  const objectRef = varRef(object.id, object.type, loc);
  const value = lowerer.lowerExprExpecting(rhs, plan.fieldType);
  // The `undefined` / `null` literal is stored as is in each arm: no effects, and a unit-typed local would not be a literal wrap into
  // the arm's undefined-armed slot.
  const stored = isUnitType(value.type) ? null : lowerer.declareHiddenLocal("%unionWriteValue", value.type);
  const storedRef = stored === null ? value : varRef(stored.id, stored.type, loc);
  // Snapshot the reference before evaluating the RHS, which can change the
  // original binding. Evaluate and retain the value once before dispatch.
  const body: IrStmt[] = [
    { kind: "varDecl", localId: object.id, init: receiver, loc },
    ...(stored === null ? [] : [{ kind: "varDecl" as const, localId: stored.id, init: value, loc }]),
  ];
  return {
    kind: "seqExpr",
    stmts: [...body, ...plan.dispatch(objectRef, storedRef)],
    result: storedRef,
    type: value.type,
    loc,
  };
}

/** The per-tag write of a common field on a union receiver: the receiver (already lowered), the
 * field's declared type the stored value must have, and the dispatch over the held arm. */
export interface UnionFieldWritePlan {
  receiver: IrExpr;
  fieldType: IrType;
  name: string;
  loc: ReturnType<typeof locOf>;
  /** The tag dispatch writing `value` (of `fieldType`) into the arm `objectRef` holds. */
  dispatch(objectRef: IrExpr, value: IrExpr): IrStmt[];
}

export function planUnionFieldWrite(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  elementKey?: string,
  /** The write stores the `undefined` / `null` literal: every present slot must be a union that holds that unit arm. */
  unitRhs?: "undefined" | "null",
): UnionFieldWritePlan | null {
  if (ts.isElementAccessExpression(access) && elementKey === undefined) return null;
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
  // A probe cast (`(x as { f?: T }).f = v`) is erased: the receiver is x's own union value and
  // the view names the field's declared type (the write twin of probeCastRead).
  let operand: ts.Expression = access.expression;
  while (ts.isParenthesizedExpression(operand)) operand = operand.expression;
  if (access.questionDotToken || (mapped?.kind !== "union" && !ts.isAssertionExpression(operand))) return null;
  const receiver = lowerer.maybeNarrow(lowerer.lowerExpr(access.expression), access.expression);
  if (receiver.type.kind !== "union") return null;
  const unionId = receiver.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms?.length) return null;
  // The checker narrowed the receiver to some of its arms (a type predicate, `light is AmbientLight`): only those need
  // the field. An excluded arm throws TypeError at the write, as a lying predicate's checked cast does; undefined and
  // null (an index past the end) throw JavaScript's own error.
  const narrowedArms = mapped?.kind === "union" && mapped.unionId !== unionId ? lowerer.unions.get(mapped.unionId)?.arms ?? [] : [];
  const narrowed = narrowedArms.length > 0 && narrowedArms.every((arm) => lowerer.armTag(unionId, arm) >= 0);
  const excluded = (arm: IrType) => narrowed && !narrowedArms.some((held) => typeEquals(held, arm));
  const name = ts.isPropertyAccessExpression(access) ? access.name.text : elementKey!;
  const loc = locOf(access);
  // Each arm's slot type and its write; null for a unit arm and an excluded one.
  const slots: ({ type: IrType; write: (obj: IrExpr, value: IrExpr) => IrStmt } | null)[] = [];
  for (const arm of arms) {
    if (arm.kind === "undefinedT" || arm.kind === "nullT" || excluded(arm)) {
      slots.push(null);
      continue;
    }
    if (arm.kind === "record") {
      const field = lowerer.shapes.get(arm.shapeId)?.fields.find((f) => f.name === name);
      if (!field) return null;
      slots.push({ type: field.type, write: (obj, value) => ({ kind: "recordSet", obj, shapeId: arm.shapeId, field: name, value, loc }) });
      continue;
    }
    if (arm.kind !== "object") return null;
    const info = lowerer.classes.get(arm.className);
    if (!info) return null;
    const setter = lowerer.findMethodOn(info, `set:${name}`);
    const classField = info.fields.get(name);
    if (setter) {
      const param = setter.sig.params[0];
      if (!param) return null;
      slots.push({ type: param.type, write: (obj, value) => ({ kind: "exprStmt", expr: lowerer.accessorCall(arm.className, `set:${name}`, obj, [value], VOID, loc), loc }) });
    } else if (classField !== undefined && !lowerer.findMethodOn(info, `get:${name}`)) {
      slots.push({ type: classField, write: (obj, value) => ({ kind: "fieldSet", obj, className: arm.className, field: name, value, loc }) });
    } else if (wasmGcEmitterTarget() && ts.isPropertyAccessExpression(access) && isClassCallback(lowerer, info, name)) {
      // A class that declares `name` as a method (an interface's optional method one implementor has, written through
      // the interface): JavaScript makes the value an own property of the instance, which shadows the method. The class
      // keeps such a replaceable method's own properties in the instance's property table (class-callbacks.ts), where
      // every later call of `name` on the instance looks first.
      slots.push({ type: DYN, write: (obj, value) => classCallbackStore(lowerer, obj, name, value, loc) });
    } else {
      return null;
    }
  }
  const present = slots.filter((slot) => slot !== null);
  if (present.length === 0) return null;
  // One slot type: the value is stored as is. Otherwise (a narrower record
  // held by reference: `label: string` behind `label?: string`) the value is
  // the declared type, narrowed (checked) into each slot that holds one arm
  // of it; a write the narrower slot cannot hold throws TypeError.
  let fieldType: IrType = present[0]!.type;
  const fields: (((obj: IrExpr, value: IrExpr) => IrStmt) | null)[] = [];
  const unitType: IrType | null = unitRhs === "undefined" ? UNDEFINED_T : unitRhs === "null" ? NULL_T : null;
  if (present.every((slot) => typeEquals(slot.type, fieldType))) {
    for (const slot of slots) fields.push(slot ? slot.write : null);
  } else if (unitType !== null && present.every((slot) => slot.type.kind === "union" && lowerer.armTag(slot.type.unionId, unitType) >= 0)) {
    // `o.f = undefined` over arms whose optional `f` holds different element types: the unit lifts
    // into each slot's own union (no value of the differing arm types is involved).
    fieldType = unitType;
    for (const slot of slots) {
      if (!slot) {
        fields.push(null);
      } else {
        const slotType = slot.type;
        fields.push((obj, value) => slot.write(obj, lowerer.coerceToExpected(value, slotType)));
      }
    }
  } else {
    // An element write's own checker type is the generic access (`UI[K]`);
    // the key's declared property type is the same type once K is bound.
    const keyed = ts.isElementAccessExpression(access)
      ? lowerer.checker.getPropertyOfType(lowerer.typeOf(access.expression), name)
      : undefined;
    const declared = lowerer.mapTypeOf(keyed ? lowerer.checker.getTypeOfSymbol(keyed) : lowerer.typeOf(access));
    if (!declared) return null;
    fieldType = declared;
    for (const slot of slots) {
      if (!slot) {
        fields.push(null);
      } else if (typeEquals(slot.type, declared)) {
        fields.push(slot.write);
      } else if (slot.type.kind === "dyn") {
        // An own property of a class instance (classCallbackStore) holds the value as it is.
        fields.push((obj, value) => slot.write(obj, lowerer.coerceToExpected(value, DYN)));
      } else {
        // A string-keyed record into a variant's closed record (a UI renderer's effect update: `values[index]!.parameters =
        // value.parameters`, `Record<string, number>` beside `{ amplitude: number }`): the checked key copy (%idx.rec),
        // a missing key trapping, as the declared type's assertion would.
        const helper = declared.kind === "record" && slot.type.kind === "record"
          ? lowerer.indexRecordClosedHelper(declared.shapeId, slot.type.shapeId, loc)
          : declared.kind !== "union" ? null
          : slot.type.kind === "union" ? subUnionNarrowHelper(lowerer, declared.unionId, slot.type.unionId, loc)
            : slot.type.kind === "object" ? classArmHelper(lowerer, declared.unionId, slot.type, loc)
              : lowerer.narrowedArmHelper(declared.unionId, slot.type, loc);
        if (!helper) return null;
        const slotType = slot.type;
        fields.push((obj, value) => slot.write(obj, { kind: "call", callee: helper, args: [value], type: slotType, loc }));
      }
    }
  }
  const missing = (arm: IrType) => isUnitType(arm) ? `Cannot set properties of ${arm.kind === "nullT" ? "null" : "undefined"} (setting '${name}')`
    : `a '${lowerer.fmt(arm)}' value is not representable in the target union (a value narrowed or asserted past it still held it)`;
  const dispatch = (objectRef: IrExpr, storedRef: IrExpr): IrStmt[] => {
    let chain: IrStmt[] = [];
    for (let tag = fields.length - 1; tag >= 0; tag--) {
      const field = fields[tag];
      const write: IrStmt = field ? field(
        { kind: "unionNarrow", unionId, tag, value: objectRef, type: arms[tag]!, loc },
        storedRef,
      ) : {
        kind: "exprStmt",
        expr: nodeThrowExpr(1, "", missing(arms[tag]!), VOID, loc), loc,
      };
      chain = tag === fields.length - 1 ? [write] : [{
        kind: "if",
        cond: { kind: "unionIsTag", unionId, tag, value: objectRef, negated: false, type: BOOL, loc },
        then: [write], else_: chain, loc,
      }];
    }
    return chain;
  };
  return { receiver, fieldType, name, loc, dispatch };
}

/** Two class types, one a subclass of the other. */
function relatedClasses(lowerer: Lowerer, a: IrType, b: IrType): boolean {
  return a.kind === "object" && b.kind === "object" && (lowerer.isSubclassOf(a.className, b.className) || lowerer.isSubclassOf(b.className, a.className));
}

/** The declared type's union into a slot of one class (`n.name = id` with `name: Id` in one class and `name: Node` in the other):
 * narrowedArmHelper, except that an arm related to the slot's class converts. A subclass is stored as it is, and a base class after the class
 * test: the checker allows only values that fit every slot, so a base arm holds a subclass the union has no arm for. */
function classArmHelper(lowerer: Lowerer, declaredId: string, slot: IrType & { kind: "object" }, loc: ReturnType<typeof locOf>): string | null {
  const declared = lowerer.unions.get(declaredId);
  if (!declared?.arms.some((arm) => !typeEquals(arm, slot) && relatedClasses(lowerer, arm, slot))) return lowerer.narrowedArmHelper(declaredId, slot, loc);
  const key = `write:${declaredId}:${slot.className}`;
  const existing = lowerer.coercions.narrows.get(key);
  if (existing) return existing;
  const name = keyedHelperName(lowerer, "%union.narrow.class", key);
  const fn = buildUnionNarrow(name, declared, slot, loc, (type) => lowerer.fmt(type), null, null, (tag, payload) => {
    const arm = declared.arms[tag]!;
    if (arm.kind !== "object") return null;
    if (lowerer.isSubclassOf(arm.className, slot.className)) return lowerer.upcastTo(payload, slot.className);
    if (!lowerer.isSubclassOf(slot.className, arm.className)) return null;
    return { kind: "call", callee: lowerer.downcastHelper(arm, slot, loc), args: [payload], type: slot, loc };
  });
  if (!fn) return null;
  lowerer.coercions.narrows.set(key, name);
  lowerer.liftedFns.push(fn);
  return name;
}

/** The checked narrowing of the declared type's union into a narrower slot union (an optional
 * property written through a view whose slot is required): every arm the slot holds re-tags, and
 * an arm it cannot hold (the `undefined` of the optional) throws TypeError, as a narrower slot's
 * write does. A class arm related to one of the slot's converts, as in classArmHelper. Null when the slot holds an arm the declared union lacks. */
function subUnionNarrowHelper(lowerer: Lowerer, declaredId: string, slotId: string, loc: ReturnType<typeof locOf>): string | null {
  const declaredArms = lowerer.unions.get(declaredId)?.arms;
  const slotArms = lowerer.unions.get(slotId)?.arms;
  if (!declaredArms || !slotArms || !slotArms.every((arm) => lowerer.armTag(declaredId, arm) >= 0)) return null;
  const stranded = new Set<number>();
  let converts = false;
  declaredArms.forEach((arm, tag) => {
    if (slotArms.some((held) => typeEquals(held, arm))) return;
    if (slotArms.some((held) => relatedClasses(lowerer, arm, held))) converts = true;
    else stranded.add(tag);
  });
  return lowerer.unionRetagHelper(declaredId, slotId, loc, stranded.size > 0 ? stranded : undefined, undefined, false, false, converts);
}

/** The value a union write mutates: the receiver with erased type
 * assertions stripped, lowered once. A write through an assertion
 * (`(entry.message as { role: string }).role = "custom"`) decides checking,
 * not the object it mutates, so the dispatch runs over the UNDERLYING
 * expression's arms and each tag writes its own payload slot; a lying
 * assertion narrows nothing here. */
function unionWriteReceiver(lowerer: Lowerer, access: ts.PropertyAccessExpression): IrExpr | null {
  if (access.questionDotToken) return null;
  const target = withoutParenthesesAssertions(access.expression);
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(target));
  if (mapped?.kind !== "union") return null;
  let receiver = lowerer.maybeNarrow(lowerer.lowerExpr(target), target);
  // Optional base-class storage narrowed to several subclasses (see
  // lowerUnionProperty): extract the instance and test its class.
  if (receiver.type.kind === "union" && !typeEquals(receiver.type, mapped))
    receiver = narrowStoredClassValue(lowerer, receiver, mapped) ?? receiver;
  return receiver.type.kind === "union" ? receiver : null;
}

function unionFieldWriteInto(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression,
  rhs: ts.Expression,
  receiver: IrExpr,
): IrExpr | null {
  if (access.questionDotToken) return null;
  if (receiver.type.kind !== "union") return null;
  const unionId = receiver.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms?.length) return null;
  const name = access.name.text;
  const loc = locOf(access);
  const fields: (UnionFieldArm | null)[] = [];
  const present: UnionFieldArm[] = [];
  for (const arm of arms) {
    if (arm.kind === "undefinedT" || arm.kind === "nullT") {
      fields.push(null);
      continue;
    }
    const field = unionFieldArm(lowerer, arm, name);
    if (!field) return null;
    fields.push(field);
    present.push(field);
  }
  if (present.length === 0) return null;
  const mixed = present.some((field) => !typeEquals(field.type, present[0]!.type));
  let fieldType: IrType | null = present[0]!.type;
  if (mixed) {
    // Mixed storage types are probed only on unions without unit arms, where
    // the present arms' tags are the union's own.
    fieldType =
      present.length === fields.length
        ? sharedFieldType(lowerer, unionId, receiver, present, name, loc, false)
        : null;
  }
  if (
    fieldType === null &&
    (!mixed ||
      !present.some((field) => field.type.kind === "dyn") ||
      !present.every((field) => lowerer.dynConvertible(field.type)))
  )
    return null;
  const object = lowerer.declareHiddenLocal("%unionWriteObject", receiver.type);
  const objectRef = varRef(object.id, object.type, loc);
  // No static supertype of the arm types, with one arm's slot dynamic
  // (`T | undefined` beside `unknown`): TypeScript's writable property type
  // is the UNION of the arms' property types, so the value is lowered once
  // at its own type and each arm converts it. Those conversions are checked
  // where the arm's slot is narrower, so a value that does not fit the
  // selected arm throws the catchable TypeError of the dyn→static edge
  // where JS would store it (the divergence a dyn value written into a
  // typed slot already documents).
  const value =
    fieldType === null ? lowerer.lowerExpr(rhs) : lowerer.lowerExprExpecting(rhs, fieldType);
  const stored = lowerer.declareHiddenLocal("%unionWriteValue", value.type);
  // Snapshot the reference before evaluating the RHS, which can change the
  // original binding. Evaluate and retain the value once before dispatch.
  const body: IrStmt[] = [
    { kind: "varDecl", localId: object.id, init: receiver, loc },
    { kind: "varDecl", localId: stored.id, init: value, loc },
  ];
  const result = varRef(stored.id, stored.type, loc);
  let dispatch: IrExpr = result;
  for (let tag = fields.length - 1; tag >= 0; tag--) {
    const field = fields[tag];
    let branch: IrExpr;
    if (field) {
      const obj: IrExpr = {
        kind: "unionNarrow",
        unionId,
        tag,
        value: objectRef,
        type: field.receiver,
        loc,
      };
      const slotValue = lowerer.coerceToExpected(result, field.type);
      const write: IrStmt =
        field.receiver.kind === "record"
          ? {
              kind: "recordSet",
              obj,
              shapeId: field.receiver.shapeId,
              field: name,
              value: slotValue,
              loc,
            }
          : {
              kind: "fieldSet",
              obj,
              className: field.receiver.className,
              field: name,
              value: slotValue,
              loc,
            };
      // A sloppy-mode write to a frozen record leaves it unchanged.
      if (write.kind === "recordSet") markSloppyRecordWrites(lowerer, write, access);
      branch = { kind: "seqExpr", stmts: [write], result, type: result.type, loc };
    } else {
      branch = nodeThrowExpr(
        1,
        "",
        `Cannot set properties of ${arms[tag]!.kind === "nullT" ? "null" : "undefined"} (setting '${name}')`,
        result.type,
        loc,
      );
    }
    dispatch =
      tag === fields.length - 1
        ? branch
        : {
            kind: "ternary",
            cond: {
              kind: "unionIsTag",
              unionId,
              tag,
              value: objectRef,
              negated: false,
              type: BOOL,
              loc,
            },
            then: branch,
            else_: dispatch,
            type: result.type,
            loc,
          };
  }
  return { kind: "seqExpr", stmts: body, result: dispatch, type: result.type, loc };
}

/** `delete u.f` on a union receiver: each record arm declares `f` as an
 * OPTIONAL field (an undefined-armed slot), so each tag writes its own
 * slot's ABSENT state — the monomorphic optional-field delete, dispatched
 * over the arms the way union field writes are. The union value is
 * retained once, so every arm deletes the object the program passed, not a
 * projection. Null when an arm is not a record that declares `f` optional
 * (unit arms, class arms, required fields, accessors and index signatures
 * keep their own fences): a required slot has no absence to represent. */
export function lowerUnionFieldDelete(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression,
): IrStmt | null {
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(access.expression));
  if (access.questionDotToken || mapped?.kind !== "union") return null;
  let receiver = lowerer.maybeNarrow(lowerer.lowerExpr(access.expression), access.expression);
  if (receiver.type.kind === "union" && !typeEquals(receiver.type, mapped))
    receiver = narrowStoredClassValue(lowerer, receiver, mapped) ?? receiver;
  if (receiver.type.kind !== "union") return null;
  const unionId = receiver.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms || arms.length < 2) return null;
  const name = access.name.text;
  const loc = locOf(access);
  const fields: { arm: IrType & { kind: "record" }; type: IrType; optional?: true }[] = [];
  for (const arm of arms) {
    if (arm.kind !== "record" || lowerer.shapes.get(arm.shapeId)?.tuple) return null;
    const field = unionFieldArm(lowerer, arm, name);
    if (!field || lowerer.absentFieldValue(field, loc) === null) return null;
    fields.push({
      arm,
      type: field.type,
      ...(field.optional === true ? { optional: true as const } : {}),
    });
  }
  const object = lowerer.declareHiddenLocal("%unionDeleteObject", receiver.type);
  const objectRef = varRef(object.id, object.type, loc);
  const branch = (tag: number): IrStmt[] => {
    const field = fields[tag]!;
    const absent = lowerer.absentFieldValue(field, loc);
    if (absent === null) return [];
    const write: IrStmt = {
      kind: "recordSet",
      obj: { kind: "unionNarrow", unionId, tag, value: objectRef, type: field.arm, loc },
      shapeId: field.arm.shapeId,
      field: name,
      value: absent,
      loc,
    };
    // A sloppy-mode delete on a frozen record leaves it unchanged.
    markSloppyRecordWrites(lowerer, write, access);
    return [write];
  };
  // One tag test per arm, the last arm as the fall-through else: a delete
  // runs at most one arm's write.
  const dispatch = (tag: number): IrStmt[] =>
    tag === fields.length - 1
      ? branch(tag)
      : [
          {
            kind: "if",
            cond: {
              kind: "unionIsTag",
              unionId,
              tag,
              value: objectRef,
              negated: false,
              type: BOOL,
              loc,
            },
            then: branch(tag),
            else_: dispatch(tag + 1),
            loc,
          },
        ];
  return {
    kind: "block",
    body: [{ kind: "varDecl", localId: object.id, init: receiver, loc }, ...dispatch(0)],
    loc,
  };
}

/** Read the element at a literal index from a union of tuples whose element
 * types differ (`readonly [true, number] | readonly [false, string]`, index
 * 1): each tag reads its own tuple's slot and widens it into the union of
 * the arms' element types; the caller narrows the result to the checker's
 * flow type. Null when an arm is not a tuple with that position. */
export function lowerUnionTupleRead(
  lowerer: Lowerer,
  receiver: IrExpr,
  index: number,
  loc: IrExpr["loc"],
): IrExpr | null {
  if (receiver.type.kind !== "union" || !Number.isInteger(index) || index < 0) return null;
  const unionId = receiver.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms || arms.length < 2) return null;
  const name = String(index);
  const fields: UnionFieldArm[] = [];
  const parts: IrType[] = [];
  for (const arm of arms) {
    if (arm.kind !== "record" || lowerer.shapes.get(arm.shapeId)?.tuple !== true) return null;
    const field = unionFieldArm(lowerer, arm, name);
    if (!field || field.type.kind === "void") return null;
    fields.push(field);
    const own =
      field.type.kind === "union" ? lowerer.unions.get(field.type.unionId)?.arms : [field.type];
    if (!own) return null;
    for (const part of own) if (!parts.some((p) => typeEquals(p, part))) parts.push(part);
  }
  const type: IrType =
    parts.length === 1 ? parts[0]! : { kind: "union", unionId: lowerer.unions.intern(parts) };
  const object = lowerer.declareHiddenLocal("%unionReadObject", receiver.type);
  const objectRef = varRef(object.id, object.type, loc);
  const read = (tag: number): IrExpr | null => {
    const probe = unionFieldRead(unionId, tag, objectRef, fields[tag]!, name, loc);
    const converted = lowerer.coerceToExpected(probe, type);
    return typeEquals(converted.type, type) && isWidening(converted, probe) ? converted : null;
  };
  let dispatch = read(fields.length - 1);
  if (!dispatch) return null;
  for (let tag = fields.length - 2; tag >= 0; tag--) {
    const then = read(tag);
    if (!then) return null;
    dispatch = {
      kind: "ternary",
      cond: { kind: "unionIsTag", unionId, tag, value: objectRef, negated: false, type: BOOL, loc },
      then,
      else_: dispatch,
      type,
      loc,
    };
  }
  const init: IrStmt = { kind: "varDecl", localId: object.id, init: receiver, loc };
  return { kind: "seqExpr", stmts: [init], result: dispatch, type, loc };
}
