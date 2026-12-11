/* `new` of an untyped class value (%class.construct:packed).
 *
 * The dispatch has one arm per class whose value reaches untyped code: it takes the arguments out of the array, calls the
 * constructor in the class object and boxes the instance. Where every parameter is an untyped value the runtime does that
 * itself (scr_class_construct): such a class is an entry in a table, how many arguments and which box, found by the number
 * that stands before the class value's key. The other arms stay as they are. */
import { exactClassCapsules } from "../../frontend/browser-target.js";
import { CLASS_CONSTRUCT_PACKED } from "../../ir/implicit-references.js";
import { BOOL, DYN, type IrExpr, type IrFunction, type IrStmt, type IrType } from "../../ir/ir.js";
import { classCapsuleBoxer, keyNumber, numberedClass, owningBoxer } from "./class-capsules.js";
import { registerContentReplay } from "./emit-journal.js";
import type { LlvmEmitterContext } from "./expr-context.js";
import { tableRef } from "./field-tables.js";

/** SCR_CONSTRUCT_MAX: the arguments scr_class_construct can pass. */
const MAX = 12;
const TABLE = "sc_class_constructors";

const isParam = (e: IrExpr | undefined, id: string): boolean => e?.kind === "varRef" && e.localId === id;

/** The class and the number of arguments of an arm the table can stand for, or null. */
function plainArm(host: LlvmEmitterContext, stmt: IrStmt): { className: string; count: number } | null {
  if (stmt.kind !== "if" || stmt.else_ !== null || stmt.then.length !== 1 || stmt.cond.kind !== "libCall" || stmt.cond.fn !== "dyn.classIs" || !isParam(stmt.cond.args[0], "p.0")) return null;
  const key = stmt.cond.args[1], returned = stmt.then[0]!;
  const made = returned.kind === "return" && returned.value?.kind === "dynFrom" ? returned.value.value : null;
  if (key?.kind !== "strLit" || made?.kind !== "newValue" || made.type.kind !== "object" || key.value !== `classval:${made.type.className}` || made.args.length > MAX) return null;
  if (numberedClass(host, made.type) === null || made.callee.kind !== "dynCheck" || !isParam(made.callee.value, "p.0") || made.callee.type.kind !== "classval" || made.callee.type.className !== made.type.className) return null;
  const plain = made.args.every((arg, i) => arg.type.kind === "dyn" && arg.kind === "libCall" && arg.fn === "dyn.arrAt" && isParam(arg.args[0], "p.1") && arg.args[1]?.kind === "numLit" && arg.args[1].value === i);
  return plain ? { className: made.type.className, count: made.args.length } : null;
}

/** `fn` as it is emitted: the packed dispatch without the arms its table stands for. */
export function withConstructorTable(host: LlvmEmitterContext, fn: IrFunction): IrFunction {
  if (fn.name !== CLASS_CONSTRUCT_PACKED || !exactClassCapsules() || !fn.body.some((stmt) => plainArm(host, stmt))) return fn;
  const { loc } = fn, callee: IrExpr = { kind: "varRef", localId: "p.0", type: DYN, loc };
  const construct: IrExpr = { kind: "libCall", fn: "dyn.constructTabled", args: [callee, { kind: "varRef", localId: "p.1", type: DYN, loc }], type: DYN, loc };
  return { ...fn, body: [{ kind: "if", cond: { kind: "libCall", fn: "dyn.constructorTabled", args: [callee], type: BOOL, loc }, then: [{ kind: "return", value: construct, loc }], else_: null, loc },
    ...fn.body.filter((stmt) => plainArm(host, stmt) === null)] };
}

/** `@table`: by class number, the arguments' count + 1 (0 for a class it does not have) and the function that boxes an instance
 * and takes over its reference. */
export function constructorTable(host: LlvmEmitterContext): string {
  if (host.resolveThunks.has(TABLE)) return `@${TABLE}`;
  host.resolveThunks.set(TABLE, TABLE);
  host.journal?.allocated(TABLE, "constructorTable", []);
  const entries = Array.from({ length: Math.max(0, ...[...host.classMeta.values()].map((meta) => meta.pre + 1)) + 1 }, () => "{ i32, i32 } zeroinitializer");
  for (const stmt of host.fnByName.get(CLASS_CONSTRUCT_PACKED)!.body) {
    const arm = plainArm(host, stmt);
    if (arm === null) continue;
    const type: IrType = { kind: "object", className: arm.className };
    const box = owningBoxer(host, type, classCapsuleBoxer(host, type)!);
    entries[keyNumber(host, `classval:${arm.className}`)!] = `{ i32, i32 } { i32 ${arm.count + 1}, ${tableRef(host, TABLE, box)} }`;
  }
  host.resolveThunkDefs.push(`@${TABLE} = internal constant [${entries.length} x { i32, i32 }] [${entries.join(", ")}]`, ``);
  host.journal?.built();
  return `@${TABLE}`;
}

export function registerConstructorTableReplays(): void {
  registerContentReplay("constructorTable", (host) => constructorTable(host).slice(1));
}
