// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "../../ts7/adapter.js";
import { strictUndeclaredGlobalTarget } from "../strict-undeclared-writes.js";
import { BOOL, DYN, F64, STRING, VOID, isUnitType, typeEquals, type IrExpr, type IrStmt, type IrType, JSVAL } from "../../../ir/ir.js";
import { varRef } from "../../../ir/build.js";
import { isJsSourceFile, locOf } from "../../program.js";
import type { Lowerer } from "../lowerer.js";
import { callableBox } from "../callable-properties.js";
import {
  arrayNumberRead,
  arrayValueRead,
  arrayValueStore,
  elementMayBeForeign,
} from "../array-values.js";
import { fenceNodeModuleMutation } from "../lower-node-module.js";
import { refuseCopiedStore } from "../structural-instances.js";
import { staticAccessorFieldTarget, staticFieldWriteTarget } from "../lower-classes.js";
import { fenceCopiedKeyedWrite } from "./asserted-receiver.js";
import { globalSymbolKey } from "./global-symbols.js";
import { tryLowerExpression } from "./try-lower-expression.js";
import { classStaticStorageOf } from "../class-static-data.js";
import { browserTarget, nativePageWithoutEngine } from "../../browser-target.js";
import { planUnionFieldWrite } from "./union-fields.js";
import { lowerRecordPropertyKey } from "./element-access.js";
import { brandedPrivateTarget, untypedPrivateAccess } from "./relational.js";
import { unionMemberRead } from "./property-access.js";
import { pagePrivateTarget } from "../page-class-base.js";
import { literalKeyNames, literalKeyRead, literalKeyRecord, literalKeyWrite } from "../literal-key-dispatch.js";
import {
  type KeyedFieldTarget,
  keyedFieldTarget,
  saveKeyedFieldKey,
} from "./keyed-field-targets.js";
import {
  eventAccessorRead,
  eventAccessorWrite,
  isEventWritableAccessor,
} from "../lower-event-target.js";

/** Element kinds whose present values are never null or undefined. */
const NON_NULLISH_ELEMENTS: ReadonlySet<IrType["kind"]> = new Set([
  "f64",
  "string",
  "bool",
  "bigint",
  "object",
  "array",
]);

/** The reference and its read evaluate once; the write exists only in the
 * selected branch. In particular an accessor setter never runs for a kept value. */
