/* Data that lacks a number its type requires, in native page programs.
 *
 * `JSON.parse(text) as Doc` checks the data against Doc. JavaScript doesn't: a missing `radius` reads as undefined, and the
 * program's own test or a NaN answers for it. Where a native page reads such a record, the field's slot holds the number that
 * stands for undefined (UNDEF_NAN) in place of a TypeError, and JSON.stringify leaves the key out. Values of other kinds still
 * throw, and a union's members are still told apart by the numbers they require. */
import { nativePageWithoutEngine } from "../../frontend/browser-target.js";
import type { IrType } from "../../ir/ir.js";
import type { BlockBuilder } from "./blocks.js";
import { UNDEF_NAN } from "./expr-bytes.js";

export const missingNumberStays = (t: IrType): boolean => t.kind === "f64" && nativePageWithoutEngine();

/** Is the number `value` undefined (i1)? */
export function undefinedNumber(B: BlockBuilder, value: string): string {
  const bits = B.tmp(), undef = B.tmp();
  B.line(`${bits} = bitcast double ${value} to i64`);
  B.line(`${undef} = icmp eq i64 ${bits}, ${BigInt(UNDEF_NAN)}`);
  return undef;
}

/** `check()` emits a checked read of a field's boxed value; where `missing` (i1) holds, the number is undefined. */
export function emitNumberOrMissing(B: BlockBuilder, missing: string, check: () => string): string {
  const lCheck = B.newLabel("number.check"), lRead = B.newLabel("number.read"), from = B.currentLabel(), out = B.tmp();
  B.condBr(missing, lRead, lCheck);
  B.startBlock(lCheck);
  const checked = check(), checkEnd = B.currentLabel();
  B.br(lRead);
  B.startBlock(lRead);
  B.line(`${out} = phi double [ ${UNDEF_NAN}, %${from} ], [ ${checked}, %${checkEnd} ]`);
  return out;
}
