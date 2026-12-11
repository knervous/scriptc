/* A run of statements that compare one string with one name after another and do the same thing for each, as data.
 *
 * The generated table of a class's members for `value[key]` (frontend/lowering/class-key-tables.ts) is such a run: an arm per
 * field loads it or stores it, an arm per method answers the method's function value. Emitted as a constant array of names, a
 * search (scr_key_index) and one arm that takes its field's offset or its closure from a second array, a name costs 8 bytes
 * and what its arm needs 4 to 16, where the compare and the arm were 40 to 60, and the tables of one class for reads, writes and
 * Reflect share the arrays. A chain of `key === "a" || key === "b"` searches the same way.
 *
 * Only names compared with a local string, so no compare can change what the next one sees. */
import { createHash } from "node:crypto";
import type { IrExpr, IrStmt } from "../../ir/ir.js";
import { mangleFnClosure } from "../mangle.js";
import { classFieldIndex, classStructSym } from "./classes.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { emitStringInputs } from "./string-lifetimes.js";
import { blockAddress, blockSlot } from "./thread-block.js";

/** Below this many names the compares stay. */
const MIN_RUN = 3;

type If = Extract<IrStmt, { kind: "if" }>;
type FieldGet = Extract<IrExpr, { kind: "fieldGet" }>;
type FieldSet = Extract<IrStmt, { kind: "fieldSet" }>;
type Arm =
  | { kind: "read"; same: string; at: FieldGet }
  | { kind: "write"; same: string; at: FieldSet }
  | { kind: "method"; same: string; at: IrExpr; closure: string; box: string };

/** What an access the run emits once takes instead of its own field or function: the node, and the value. */
export interface KeyRunAccess {
  readonly at: IrExpr | IrStmt;
  /** The field's address in the object, or the function value's box. */
  readonly emit: (object: string) => string;
}

export const comparedName = (cond: IrExpr): { local: string; key: IrExpr; name: string } | null =>
  cond.kind === "strEq" && !cond.negated && cond.left.kind === "varRef" && cond.left.type.kind === "string" && cond.right.kind === "strLit"
    ? { local: cond.left.localId, key: cond.left, name: cond.right.value } : null;

function plainField(host: LlvmEmitterContext, className: string, field: string): boolean {
  const meta = host.classMeta.get(className);
  if (meta === undefined || meta.root.def.name === "%Error") return false;
  return meta.def.fields.find((f) => f.name === field)?.type.kind === "dyn" && !host.inlineUnions.classField(className, field) && !classFieldIndex(meta, field, "compressed").compressed;
}

function armOf(host: LlvmEmitterContext, statement: IrStmt): Arm | null {
  if (statement.kind !== "if" || statement.else_) return null;
  const [first, second] = statement.then;
  if (first === undefined) return null;
  if (first.kind === "return" && second === undefined && first.value) {
    const value = first.value;
    if (value.kind === "fieldGet" && value.obj.kind === "varRef" && plainField(host, value.className, value.field))
      return { kind: "read", same: `read ${value.className} ${value.obj.localId}`, at: value };
    if (value.kind === "dynFrom" && value.value.kind === "closure" && value.value.type.kind === "func" && value.fnName === undefined && value.fnLength === undefined) {
      const { fnName, type } = value.value, target = host.fnByName.get(fnName);
      // A thread-local closure has no address to put in an array; one in the thread's block has an offset.
      if (host.threadBlock === null && host.closuresThreadLocal()) return null;
      if (target === undefined || target.captures !== undefined || target.jsLength !== undefined || value.value.length !== undefined || value.value.adapts === true) return null;
      if (host.closureNameOf(fnName) != null || host.dyn.unnamedFuncBoxHelper(type) !== null) return null;
      return { kind: "method", same: "method", at: value, closure: fnName, box: `@${host.dyn.dynFuncBoxHelper(type)}` };
    }
    return null;
  }
  if (first.kind === "fieldSet" && second?.kind === "break" && statement.then.length === 2 && first.obj.kind === "varRef" && first.value.kind === "varRef" &&
    plainField(host, first.className, first.field))
    return { kind: "write", same: `write ${first.className} ${first.obj.localId} ${first.value.localId} ${second.label ?? ""}`, at: first };
  return null;
}

const constant = (host: LlvmEmitterContext, type: string, values: readonly string[]): string => {
  const body = `[${values.length} x ${type}] [${values.map((v) => `${type} ${v}`).join(", ")}]`;
  const symbol = `@sc_run_${createHash("sha256").update(body).digest("hex").slice(0, 16)}`;
  host.declare(`${symbol} = internal unnamed_addr constant ${body}`);
  return symbol;
};

