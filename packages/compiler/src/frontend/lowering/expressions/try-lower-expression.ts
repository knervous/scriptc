// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import type { IrExpr } from "../../../ir/ir.js";
import * as ts from "../../ts7/adapter.js";
import { locOf } from "../../program.js";
import { PoisonError } from "../lowerer.js";
import type { Lowerer } from "../lowerer.js";

/**
 * Attempts to lower an expression and returns null when the candidate hits a normal unsupported-feature fence. Diagnostics from declined candidates are discarded, while diagnostics from successful candidates are retained.
 * Function bodies fence their own refused statements (Lowerer.trialSink), unless an outer capture decides what is kept.
 *
 * A refusal that left nothing behind (Lowerer.probeEffects) is recorded, so the caller's next request for the same operand inside a probe is refused without lowering it again.
 */
export function tryLowerExpression(lowerer: Lowerer, node: ts.Expression): IrExpr | null {
  const saved = lowerer.diagSink, savedTrial = lowerer.trialSink, fencesBefore = lowerer.runtimeFences.length, diagsBefore = lowerer.diags.length;
  const captured: typeof lowerer.diags = [];
  lowerer.diagSink = captured;
  if (saved === null || saved === savedTrial) lowerer.trialSink = captured;
  const effects = lowerer.probeEffects();
  let result: IrExpr | null;
  try {
    result = lowerer.lowerExpr(node);
  } catch (error) {
    lowerer.diagSink = saved;
    if (error instanceof PoisonError) {
      if (lowerer.probeEffects() === effects) lowerer.noteRefusedProbe(node, captured);
      // What the declined expression's own bodies reported goes with it. A function declared elsewhere that this trial was the
      // first to lower stays compiled, and so do its reports.
      const { file, start, end } = locOf(node), own = (d: (typeof captured)[number]): boolean => d.loc.file === file && d.loc.start >= start && d.loc.end <= end;
      lowerer.runtimeFences.push(...lowerer.runtimeFences.splice(fencesBefore).filter((d) => !own(d)));
      lowerer.diags.push(...lowerer.diags.splice(diagsBefore).filter((d) => d.code !== "SC9001" || !own(d)));
      return null;
    }
    throw error;
  } finally {
    lowerer.diagSink = saved;
    lowerer.trialSink = savedTrial;
  }
  for (const diagnostic of captured) lowerer.pushDiag(diagnostic);
  return result;
}
