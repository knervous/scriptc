/* Record tables: a record shape's fields as constants (ScrRecordTable, ScrRecordType and ScrRecordFieldOps in scr_fields.h),
 * which the runtime reads to make the record's untyped view, to store a changed view and to turn untyped values into records
 * of the shape. Everything is per type or per shape and has no code of its own but a jump into the runtime. */
import { undefinedArmTag } from "../../ir/analysis.js";
import { isRefCounted, KEY_ORDER_FIELD, shapeKeyOrders, typeKey, type IrRecordShape, type IrType } from "../../ir/ir.js";
import { mangleRecordNew, mangleRecordStruct } from "../mangle.js";
import { BlockBuilder } from "./blocks.js";
import { boxedUndefined, checkedConversionKey, unsetIsUndefined } from "./dyn.js";
import { registerContentReplay } from "./emit-journal.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { fieldBox, SLOT, tableRef } from "./field-tables.js";
import { missingNumberStays, undefinedNumber } from "./missing-numbers.js";
import { FN_ATTRS, llFieldType, loadStructField, releaseSym, traceAdapter, vAdapters } from "./shapes.js";

type RecordField = IrRecordShape["fields"][number];

/** What a table is for:
 * - view: the record as an untyped value, read and written;
 * - check and match: an untyped value turned into the record, or asked whether it could be;
 * - keep-check and keep-match: the same where a native reference of another layout is refused (`preserveRefs`);
 * - sole: keep-check for the entries of a collection that takes them without copying (dyn.ts soleOwnerGuard).
 * The view's table does for check and match where the program stores through untyped views. */
export type RecordTableUse = "view" | "check" | "match" | "keep-check" | "keep-match" | "sole";

/** Whether an untyped view can find a record without this field. */
export function mayBeAbsent(host: LlvmEmitterContext, field: { type: IrType; optional?: boolean }): boolean {
  return (field.type.kind === "union" && undefinedArmTag(field.type, host.unionsById) >= 0) || (field.optional === true && field.type.kind === "dyn") || unsetIsUndefined(field.type);
}

/** The fields of a record in one of its key orders, without the field that tells the order. */
export function fieldsInOrder(shape: IrRecordShape, order: readonly string[]): RecordField[] {
  const byName = new Map(shape.fields.map((field) => [field.name, field])), inOrder = new Set(order);
  return [...order.map((name) => byName.get(name)).filter((field) => field !== undefined), ...shape.fields.filter((field) => !inOrder.has(field.name) && field.name !== KEY_ORDER_FIELD)];
}

/** The functions of a view's field: its untyped value, and whether its slot holds none. */
function viewOps(host: LlvmEmitterContext, sym: string, t: IrType, optional: boolean): { box: string; absent: string | null } {
  const inline = host.inlineUnions.record(t);
  let box: string, absent: string | null = null;
  if (inline) {
    box = `@${sym}_box`;
    const B = new BlockBuilder();
    B.terminate(`ret ptr ${host.streamTypedRefBoxValue(B, t, loadStructField(B, host.sizeType, "%slot", t, true))}`);
    host.resolveThunkDefs.push(`define internal ptr ${box}(ptr %slot) unnamed_addr ${FN_ATTRS} { ; a record field's value`, B.render(), `}`, ``);
  } else box = fieldBox(host, t);
  if (mayBeAbsent(host, { type: t, optional })) {
    absent = `@${sym}_absent`;
    const B = new BlockBuilder();
    const value = loadStructField(B, host.sizeType, "%slot", t, inline);
    let unset: string;
    if (t.kind === "union") unset = host.fieldAbsentTestIn(B, value, t.unionId, true);
    else if (missingNumberStays(t)) unset = undefinedNumber(B, value);
    else if (unsetIsUndefined(t)) {
      const boxed = t.kind === "dyn" ? value : host.streamTypedRefBoxValue(B, t, value);
      unset = boxedUndefined(host.sizeType, B, boxed);
      if (t.kind !== "dyn") B.line(`call void ${releaseSym(host.shapeHost, { kind: "dyn" })}(ptr ${boxed})`);
    } else {
      unset = B.tmp();
      B.line(`${unset} = icmp eq ptr ${value}, ${host.dynAbsentRef()}`);
    }
    B.terminate(`ret i1 ${unset}`);
    host.resolveThunkDefs.push(`define internal zeroext i1 ${absent}(ptr %slot) unnamed_addr ${FN_ATTRS} { ; whether a record has no such field`, B.render(), `}`, ``);
  }
  return { box, absent };
}

