// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* A run of `if (dyn.classIs(value, "classval:C")) { ...; return }` as one switch.
 *
 * The helpers that take a class as an untyped value (`new value()`, `x instanceof value`, `value.staticMember`) have such an arm
 * per class whose value reaches untyped code. As tests one after another a program of two thousand classes compared up to two
 * thousand strings for one answer. A class value's key has the class's number in front of it (class-capsules.ts keyNumber):
 * read once, it selects the arm. */
import { exactClassCapsules } from "../../frontend/browser-target.js";
import type { IrExpr, IrStmt } from "../../ir/ir.js";
import { keyNumber } from "./class-capsules.js";
import type { LlvmEmitterContext } from "./expr-context.js";

/** The number `dyn.classIs` compares a class value's with, or null where the key has none. */
export function classValueNumber(host: LlvmEmitterContext, key: IrExpr): number | null {
  return exactClassCapsules() && key.kind === "strLit" && key.value.startsWith("classval:") ? keyNumber(host, key.value) || null : null;
}

/** The number of the class whose value `value` is, 0 for any other value. */
export function emitClassValueNumber(host: LlvmEmitterContext, value: IrExpr): string {
  const read = host.emitReadReceiver(value), number = host.B.tmp();
  host.B.line(`${number} = call i32 @sc_class_value_number(ptr ${read.name})`);
  return number;
}

/** Emits the run that starts at `stmts[start]`; the number of statements it holds, 0 when there is none. */
export function emitClassValueRun(host: LlvmEmitterContext, stmts: readonly IrStmt[], start: number): number {
  const arms = new Map<number, IrStmt[]>();
  let value: Extract<IrExpr, { kind: "varRef" }> | null = null;
  for (let i = start; i < stmts.length; i++) {
    const stmt = stmts[i]!;
    if (stmt.kind !== "if" || stmt.else_ || stmt.cond.kind !== "libCall" || stmt.cond.fn !== "dyn.classIs" || stmt.then.at(-1)?.kind !== "return") break;
    const [tested, key] = stmt.cond.args, number = classValueNumber(host, key!);
    if (number === null || arms.has(number) || tested!.kind !== "varRef" || value !== null && value.localId !== tested!.localId) break;
    value = tested!;
    arms.set(number, stmt.then);
  }
  if (value === null || arms.size < 2) return 0;
  const { B } = host, number = emitClassValueNumber(host, value), rest = B.newLabel("class.value.rest");
  const labels = [...arms.keys()].map((n) => [n, B.newLabel("class.value")] as const);
  B.terminate(`switch i32 ${number}, label %${rest} [ ${labels.map(([n, label]) => `i32 ${n}, label %${label}`).join(" ")} ]`);
  for (const [n, label] of labels) {
    B.startBlock(label);
    host.emitBlock(arms.get(n)!);
    B.br(rest);
  }
  B.startBlock(rest);
  return arms.size;
}
