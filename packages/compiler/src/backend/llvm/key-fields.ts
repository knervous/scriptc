/* A TypeScript class's declared fields by a computed key, from its field table.
 *
 * The class's tables for `value[key]` and `value[key] = stored` (frontend/lowering/class-key-tables.ts) have an arm per field.
 * Here the arms are one call (scr_class_field_read, scr_class_field_write) that finds the field in the table of the instance's
 * class, the inherited ones too, and a field costs its 12 bytes there. Its operations are one constant per type and layout.
 *
 * An arm the table can't do (a store into an int32 field, a member that only refuses) keeps its compare, and its field has no
 * operation of that kind in the table.
 *
 * Builds for size alone (`smallCode`, frontend/browser-target.ts keyFieldTables): a search costs more than a compare in a tight
 * loop, so other builds keep the arms. */
import type { IrExpr, IrStmt, IrType } from "../../ir/ir.js";
import { DYN, isRefCounted } from "../../ir/ir.js";
import { BlockBuilder } from "./blocks.js";
import { classFieldTableOf, numberedClass } from "./class-capsules.js";
import { classFieldIndex, classStructSym, type LlClassMeta } from "./classes.js";
import { llvmCommentText } from "./common.js";
import { checkedConversionKey } from "./dyn.js";
import { registerContentReplay } from "./emit-journal.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { classFieldValueBody, classViewFields } from "./expr-stream-bridges.js";
import { fieldBox, SLOT, tableRef } from "./field-tables.js";
import { inlineFieldTail } from "./inline-arrays.js";
import { comparedName, usable } from "./key-runs.js";
import { FN_ATTRS, llFieldType, loadStructField, releaseSym, vAdapters } from "./shapes.js";
import { emitStringInputs } from "./string-lifetimes.js";
import { keyFieldTables } from "../../frontend/browser-target.js";
import { emitUnionPeek, emitUnionTag } from "./union-repr.js";

const TABLES = "%dyn.class.keys";

type Field = LlClassMeta["def"]["fields"][number];
type FieldArm =
  | { readonly kind: "read"; readonly className: string; readonly field: string }
  | { readonly kind: "write"; readonly className: string; readonly field: string; readonly shared: boolean };

const isLocal = (e: IrExpr | undefined, id: string): boolean => e?.kind === "varRef" && e.localId === id;

/** The arm of a declared field: `if (key === "x") return receiver.x` or `if (key === "x") { receiver.x = stored; return; }`. */
function fieldArm(statement: IrStmt): FieldArm | null {
  if (statement.kind !== "if" || statement.else_) return null;
  const name = comparedName(statement.cond)?.name, [first, second] = statement.then;
  if (name === undefined || first === undefined || statement.then.length > 2) return null;
  if (first.kind === "return" && second === undefined && first.value?.type.kind === "dyn") {
    const value = first.value, at = value.kind === "dynFrom" && value.fnName === undefined && value.fnLength === undefined ? value.value : value;
    return at.kind === "fieldGet" && isLocal(at.obj, "p.receiver") && at.field === name ? { kind: "read", className: at.className, field: name } : null;
  }
  if (first.kind !== "fieldSet" || second?.kind !== "return" || !isLocal(first.obj, "p.receiver") || first.field !== name) return null;
  const { value, className } = first;
  if (isLocal(value, "p.1") && value.type.kind === "dyn") return { kind: "write", className, field: name, shared: false };
  return value.kind === "dynCheck" && isLocal(value.value, "p.1") && value.value.type.kind === "dyn" && !value.preserveRefs && !value.adopt && !value.exact && !value.partialView &&
    value.inferredSite === undefined && value.origin === undefined && value.pathIndex === undefined
    ? { kind: "write", className, field: name, shared: value.shared === true } : null;
}

interface KeyedFields {
  /** Whether the program has tables for computed members at all. */
  readonly any: boolean;
  /** The arms by class and field. */
  readonly read: ReadonlySet<string>;
  readonly write: ReadonlyMap<string, FieldArm & { kind: "write" }>;
}
const keyedFields = new WeakMap<object, KeyedFields>();
const at = (className: string, field: string): string => `${className}\0${field}`;

function keyedOf(host: LlvmEmitterContext): KeyedFields {
  let keyed = keyedFields.get(host.mod);
  if (keyed === undefined) {
    const read = new Set<string>(), write = new Map<string, FieldArm & { kind: "write" }>();
    let any = false;
    for (const fn of host.mod.functions) {
      if (!fn.name.startsWith(TABLES)) continue;
      any = true;
      for (const statement of fn.body) {
        const arm = fieldArm(statement);
        if (arm?.kind === "read") read.add(at(arm.className, arm.field));
        else if (arm) write.set(at(arm.className, arm.field), arm);
      }
    }
    keyed = { any, read, write };
    keyedFields.set(host.mod, keyed);
  }
  return keyed;
}