/** The position of the string in local `key` among `names`, below zero when it is none of them. */
function emitKeyIndex(host: LlvmEmitterContext, key: IrExpr, names: readonly string[]): string {
  const [value] = emitStringInputs(host, [key]), at = host.B.tmp();
  host.declare(`declare i32 @scr_key_index(ptr, ptr, i32) nounwind willreturn memory(read)`);
  host.B.line(`${at} = call i32 @scr_key_index(ptr ${value!.name}, ptr ${constant(host, "ptr", names.map((name) => host.internLiteral(name)))}, i32 ${names.length})`);
  return at;
}

/** Whether a run can stand for its statements: not in a build that reports each of them. */
export const usable = (host: LlvmEmitterContext): boolean => host.debug === null && host.heapCensus === null && host.publishedTypes === null;

/** Emits the run that starts at `stmts[start]`; the number of statements it holds, 0 when there is none. */
export function emitKeyRun(host: LlvmEmitterContext, stmts: readonly IrStmt[], start: number): number {
  const first = stmts[start]!;
  if (first.kind !== "if" || !usable(host)) return 0;
  const compared = comparedName(first.cond);
  if (compared === null) return 0;
  const arms: Arm[] = [], names: string[] = [];
  for (let i = start; i < stmts.length; i++) {
    const statement = stmts[i]!, next = statement.kind === "if" ? comparedName(statement.cond) : null;
    if (next === null || next.local !== compared.local) break;
    const arm = armOf(host, statement);
    if (arm === null || arms.length > 0 && arm.same !== arms[0]!.same) break;
    arms.push(arm);
    names.push(next.name);
  }
  if (arms.length < MIN_RUN || new Set(names).size !== names.length) return 0;
  const { B } = host, arm = arms[0]!;
  const index = emitKeyIndex(host, compared.key, names), found = B.tmp();
  B.line(`${found} = icmp sge i32 ${index}, 0`);
  const hit = B.newLabel("run.t"), join = B.newLabel("run.j");
  B.condBr(found, hit, join);
  B.startBlock(hit);
  const element = (type: string, table: string): string => {
    const slot = B.tmp(), value = B.tmp();
    B.line(`${slot} = getelementptr inbounds ${type}, ptr ${table}, i32 ${index}`);
    B.line(`${value} = load ${type}, ptr ${slot}`);
    return value;
  };
  const emit = (object: string): string => {
    const out = B.tmp();
    if (arm.kind === "method") {
      const methods = arms as Extract<Arm, { kind: "method" }>[];
      for (const { closure } of methods) host.fnValues.add(closure);
      const closure = host.threadBlock
        ? blockAddress(B, element("i32", constant(host, "i32", methods.map((m) => blockSlot(mangleFnClosure(m.closure))))))
        : element("ptr", constant(host, "ptr", methods.map((m) => `@${mangleFnClosure(m.closure)}`)));
      const box = methods.every((m) => m.box === arm.box) ? arm.box : element("ptr", constant(host, "ptr", methods.map((m) => m.box)));
      B.line(`${out} = call ptr ${box}(ptr ${closure}, ptr null)`);
      return out;
    }
    const struct = `%${classStructSym(arm.at.className)}`, meta = host.classMeta.get(arm.at.className)!;
    const offset = element("i32", constant(host, "i32", (arms as Extract<Arm, { kind: "read" | "write" }>[]).map(({ at }) =>
      `ptrtoint (ptr getelementptr (${struct}, ptr null, i64 0, i32 ${classFieldIndex(meta, at.field, "compressed").index}) to i32)`)));
    B.line(`${out} = getelementptr inbounds i8, ptr ${object}, i32 ${offset}`);
    return out;
  };
  const outer = host.keyRunAccess;
  host.keyRunAccess = { at: arm.at, emit };
  try { host.emitBlock((first as If).then); } finally { host.keyRunAccess = outer; }
  B.br(join);
  B.startBlock(join);
  return arms.length;
}

/** `key === "a" || key === "b" || ...` as one search, or null. */
export function emitKeyChoice(host: LlvmEmitterContext, cond: IrExpr): string | null {
  if (cond.kind !== "logical" || cond.op !== "||" || !usable(host)) return null;
  const names: string[] = [];
  let key: IrExpr | null = null, at: IrExpr = cond;
  for (;;) {
    const compared = comparedName(at.kind === "logical" ? at.right : at);
    if (compared === null || key !== null && (key as Extract<IrExpr, { kind: "varRef" }>).localId !== compared.local) return null;
    key = compared.key;
    names.push(compared.name);
    if (at.kind !== "logical") break;
    if (at.op !== "||") return null;
    at = at.left;
  }
  if (names.length < MIN_RUN) return null;
  const index = emitKeyIndex(host, key, names.reverse()), found = host.B.tmp();
  host.B.line(`${found} = icmp sge i32 ${index}, 0`);
  return found;
}