export function lowerShortCircuitAssignment(lowerer: Lowerer, expr: ts.BinaryExpression): IrExpr {
  const nullish = expr.operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken;
  const and = expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandEqualsToken;
  const loc = locOf(expr);
  const prefix: IrStmt[] = [];
  const save = (value: IrExpr, name: string): IrExpr => {
    const local = lowerer.declareHiddenLocal(name, value.type);
    prefix.push({ kind: "varDecl", localId: local.id, init: value, loc: value.loc });
    return varRef(local.id, value.type, value.loc);
  };
  const finish = (result: IrExpr): IrExpr =>
    prefix.length === 0
      ? result
      : { kind: "seqExpr", stmts: prefix, result, type: result.type, loc };
  let target = expr.left;
  while (ts.isParenthesizedExpression(target) || ts.isNonNullExpression(target)) target = target.expression;
  let read: IrExpr;
  let storage: IrType;
  // The right side, when an element fast path already lowered it.
  let rhs: IrExpr | null = null;
  let write: (value: IrExpr) => IrStmt;
  const pageTarget = !ts.isIdentifier(target) && lowerer.pageClassPrivates.size ? pagePrivateTarget(lowerer, target, prefix) : null;
  let staticField: { id: string; type: IrType } | null = null;
  let staticAccessorField: ReturnType<typeof staticAccessorFieldTarget> = null;
  if (ts.isIdentifier(target)) {
    const binding = lowerer.resolveWritable(target);
    const undeclared =
      binding === null ? strictUndeclaredGlobalTarget(lowerer, target, locOf(target)) : null;
    if (undeclared !== null) {
      // A strict short-circuit write to a name nothing declares: a published
      // global answers its value here (the guard throws Node's ReferenceError
      // for an absent one, before the right side evaluates), the read feeds
      // the operator's own short-circuit, and the write goes back through the
      // global object.
      prefix.push(undeclared.guard);
      storage = DYN;
      read = undeclared.read;
      write = undeclared.write;
    } else {
      if (!binding)
        lowerer.rejectUnresolved(target, "short-circuit assignment to a non-writable binding");
      storage = binding.type;
      read = varRef(binding.id, binding.type, locOf(target));
      write = (value) => ({ kind: "assign", localId: binding.id, value, loc });
    }
  } else if (pageTarget) {
    // `o.#x ??= v` on a private field of a class over a page constructor: its WeakMap (page-class-base.ts).
    read = pageTarget.read;
    storage = pageTarget.storage;
    write = pageTarget.write;
  } else if (untypedPrivateAccess(lowerer, target)) {
    // `o.#x ??= v` through an untyped receiver: the private brand decides (brandedPrivateTarget).
    const t = brandedPrivateTarget(lowerer, target, prefix);
    read = t.read;
    storage = t.storage;
    write = t.write;
  } else if (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target)) {
    fenceNodeModuleMutation(lowerer, target, "assignment");
    if (ts.isElementAccessExpression(target)) fenceCopiedKeyedWrite(lowerer, target);
    if (target.questionDotToken || target.expression.kind === ts.SyntaxKind.SuperKeyword) {
      lowerer.unsupported(
        "SC1090",
        target,
        "short-circuit assignment through optional or super references",
      );
    }
    const globalKey = ts.isElementAccessExpression(target)
      ? globalSymbolKey(lowerer, target.expression, target.argumentExpression)
      : null;
    if (globalKey) {
      const key = save(globalKey, "%shortCircuitKey");
      storage = DYN;
      read = { kind: "libCall", fn: "dyn.globalSymbolGet", args: [key], type: DYN, loc };
      write = (value) => ({
        kind: "exprStmt",
        expr: { kind: "libCall", fn: "dyn.globalSymbolSet", args: [key, value], type: VOID, loc },
        loc,
      });
    } else if (
      ts.isPropertyAccessExpression(target) &&
      (staticField = staticFieldWriteTarget(lowerer, target)) !== null
    ) {
      // `C.x ??= v` on a static field named through its own class: the
      // field's module global, as the plain assignment writes it.
      const { id, type } = staticField;
      storage = type;
      read = varRef(id, type, locOf(target));
      write = (value) => ({ kind: "assign", localId: id, value, loc });
    } else if (
      ts.isPropertyAccessExpression(target) &&
      (staticAccessorField = staticAccessorFieldTarget(lowerer, target)) !== null
    ) {
      // `C.x ??= v` on a static accessor: the getter answers the test and
      // the setter runs only when it selects the right side.
      const field = staticAccessorField;
      storage = field.fieldType;
      read = lowerer.fieldGetExpr(field, locOf(target), target);
      write = (value) => lowerer.fieldSetStmt(field, value, loc, target);
    } else if (ts.isPropertyAccessExpression(target) && isEventWritableAccessor(lowerer, target)) {
      // returnValue/cancelBubble on an Event subclass instance: the
      // accessors read and write the event.
      const receiver = save(lowerer.lowerExpr(target.expression), "%shortCircuitReceiver");
      const name = target.name.text;
      storage = BOOL;
      read = eventAccessorRead(receiver, name, lowerer, loc);
      write = (value) => eventAccessorWrite(receiver, name, value, lowerer, loc);
    } else if (ts.isPropertyAccessExpression(target)) {
      const probed = tryLowerExpression(lowerer, target.expression);
      // `value.#x ??= v` on a checked-dynamic value names the brand-checked
      // field (fieldTarget), never a property called "#x".
      // A callable receiver joins this path: the identity-preserving box
      // shares the closure's own-property table, so the same keyed read and
      // write address `fn.x` exactly as a plain `fn.x = v` does
      // (callable-properties.ts).
      const keyedReceiver =
        probed?.type.kind === "dyn" && !ts.isPrivateIdentifier(target.name)
          ? probed
          : probed?.type.kind === "func" && !ts.isPrivateIdentifier(target.name)
            ? callableBox(lowerer, probed)
            : null;
      // A static the class body never declares as a field: its class value
      // or static bag (classStaticStorageOf), keyed the same way.
      const staticStorage =
        keyedReceiver === null && probed?.type.kind !== "dyn"
          ? classStaticStorageOf(lowerer, target.expression, target.name.text, loc)
          : null;
      const dynReceiver = keyedReceiver ?? staticStorage;
      if (dynReceiver !== null) {
        const receiver = save(dynReceiver, "%shortCircuitReceiver");
        const key: IrExpr = { kind: "strLit", value: target.name.text, type: STRING, loc };
        storage = DYN;
        read = { kind: "dynKeyGet", key, value: receiver, type: DYN, loc };
        write = (value) => ({
          kind: "exprStmt",
          expr: {
            kind: "libCall",
            fn: "dyn.keySet",
            args: [receiver, key, value],
            type: VOID,
            loc,
          },
          loc,
        });
      } else {
        const field = lowerer.fieldTarget(target);
        // `C.cache ??= v` through the DECLARING class's own name: the static field's module global
        // (the plain-assignment twin in lowerAssignment; subclass names and class values keep their fences).
        const staticClass = !field && (ts.isIdentifier(target.expression) || target.expression.kind === ts.SyntaxKind.ThisKeyword)
          ? lowerer.exactClassOfReceiver(target.expression) : null;
        const staticFound = staticClass ? lowerer.findStaticOn(staticClass, target.name.text) : null;
        if (staticClass && staticFound?.field !== undefined && staticFound.declarer === staticClass && !staticFound.field.readonly &&
            !staticClass.runtimeStatics) {
          const slot = staticFound.field;
          storage = slot.type;
          read = { kind: "varRef", localId: slot.globalId, type: slot.type, loc: locOf(target) };
          write = (value) => ({ kind: "assign", localId: slot.globalId, value, loc });
        } else if (field) {
          field.obj = save(field.obj, "%shortCircuitReceiver");
          read = lowerer.fieldGetExpr(field, locOf(target), target);
          storage = field.fieldType;
          const blame = target;
          write = (value) => lowerer.fieldSetStmt(field, value, loc, blame);
        } else if (probed?.type.kind === "object" && lowerer.dynConvertible(probed.type)) {
          // Inferred JS fields may live in the instance's property bag.
          // Its checked capsule writes through to the same native object.
          const receiver = save(lowerer.coerceToExpected(probed, DYN), "%shortCircuitReceiver");
          const key: IrExpr = { kind: "strLit", value: target.name.text, type: STRING, loc };
          storage = DYN;
          read = { kind: "dynKeyGet", key, value: receiver, type: DYN, loc };
          write = (value) => ({
            kind: "exprStmt",
            expr: {
              kind: "libCall",
              fn: "dyn.keySet",
              args: [receiver, key, value],
              type: VOID,
              loc,
            },
            loc,
          });
        } else if (probed?.type.kind === "jsval" && browserTarget()) {
          // A page-held receiver: the engine's own property read and write.
          const receiver = save(probed, "%shortCircuitReceiver");
          const name = target.name.text;
          storage = JSVAL;
          read = { kind: "jsOp", op: "getProp", name, args: [receiver], type: JSVAL, loc };
          write = (value) => ({
            kind: "exprStmt",
            expr: { kind: "jsOp", op: "setProp", name, args: [receiver, value], type: VOID, loc },
            loc,
          });
        } else {
          // A common field of a union receiver (several record/class arms, or
          // a probe cast over one): the held arm's own slot reads and writes,
          // joined at the declared type.
          const plan = planUnionFieldWrite(lowerer, target);
          const receiver = plan ? save(plan.receiver, "%shortCircuitReceiver") : null;
          const unionRead =
            plan && receiver ? unionMemberRead(lowerer, receiver, plan.name, loc, plan.fieldType) : null;
          if (!plan || !receiver || !unionRead) {
            lowerer.unsupported(
              "SC1090",
              target,
              "short-circuit assignment to an unsupported property",
            );
          }
          storage = plan.fieldType;
          read = unionRead;
          write = (value) => ({ kind: "block", body: plan.dispatch(receiver, value), loc });
        }
      }
    } else {
      const receiver = save(lowerer.lowerExpr(target.expression), "%shortCircuitReceiver");
      let key = lowerer.lowerExpr(target.argumentExpression);
      let keyed: KeyedFieldTarget | null = null;
      if (receiver.type.kind === "dyn" && key.kind === "strLit") {
        // A string-literal key is its own property key: the constant-key paths.
        const name = key;
        storage = DYN;
        read = { kind: "dynKeyGet", key: name, value: receiver, type: DYN, loc };
        write = (value) => ({
          kind: "exprStmt",
          expr: { kind: "libCall", fn: "dyn.keySet", args: [receiver, { ...name }, value], type: VOID, loc },
          loc,
        });
      } else if (receiver.type.kind === "dyn" && key.type.kind === "f64") {
        // A number key stays a number (ToString is pure); native dyn arrays
        // index it directly.
        const index = save(key, "%shortCircuitKey");
        const boxed = (): IrExpr => ({ kind: "dynFrom", value: index, type: DYN, loc });
        storage = DYN;
        read = { kind: "dynKeyGet", key: boxed(), value: receiver, type: DYN, loc };
        write = (value) => ({
          kind: "exprStmt",
          expr: { kind: "libCall", fn: "dyn.keySetComputed", args: [receiver, boxed(), value], type: VOID, loc },
          loc,
        });
      } else if (receiver.type.kind === "dyn") {
        key = save(
          {
            kind: "libCall",
            fn: "dyn.propertyKey",
            args: [lowerer.coerceInto(target.argumentExpression, key, DYN)],
            type: DYN,
            loc,
          },
          "%shortCircuitKey",
        );
        storage = DYN;
        read = { kind: "dynKeyGet", key, value: receiver, type: DYN, loc };
        write = (value) => ({
          kind: "exprStmt",
          expr: {
            kind: "libCall",
            fn: "dyn.keySetComputed",
            args: [receiver, key, value],
            type: VOID,
            loc,
          },
          loc,
        });
      } else if (receiver.type.kind === "array" && key.type.kind === "f64") {
        key = save(key, "%shortCircuitKey");
        storage = receiver.type.elem;
        const element = storage;
        // An element of a kept array rebuilds the assigned value: the store
        // this branch emits would take a later write through it (SC2021).
        refuseCopiedStore(lowerer, target, receiver.type.elem, expr.right);
        write = (value) => arrayValueStore(lowerer, receiver, key, value, element, loc);
        const elementLoc = locOf(target);
        // A foreign element can be any value, nullish or not.
        if (
          nullish &&
          NON_NULLISH_ELEMENTS.has(element.kind) &&
          !elementMayBeForeign(lowerer, element)
        ) {
          // Only a missing element is nullish: keep the present value or
          // store the right side, without the optional element value.
          rhs = lowerer.lowerExprExpecting(expr.right, element);
          if (typeEquals(rhs.type, element)) {
            const assigned = lowerer.declareHiddenLocal("%shortCircuitValue", element);
            const ref = varRef(assigned.id, element, loc);
            const present: IrExpr = {
              kind: "bin",
              op: "===",
              left: { kind: "arrayState", arr: receiver, index: key, type: F64, loc: elementLoc },
              right: { kind: "numLit", value: 1, type: F64, loc: elementLoc },
              type: BOOL,
              loc: elementLoc,
            };
            return finish({
              kind: "ternary",
              cond: present,
              then: { kind: "arrayGet", arr: receiver, index: key, type: element, loc: elementLoc },
              else_: {
                kind: "seqExpr",
                stmts: [{ kind: "varDecl", localId: assigned.id, init: rhs, loc }, write(ref)],
                result: ref,
                type: element,
                loc,
              },
              type: element,
              loc,
            });
          }
        }
        // `||=` keeps only a truthy number, which is always present; NaN is
        // falsy exactly like the undefined of a missing element.
        read =
          !nullish && !and && element.kind === "f64"
            ? arrayNumberRead(receiver, key, elementLoc)
            : arrayValueRead(lowerer, receiver, key, element, elementLoc);
      } else if (
        receiver.type.kind === "record" &&
        pureIndexShapeOf(lowerer, receiver.type.shapeId) !== null
      ) {
        // `timings[phase] ??= v` over a pure index-signature record
        // (`Record<string, number>`): the keyed read answers the value or
        // undefined for a missing key, and the write inserts or replaces
        // the key, exactly the two halves `o[k]` and `o[k] = v` lower to.
        const shapeId = receiver.type.shapeId;
        const indexValue = pureIndexShapeOf(lowerer, shapeId)!;
        // Any other key takes its property-key spelling first.
        if (key.type.kind !== "string") key = lowerRecordPropertyKey(lowerer, key, target.argumentExpression);
        if (key.type.kind !== "string")
          lowerer.unsupported(
            "SC1090",
            target.argumentExpression,
            "indexing records with non-string or non-number keys",
          );
        key = save(key, "%shortCircuitKey");
        const readType =
          indexValue.kind === "dyn" ? indexValue : lowerer.withUndefinedArmOf(indexValue);
        if (!readType) {
          lowerer.unsupported(
            "SC1090",
            target,
            "short-circuit assignment through this indexed receiver",
          );
        }
        storage = indexValue;
        read = { kind: "recordKeyGet", obj: receiver, shapeId, key, type: readType, loc };
        write = (value) => ({
          kind: "recordKeySet",
          obj: receiver,
          shapeId,
          key,
          value: lowerer.coerceToExpected(value, indexValue),
          loc,
        });
      } else if (
        receiver.type.kind === "record" &&
        (keyed = keyedFieldTarget(lowerer, target, false, { obj: receiver, key }))
      ) {
        // `totals[side] ??= v` through a literal-union key: the read and
        // the write dispatch over the declared fields the key can name.
        const field = keyed;
        saveKeyedFieldKey(field, save);
        storage = field.fieldType;
        read = lowerer.fieldGetExpr(field, locOf(target), target);
        write = (value) => lowerer.fieldSetStmt(field, value, loc, target);
      } else if (
        literalKeyRecord(lowerer, receiver, target.argumentExpression) !== null &&
        lowerer.mapTypeOf(lowerer.typeOf(target)) !== null
      ) {
        // A closed record through a key naming its fields
        // (`frame.transform[key] ??= tiltIdentity[key]`): the field the key
        // names, read and written as itself (literal-key-dispatch.ts).
        const recordT = literalKeyRecord(lowerer, receiver, target.argumentExpression)!;
        const record =
          receiver.type.kind === "record"
            ? receiver
            : save(lowerer.coerceInto(target.expression, receiver, recordT), "%shortCircuitRecord");
        const shapeId = recordT.shapeId,
          names = literalKeyNames(lowerer, target.argumentExpression, shapeId)!;
        const access = lowerer.mapTypeOf(lowerer.typeOf(target))!;
        key = save(lowerer.coerceInto(target.argumentExpression, key, STRING), "%shortCircuitKey");
        const savedKey = key;
        storage = access;
        read = literalKeyRead(lowerer, target, record, savedKey, shapeId, names, access, loc);
        write = (value) => literalKeyWrite(lowerer, target, record, savedKey, shapeId, names, value, loc);
      } else if (
        isJsSourceFile(ts.getSourceFileOfNode(target)) &&
        lowerer.dynConvertible(receiver.type) &&
        (receiver.type.kind === "object" || lowerer.jsDynamicMemberTarget(receiver.type))
      ) {
        // `this[key] ||= v` in JavaScript, a key the static type does not
        // declare: the property lives in the checked-dynamic view, whose
        // capsule shares the receiver's storage (a record's or array's
        // named-property store, an instance's property bag), so the read and
        // the write are the keyed operations a plain `this[key] = v` emits
        // (element-access.ts, lower-stmts.ts).
        const boxed = save(lowerer.coerceToExpected(receiver, DYN), "%shortCircuitReceiver");
        const dynKey = save(
          {
            kind: "libCall",
            fn: "dyn.propertyKey",
            args: [lowerer.coerceInto(target.argumentExpression, key, DYN)],
            type: DYN,
            loc,
          },
          "%shortCircuitKey",
        );
        storage = DYN;
        read = { kind: "dynKeyGet", key: dynKey, value: boxed, type: DYN, loc };
        write = (value) => ({
          kind: "exprStmt",
          expr: {
            kind: "libCall",
            fn: "dyn.keySetComputed",
            args: [boxed, dynKey, value],
            type: VOID,
            loc,
          },
          loc,
        });
      } else {
        lowerer.unsupported(
          "SC1090",
          target,
          "short-circuit assignment through this indexed receiver",
        );
      }
    }
  } else {
    lowerer.unsupported("SC1090", target, "short-circuit assignment to this reference");
  }
  // A required number that the data lacked (backend/llvm/missing-numbers.ts):
  // `shape.radius ??= 5` fills it in.
  const number = nullish && read.type.kind === "f64" && nativePageWithoutEngine();
  if (
    nullish &&
    !number &&
    !isUnitType(read.type) &&
    read.type.kind !== "dyn" &&
    read.type.kind !== "jsval" &&
    (read.type.kind !== "union" || !lowerer.unions.get(read.type.unionId)?.arms.some(isUnitType))
  ) {
    return finish(read);
  }
  // The write this branch emits stores the right side into the binding's
  // slot, so a kept layout would rebuild an existing value and take a later
  // write through it (SC2021), as the plain assignment's store does.
  refuseCopiedStore(lowerer, target, storage, expr.right);
  // A value written onto a page object crosses as data (the page reads its
  // fields), as a plain assignment to that member does.
  const value =
    rhs ??
    (storage.kind === "jsval"
      ? lowerer.jsvalIn(lowerer.lowerExpr(expr.right), expr.right)
      : lowerer.lowerExprExpecting(expr.right, storage));
  const assigned = lowerer.declareHiddenLocal("%shortCircuitValue", value.type);
  const ref = varRef(assigned.id, value.type, loc);
  const result = lowerer.coerceInto(expr.right, ref, read.type);
  const right: IrExpr = {
    kind: "seqExpr",
    stmts: [{ kind: "varDecl", localId: assigned.id, init: value, loc }, write(ref)],
    result,
    type: result.type,
    loc,
  };
  if (number) {
    const kept = save(read, "%shortCircuitRead");
    return finish({ kind: "ternary", cond: { kind: "libCall", fn: "num.isUndefined", args: [kept], type: BOOL, loc }, then: right, else_: kept, type: read.type, loc });
  }
  if (!nullish) {
    // Saving even a bare local matters: the RHS or an accessor setter can
    // change that binding, and the expression must still yield the value
    // selected by the original read or RHS.
    const kept = save(read, "%shortCircuitRead");
    const condition = lowerer.ensureBool(kept, target);
    return finish({
      kind: "ternary",
      cond: condition,
      then: and ? right : kept,
      else_: and ? kept : right,
      type: read.type,
      loc,
    });
  }
  if (isUnitType(read.type)) {
    prefix.push({ kind: "exprStmt", expr: read, loc });
    return finish(right);
  }
  return finish({ kind: "nullish", left: read, right, type: read.type, loc });
}

/** The value type of a pure index-signature record shape (no declared
 * fields, not a tuple), or null. */
function pureIndexShapeOf(lowerer: Lowerer, shapeId: string): IrType | null {
  const shape = lowerer.shapes.get(shapeId);
  if (!shape || shape.tuple || shape.fields.length > 0 || !shape.indexValue) return null;
  return shape.indexValue;
}