/** The arm of a field in the tables of the class or of the base that it inherits the field from. */
function armFor<T>(host: LlvmEmitterContext, meta: LlClassMeta, field: string, find: (key: string) => T | undefined): T | undefined {
  for (let from: LlClassMeta | undefined = meta; from; from = from.def.base === undefined ? undefined : host.classMeta.get(from.def.base)) {
    const found = find(at(from.def.name, field));
    if (found !== undefined) return found;
  }
  return undefined;
}

type Layout = "plain" | "union" | "nullable" | "int32" | "own";
function layoutOf(host: LlvmEmitterContext, meta: LlClassMeta, field: Field): Layout {
  const name = meta.def.name;
  if (inlineFieldTail(host, name, field.name) !== undefined || classFieldIndex(meta, field.name, "compressed").compressed) return "own";
  if (host.int32Slots.isField(name, field.name)) return "int32";
  if (host.inlineUnions.classField(name, field.name)) return "union";
  if (host.nullableFields.get(name, field.name)) return "nullable";
  const type = llFieldType(field.type, false);
  return type === "ptr" || type === "double" || type === "i8" ? "plain" : "own";
}

/** What the table does for a field: whether it reads it, and the conversion a store takes ("held" shares its source). */
function usesOf(host: LlvmEmitterContext, meta: LlClassMeta, field: Field): { read: boolean; write: "plain" | "held" | null } {
  const keyed = keyedOf(host), layout = layoutOf(host, meta, field);
  const write = layout === "own" || layout === "int32" ? undefined : armFor(host, meta, field.name, (key) => keyed.write.get(key));
  return { read: armFor(host, meta, field.name, (key) => keyed.read.has(key) || undefined) === true, write: write === undefined ? null : write.shared ? "held" : "plain" };
}