/** `@constant`: the ScrRecordFieldOps of the record fields that hold a `t`. `optional` is an untyped field that may be absent. */
function recordFieldOps(host: LlvmEmitterContext, t: IrType, optional: boolean, use: RecordTableUse): string {
  const key = `${use}:${checkedConversionKey(t)}${optional ? "?" : ""}`;
  const known = host.resolveThunks.get(`rfops:${key}`);
  if (known !== undefined) return `@${known}`;
  const sym = host.contentSymbol("sc_rfops_", key);
  host.resolveThunks.set(`rfops:${key}`, sym);
  host.journal?.allocated(sym, "recordFieldOps", [t, optional, use]);
  const { box, absent } = use === "view" ? viewOps(host, sym, t, optional) : { box: null, absent: null };
  const matches = use === "view" ? !host.liveViewsReadOnly : use === "match" || use === "keep-match";
  const checks = use === "view" ? !host.liveViewsReadOnly : !matches;
  const keeps = use === "keep-match" || use === "keep-check" || use === "sole";
  const match = matches && t.kind !== "dyn" ? `@${host.dyn.fieldMatch(t, keeps)}` : null;
  let check: string | null = null, release: string | null = null, missing: string | null = null, sole: string | null = null;
  if (checks) {
    check = `@${host.dyn.dynCheckHelper(t, keeps, use === "sole")}`;
    if (isRefCounted(t)) release = releaseSym(host.shapeHost, t);
    if (use === "sole") sole = host.dyn.soleOwnerText(t);
    if (t.kind === "union" && undefinedArmTag(t, host.unionsById) >= 0) missing = host.absentInstanceRef(t.unionId);
    else if (optional) missing = host.dynAbsentRef();
  }
  const slot = SLOT[host.inlineUnions.record(t) ? "union" : t.kind === "dyn" ? "dyn" : (llFieldType(t, false) as "ptr" | "double" | "i8")];
  const ref = (target: string | null): string => tableRef(host, sym, target);
  host.resolveThunkDefs.push(
    `@${sym} = internal constant [8 x i32] [${ref(box)}, ${ref(check)}, ${ref(release)}, i32 ${slot + (host.dyn.readsHeld(t) ? 1 << 8 : 0) + (missingNumberStays(t) ? 1 << 16 : 0)}, ${ref(match)}, ${ref(absent)}, ${ref(missing)}, ${ref(sole)}], align 4`,
    ``,
  );
  host.journal?.built();
  return `@${sym}`;
}

/** `@constant`: the ScrRecordTable of a record shape's fields in its key order `order`. */
export function recordTable(host: LlvmEmitterContext, shapeId: string, asked: RecordTableUse, order = 0): string {
  const use = (asked === "check" || asked === "match") && !host.liveViewsReadOnly ? "view" : asked;
  const key = `${use}:${order}:${shapeId}`;
  const known = host.resolveThunks.get(`rtable:${key}`);
  if (known !== undefined) return `@${known}`;
  const sym = host.contentSymbol("sc_rtable_", key);
  host.resolveThunks.set(`rtable:${key}`, sym);
  host.journal?.allocated(sym, "recordTable", [shapeId, use, order]);
  const shape = host.recordsById.get(shapeId)!, struct = mangleRecordStruct(shapeId), base = host.nullableUnions.fieldBase(shapeId);
  const fields = fieldsInOrder(shape, shapeKeyOrders(shape)[order]!);
  const entries = fields.map((field) => {
    const ops = recordFieldOps(host, field.type, field.optional === true && field.type.kind === "dyn", use);
    return `{ i32, i32, i32 } { ${tableRef(host, sym, host.internLiteral(field.name))}, ${tableRef(host, sym, ops)}, i32 ptrtoint (ptr getelementptr (%${struct}, ptr null, i64 0, i32 ${shape.fields.indexOf(field) + base}) to i32) }`;
  });
  const type = `[${fields.length} x { i32, i32, i32 }]`;
  host.resolveThunkDefs.push(`@${sym} = internal constant { i32, ${type} } { i32 ${fields.length}, ${type} [${entries.join(", ")}] }, align 4`, ``);
  host.journal?.built();
  return `@${sym}`;
}

/** The bytes of a record from its first field to its end, as two `i32` constants. */
export function recordSpan(host: LlvmEmitterContext, shape: IrRecordShape): { at: string; end: string } {
  const struct = mangleRecordStruct(shape.id);
  const end = `i32 ptrtoint (ptr getelementptr (%${struct}, ptr null, i64 1) to i32)`;
  if (shape.fields.length === 0 && !shape.indexValue) return { at: end, end };
  return { at: `i32 ptrtoint (ptr getelementptr (%${struct}, ptr null, i64 0, i32 ${host.nullableUnions.fieldBase(shape.id)}) to i32)`, end };
}

/** Writes `@<sym>_type`, the ScrRecordType of one of a shape's conversions. `self` is the conversion, and the rest what
 * only a check needs (dyn.ts recordCheckHelper). */
export function recordType(
  host: LlvmEmitterContext,
  sym: string,
  shape: IrRecordShape,
  use: Exclude<RecordTableUse, "view">,
  self: string,
  flags: { wrapped: boolean; recursive: boolean },
  check: { want: string; names: { names: string; lens: string } } | null,
): string {
  const t: IrType = { kind: "record", shapeId: shape.id }, key = typeKey(t), name = `${sym}_type`;
  const ref = (target: string | null): string => tableRef(host, name, target);
  const rc = check === null ? null : vAdapters(host.shapeHost, t);
  const { at, end } = recordSpan(host, shape);
  const bits = (use.startsWith("keep") || use === "sole" ? 1 : 0) + (flags.wrapped ? 2 : 0) + (flags.recursive ? 4 : 0) + (check !== null && traceAdapter(host.shapeHost, t) !== null ? 8 : 0) + (shape.freezable ? 16 : 0);
  const entries = [
    ref(host.cstr(key)),
    `i32 ${Buffer.byteLength(key, "utf8")}`,
    ref(`@${self}`),
    ref(recordTable(host, shape.id, use)),
    `i32 ${bits}`,
    ...(check === null ? [] : [ref(check.want), ref(`@${mangleRecordNew(shape.id)}`), ref(rc!.retain), ref(rc!.release), ref(check.names.names), ref(check.names.lens), `i32 ${shape.fields.length}`, at, end]),
  ];
  host.resolveThunkDefs.push(`@${name} = internal constant [${entries.length} x i32] [${entries.join(", ")}], align 4`, ``);
  return `@${name}`;
}

export function registerRecordTableReplays(): void {
  registerContentReplay("recordFieldOps", (host, args) => recordFieldOps(host, args[0] as IrType, args[1] as boolean, args[2] as RecordTableUse).slice(1));
  registerContentReplay("recordTable", (host, args) => recordTable(host, args[0] as string, args[1] as RecordTableUse, args[2] as number).slice(1));
}
