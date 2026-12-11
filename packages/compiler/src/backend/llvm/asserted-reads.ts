// `xs[i]!` on the WasmGC lanes and native pages is a call of `%arr.idxBang.*` (frontend lowerAssertedIndexRead): the
// element, or what JavaScript reads past the end, or a TypeError where the element type can't hold undefined. The
// element is read here in place, as a plain program's `arrayGet` reads it, and only an index without one calls the helper.
import type { IrExpr } from "../../ir/ir.js";
import { isRefCounted } from "../../ir/ir.js";
import type { LlValue, LlvmEmitterContext } from "./expr-context.js";
import { emitDenseArrayRead } from "./dense-array-access.js";
import { mangleBorrowedFunction, mangleFunction } from "../mangle.js";

/** Null when the call is none, or stays a call: in code compiled for size, and for arrays with int32 slots. `lend`: the
 * caller borrows the element from the array (emitBorrowedResultCall). */
export function emitAssertedRead(host: LlvmEmitterContext, e: IrExpr & { kind: "call" }, lend = false): LlValue | null {
  if (!e.callee.startsWith("%arr.idxBang.")) return null;
  const [arr, index] = e.args;
  if (!arr || !index || arr.type.kind !== "array" || host.targetOptions.coldFunctions?.has(host.currentFunctionName)) return null;
  const elem = arr.type.elem;
  if (elem.kind !== "f64" && elem.kind !== "bool" && !isRefCounted(elem)) return null;
  if (host.checkedInt32Array(arr) || host.int32Array(arr) || host.unwindAbi.has(e.callee)) return null;
  const B = host.B;
  const array = lend ? host.emitReadReceiver(arr) : host.emitStableReceiver(arr, [index]);
  const idx = host.emitExpr(index);
  const acc = elem.kind === "f64" || elem.kind === "bool" ? elem.kind : "ref";
  const missing = (): string => {
    // (the helper's ordinary entry, also where a program whose indexes are all int32 gave it one that takes them)
    const borrowed = host.callLifetimes.borrowed.get(e.callee)?.has(0) === true;
    const target = borrowed ? mangleBorrowedFunction(e.callee) : mangleFunction(e.callee);
    const receiver = borrowed ? array.name : host.retainFrame(array.name, arr.type);
    const value = B.tmp();
    B.line(`${value} = call ${host.llType(elem)} @${target}(ptr ${receiver}, double ${idx.name}) cold noinline`);
    if (host.mayThrow.has(e.callee)) host.emitPendingCheck();
    // (a borrowed-return body answers without a reference)
    return !lend && acc === "ref" && borrowed && host.borrowedReturns.has(e.callee) ? host.retainFrame(value, elem) : value;
  };
  const read = emitDenseArrayRead(host, array.name, idx, index, acc, elem, missing, !lend, host.provenDenseIndex(arr, index)).value;
  return lend ? { name: read, type: e.type } : host.own({ name: read, type: e.type });
}