/** `@constant`: the ScrFieldOps of `meta`'s field, one for every field with its type, layout and uses; null for none. */
function keyedFieldOps(host: LlvmEmitterContext, meta: LlClassMeta, field: Field): string | null {
  const t = field.type, layout = layoutOf(host, meta, field), { read, write } = usesOf(host, meta, field);
  if (!read && write === null) return null;
  const key = `${layout === "own" ? `${meta.def.name}.${field.name}` : checkedConversionKey(t)}:${layout}:${read}:${write}`;
  const known = host.resolveThunks.get(`kops:${key}`);
  if (known !== undefined) return `@${known}`;
  const sym = host.contentSymbol("sc_kops_", key);
  host.resolveThunks.set(`kops:${key}`, sym);
  host.journal?.allocated(sym, "keyedFieldOps", [meta.def.name, field.name]);
  const define = (name: string, head: string, body: (B: BlockBuilder) => void): string => {
    const B = new BlockBuilder();
    body(B);
    host.resolveThunkDefs.push(`define internal ptr @${sym}_${name}(${head}) unnamed_addr ${FN_ATTRS} { ; a field's ${llvmCommentText(name)}`, B.render(), `}`, ``);
    return `@${sym}_${name}`;
  };
  const nullable = layout === "nullable" ? host.nullableFields.get(meta.def.name, field.name)! : null;
  let box: string | null = null, check: string | null = null, release: string | null = null;
  if (read) {
    if (layout === "plain") box = fieldBox(host, t);
    else if (layout === "own") box = define("box", "ptr %p", (B) => classFieldValueBody(host, B, meta, field));
    else if (layout === "union") box = define("box", "ptr %slot", (B) => B.terminate(`ret ptr ${host.streamTypedRefBoxValue(B, t, loadStructField(B, host.sizeType, "%slot", t, true))}`));
    else if (layout === "int32") box = define("box", "ptr %slot", (B) => {
      const raw = B.tmp(), value = B.tmp();
      B.line(`${raw} = load i32, ptr %slot`);
      B.line(`${value} = sitofp i32 ${raw} to double`);
      B.terminate(`ret ptr ${host.streamTypedRefBoxValue(B, t, value)}`);
    });
    else box = define("box", "ptr %v", (B) => {
      const missing = host.unionsById.get(nullable!.unionId)!.arms[nullable!.unitTag]!.kind === "undefinedT";
      const none = B.tmp(), unit = B.newLabel("f.none"), ref = B.newLabel("f.ref");
      B.line(`${none} = icmp eq ptr %v, null`);
      B.condBr(none, unit, ref);
      B.startBlock(unit);
      const value = B.tmp();
      host.declare(`declare ptr @${missing ? "scr_dyn_undefined" : "scr_dyn_new_null"}()`);
      B.line(`${value} = call ptr @${missing ? "scr_dyn_undefined" : "scr_dyn_new_null"}()`);
      if (missing) {
        host.declare(`declare ptr @scr_dyn_retain_v(ptr)`);
        B.line(`call ptr @scr_dyn_retain_v(ptr ${value})`);
      }
      B.terminate(`ret ptr ${value}`);
      B.startBlock(ref);
      B.terminate(`ret ptr ${host.streamTypedRefBoxValue(B, nullable!.arm, "%v")}`);
    });
  }
  if (write !== null && t.kind !== "dyn") {
    check = `@${write === "held" ? host.dyn.dynCheckAdoptingHelper(t, false, true) : host.dyn.dynCheckHelper(t)}`;
    const held: IrType = nullable?.arm ?? t;
    if (isRefCounted(held)) release = releaseSym(host.shapeHost, held);
    if (nullable) {
      const checked = check;
      check = define("check", "ptr %d, ptr %path", (B) => {
        const value = B.tmp(), pending = B.tmp(), failed = B.newLabel("f.failed"), made = B.newLabel("f.made");
        host.declare(`declare zeroext i1 @scr_exc_pending()`);
        B.line(`${value} = call ptr ${checked}(ptr %d, ptr %path)`);
        B.line(`${pending} = call zeroext i1 @scr_exc_pending()`);
        B.condBr(pending, failed, made);
        B.startBlock(failed);
        B.terminate(`ret ptr null`);
        B.startBlock(made);
        const repr = host.nullableUnions.get(nullable.unionId);
        const tag = emitUnionTag(B, repr, value), isRef = B.tmp(), payload = emitUnionPeek(B, repr, value), ref = B.tmp(), kept = B.tmp();
        B.line(`${isRef} = icmp eq i32 ${tag}, ${nullable.refTag}`);
        B.line(`${ref} = select i1 ${isRef}, ptr ${payload}, ptr null`);
        B.line(`${kept} = call ptr ${vAdapters(host.shapeHost, nullable.arm).retain}(ptr ${ref})`);
        B.line(`call void ${releaseSym(host.shapeHost, t)}(ptr ${value})`);
        B.terminate(`ret ptr ${kept}`);
      });
    }
  }
  const slot = SLOT[layout === "own" ? "own" : layout === "union" || layout === "int32" ? "union" : layout === "nullable" ? "ptr" : t.kind === "dyn" ? "dyn" : (llFieldType(t, false) as "ptr" | "double" | "i8")];
  host.resolveThunkDefs.push(`@${sym} = internal constant { i32, i32, i32, i32 } { ${tableRef(host, sym, box)}, ${tableRef(host, sym, check)}, ${tableRef(host, sym, release)}, i32 ${slot} }, align 4`, ``);
  host.journal?.built();
  return `@${sym}`;
}

/** The entries of a TypeScript class's field table, or null in a program that never names a member by a computed key: in the
 * order of their names' lengths, each with its name's length above its offset (SCR_FIELDS_BY_LENGTH), so a search reads
 * only the names of the key's length. */
