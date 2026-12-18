/* Field tables: the constants a class's views are built from (ScrDynTypedBagClassOps, ScrField and ScrFieldOps in
 * scr_fields.h), in place of a function per class that names every field. record-tables.ts has the records'.
 *
 * A field is its name, its offset and its type's operations, and the operations are one constant per type however many
 * fields have it. Everything a table points at is a distance from the table's own start (tableRef), so a table has no
 * addresses for the loader to fix and lies in the program's read-only part. */
import { InternalCompilerError } from "../../errors.js";
import { isRefCounted, type IrType } from "../../ir/ir.js";
import { BlockBuilder } from "./blocks.js";
import { classFieldIndex, classStructSym, type LlClassMeta } from "./classes.js";
import { llvmCommentText } from "./common.js";
import { checkedConversionKey } from "./dyn.js";
import { registerContentReplay } from "./emit-journal.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { inlineFieldTail } from "./inline-arrays.js";
import { FN_ATTRS, llFieldType, releaseSym } from "./shapes.js";

/** A ScrRef in the constant `@table` to `target`, or to nothing. A function of the runtime may come from outside the shared
 * library a program is linked into, as ELF sees it, which refuses the distance to it: its equivalent is then a stub inside. */
export function tableRef(host: Pick<LlvmEmitterContext, "sizeType">, table: string, target: string | null): string {
  if (target === null) return "i32 0";
  if (host.sizeType === "i32") return `i32 ptrtoint (ptr ${target} to i32)`;
  return `i32 trunc (i64 sub (i64 ptrtoint (ptr ${target.startsWith("@scr_") ? `dso_local_equivalent ${target}` : target} to i64), i64 ptrtoint (ptr @${table} to i64)) to i32)`;
}

/** SCR_SLOT_*: how a field's native slot holds its value. An untyped field's is SCR_SLOT_DYN. */
export const SLOT = { ptr: 0, double: 1, i8: 2, own: 3, dyn: 4, union: 5 } as const;

/** The slot of a field that holds its type's plain native value, or null for one with a layout of its own: an int32, a
 * 32-bit reference, an inline union, a nullable instance or an inline array. */
export function plainSlot(host: LlvmEmitterContext, meta: LlClassMeta, field: LlClassMeta["def"]["fields"][number]): "ptr" | "double" | "i8" | null {
  const name = meta.def.name;
  if (
    inlineFieldTail(host, name, field.name) !== undefined ||
    host.int32Slots.isField(name, field.name) ||
    host.inlineUnions.classField(name, field.name) ||
    host.nullableFields.get(name, field.name) ||
    classFieldIndex(meta, field.name, "compressed").compressed
  )
    return null;
  const type = llFieldType(field.type, false);
  return type === "ptr" || type === "double" || type === "i8" ? type : null;
}

/** The function that answers the untyped value of a field's plain `t`. */
export function fieldBox(host: LlvmEmitterContext, t: IrType): string {
  const key = checkedConversionKey(t);
  const known = host.resolveThunks.get(`fbox:${key}`);
  if (known !== undefined) return `@${known}`;
  const sym = host.contentSymbol("sc_fbox_", key);
  host.resolveThunks.set(`fbox:${key}`, sym);
  host.journal?.allocated(sym, "fieldBox", [t]);
  const slot = llFieldType(t, false);
  const B = new BlockBuilder();
  B.terminate(`ret ptr ${host.streamTypedRefBoxValue(B, t, "%v")}`);
  host.resolveThunkDefs.push(`define internal ptr @${sym}(${slot === "i8" ? "i1 zeroext" : slot} %v) unnamed_addr ${FN_ATTRS} { ; a field's value`, B.render(), `}`, ``);
  host.journal?.built();
  return `@${sym}`;
}

/** `@constant`: the ScrFieldOps of the fields that hold a plain `t`. */
function fieldOps(host: LlvmEmitterContext, t: IrType): string {
  const key = checkedConversionKey(t);
  const known = host.resolveThunks.get(`fops:${key}`);
  if (known !== undefined) return `@${known}`;
  const sym = host.contentSymbol("sc_fops_", key);
  host.resolveThunks.set(`fops:${key}`, sym);
  host.journal?.allocated(sym, "fieldOps", [t]);
  const slot = llFieldType(t, false) as "ptr" | "double" | "i8";
  // Nothing stores through the views of a program that only reads them.
  const stores = !host.liveViewsReadOnly;
  const check = stores ? `@${host.dyn.dynCheckHelper(t)}` : null;
  const release = stores && isRefCounted(t) ? releaseSym(host.shapeHost, t) : null;
  host.resolveThunkDefs.push(
    `@${sym} = internal constant { i32, i32, i32, i32 } { ${tableRef(host, sym, fieldBox(host, t))}, ${tableRef(host, sym, check)}, ${tableRef(host, sym, release)}, i32 ${SLOT[t.kind === "dyn" ? "dyn" : slot]} }, align 4`,
    ``,
  );
  host.journal?.built();
  return `@${sym}`;
}

/** The `ScrField` entries of `fields` for the table `@table`, in order. `own` writes the body of a function that answers
 * the untyped value of a field with a layout of its own from the instance `%p`. */
export function fieldEntries(
  host: LlvmEmitterContext,
  table: string,
  meta: LlClassMeta,
  fields: LlClassMeta["def"]["fields"],
  own: (B: BlockBuilder, field: LlClassMeta["def"]["fields"][number]) => void,
): string[] {
  const struct = classStructSym(meta.def.name);
  return fields.map((field, i) => {
    const slot = plainSlot(host, meta, field);
    let ops: string, offset = "i32 0";
    if (slot === null) {
      // The untyped members' tables count on finding every untyped field here (frontend/lowering/class-key-tables.ts).
      if (field.type.kind === "dyn") throw new InternalCompilerError(`the untyped field ${meta.def.name}.${field.name} has a layout of its own`);
      ops = `@${table}_f${i}`;
      const B = new BlockBuilder();
      own(B, field);
      host.resolveThunkDefs.push(
        `define internal ptr ${ops}_box(ptr %p) unnamed_addr ${FN_ATTRS} { ; a field of ${llvmCommentText(meta.def.name)}`,
        B.render(),
        `}`,
        ``,
        `${ops} = internal constant { i32, i32, i32, i32 } { ${tableRef(host, ops.slice(1), `${ops}_box`)}, i32 0, i32 0, i32 ${SLOT.own} }, align 4`,
        ``,
      );
    } else {
      ops = fieldOps(host, field.type);
      const { index } = classFieldIndex(meta, field.name);
      offset = `i32 ptrtoint (ptr getelementptr (%${struct}, ptr null, i64 0, i32 ${index}) to i32)`;
    }
    return `{ i32, i32, i32 } { ${tableRef(host, table, host.internLiteral(field.name))}, ${tableRef(host, table, ops)}, ${offset} }`;
  });
}

export function registerFieldTableReplays(): void {
  registerContentReplay("fieldBox", (host, args) => fieldBox(host, args[0] as IrType).slice(1));
  registerContentReplay("fieldOps", (host, args) => fieldOps(host, args[0] as IrType).slice(1));
}
