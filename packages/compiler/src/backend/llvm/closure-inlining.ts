/* Which closure bodies every direct call of them inlines.
 *
 * The address the factory stores keeps the partitioner from following a closure to its callers otherwise, and the call is
 * the only dispatch a known callee pays (upstream scriptc #4808). IR nodes alone don't say what a copy costs: a short closure
 * of untyped code can be hundreds of lines, so the emitted body is measured as well. A function compiled for size is never
 * copied. Nor is a body of some length into its own wrapper, the entry that unknown callers take: that was most of the size
 * the copies added, and it saves those callers one call beside the dispatch. */
import type { IrFunction } from "../../ir/ir.js";

const MAX_NODES = 120, MAX_LINES = 120, MAX_WRAPPER_LINES = 40;

function longerThan(body: string, limit: number): boolean {
  let lines = 1;
  for (let at = body.indexOf("\n"); at >= 0 && lines <= limit; at = body.indexOf("\n", at + 1)) lines++;
  return lines > limit;
}

/** `body` is the emitted text of `fn`, which has `nodes` IR nodes. */
export const inlinesEverywhere = (fn: IrFunction, nodes: number, body: string, forSize: boolean): boolean =>
  !forSize && fn.captures !== undefined && !fn.async && !fn.generator && nodes <= MAX_NODES && !longerThan(body, MAX_LINES);

/** Does the wrapper of a body that is inlined everywhere call it all the same? */
export const wrapperCalls = (body: string): boolean => longerThan(body, MAX_WRAPPER_LINES);