export function keyedFieldEntries(host: LlvmEmitterContext, table: string, meta: LlClassMeta, fields: readonly Field[]): string[] | null {
  if (!keyFieldTables() || !keyedOf(host).any) return null;
  const length = (field: Field): number => Buffer.byteLength(field.name, "utf8");
  return [...fields].sort((a, b) => length(a) - length(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).map((field) => {
    const ops = keyedFieldOps(host, meta, field);
    const named = `i32 ${(Math.min(length(field), 255) << 24) | 0}`;
    const offset = ops === null || layoutOf(host, meta, field) === "own" ? named
      : `i32 add (${named}, i32 ptrtoint (ptr getelementptr (%${classStructSym(meta.def.name)}, ptr null, i64 0, i32 ${classFieldIndex(meta, field.name).index}) to i32))`;
    return `{ i32, i32, i32 } { ${tableRef(host, table, host.internLiteral(field.name))}, ${tableRef(host, table, ops)}, ${offset} }`;
  });
}

/** `if (<a declared field has this name>) <the base's table>`: the fields a class inherits (class-key-tables.ts). */
const isInherited = (statement: IrStmt | undefined): boolean =>
  statement?.kind === "if" && statement.cond.kind === "libCall" && statement.cond.fn === "dyn.classFieldHas" && statement.then.length === 1 &&
  (statement.then[0]!.kind === "return" && statement.then[0]!.value?.kind === "call" || statement.then[0]!.kind === "block");

/** Emits the fields' arms that start at `stmts[start]`; the number of statements they are, 0 when there are none. */
export function emitFieldArms(host: LlvmEmitterContext, stmts: readonly IrStmt[], start: number): number {
  if (!keyFieldTables() || !host.currentFunctionName.startsWith(TABLES) || !usable(host)) return 0;
  const first = fieldArm(stmts[start]!);
  if (first === null && !isInherited(stmts[start])) return 0;
  const fn = host.fnByName.get(host.currentFunctionName)!, receiver = fn.locals.find((local) => local.id === "p.receiver")?.type;
  const meta = receiver?.kind === "object" ? host.classMeta.get(receiver.className) : undefined;
  // The class's table, which its boxing function registers (class-capsules.ts): the helper runs for its instances alone.
  if (meta === undefined || meta.def.tracksOwnFields || fn.params[0]?.localId !== "p.0" || meta.root.def.name === "%Error" ||
    numberedClass(host, receiver!) === null) return 0;
  const table = classFieldTableOf(host, meta);
  if (table === null) return 0;
  const kind = fn.params.some((p) => p.localId === "p.1") ? "write" : "read";
  const fields = new Map(classViewFields(meta).map((field) => [field.name, field]));
  const tabled = (name: string): boolean => {
    const field = fields.get(name), uses = field && usesOf(host, meta, field);
    return kind === "read" ? uses?.read === true : uses !== undefined && uses.write !== null;
  };
  let end = start;
  const kept: IrStmt[] = [];
  for (; end < stmts.length; end++) {
    const arm = fieldArm(stmts[end]!);
    if (arm === null || arm.kind !== kind) break;
    if (!tabled(arm.field)) kept.push(stmts[end]!);
  }
  const armed = end - start;
  const inherited = isInherited(stmts[end]) && [...fields.keys()].every(tabled);
  if (armed === kept.length && !inherited) return 0;
  for (const statement of kept) host.emitStmt(statement);
  const { B } = host, loc = stmts[start]!.loc;
  const local = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: fn.params.find((p) => p.localId === id)!.type, loc });
  const key = fn.params.find((p) => p.type.kind === "string")!.localId;
  const [name] = emitStringInputs(host, [local(key)]);
  const self = host.emitReadReceiver({ kind: "varRef", localId: "p.receiver", type: receiver!, loc }).name;
  const answer = B.tmp(), found = B.tmp(), hit = B.newLabel("field"), join = B.newLabel("none");
  if (kind === "read") {
    host.declare(`declare ptr @scr_class_field_read(ptr, ptr, ptr)`);
    B.line(`${answer} = call ptr @scr_class_field_read(ptr ${self}, ptr ${name!.name}, ptr ${table})`);
    B.line(`${found} = icmp ne ptr ${answer}, null`);
    B.condBr(found, hit, join);
    B.startBlock(hit);
    const value: IrExpr = { kind: "dynFrom", value: local(key), type: DYN, loc }, outer = host.keyRunAccess;
    host.keyRunAccess = { at: value, emit: () => answer };
    try { host.emitBlock([{ kind: "return", value, loc }]); } finally { host.keyRunAccess = outer; }
  } else {
    host.declare(`declare zeroext i1 @scr_class_field_write(ptr, ptr, ptr, ptr)`);
    const stored = host.emitReadReceiver(local("p.1")).name;
    B.line(`${answer} = call zeroext i1 @scr_class_field_write(ptr ${self}, ptr ${name!.name}, ptr ${stored}, ptr ${table})`);
    B.condBr(answer, hit, join);
    B.startBlock(hit);
    host.emitPendingCheck();
    host.emitBlock([{ kind: "return", value: fn.returnType.kind === "bool" ? { kind: "boolLit", value: true, type: fn.returnType, loc } : null, loc }]);
  }
  B.startBlock(join);
  return armed + (inherited ? 1 : 0);
}

export function registerKeyFieldReplays(): void {
  registerContentReplay("keyedFieldOps", (host, args) => {
    const meta = host.classMeta.get(args[0] as string)!;
    return keyedFieldOps(host, meta, meta.def.fields.find((field) => field.name === args[1])!)!.slice(1);
  });
}
