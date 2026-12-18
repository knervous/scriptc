// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import type { IrType } from "../../../ir/ir.js";
import { InternalCompilerError } from "../../../errors.js";
import type * as ts from "../../ts7/adapter.js";
import type { Lowerer } from "../lowerer.js";
import type { WidthLift } from "../width-lift.js";

/* Conversion planning (widthLiftPlan, recordWidthPlan, cleanFuncAdaptable, unionRetagMappable and the planners they
 * reach) walks pairs of types that can loop: a record whose method takes another record whose field holds the first.
 * A pair re-entered while it is planned answers an assumption (mostly "it converts"); that is the `planning` set.
 *
 * Until 12-18 the memo kept only answers no assumption reached, and only for one outermost widthLiftPlan; an answer
 * that leaned on an open pair was planned again at every mention. On interfaces whose methods name each other every
 * answer leans on one, and planning was exponential: four such interfaces held through a generic overloaded method
 * never finished (test/interface-arms-function-types.test.ts). Now an answer remembers the lowest open pair it leaned
 * on (Tarjan's low link): when that pair closes with the answer its back-edges assumed, what leaned on it leans on what
 * the pair leaned on (and is final when that is nothing); when it closes with the other answer, or with no answer this
 * file can compare (a pair opened by a helper builder), every answer reached inside it is forgotten. The memo lives as
 * long as the outermost planning question, the same lifetime as before, now across its nested questions too.
 *
 * SCRIPTC_WIDTH_PLANS=legacy keeps the old memo; SCRIPTC_WIDTH_PLANS=verify plans each outermost question both ways
 * and stops the compile at the first one they answer differently. */
const WIDTH_PLANS_MODE: string =
  (typeof process !== "undefined" && process.env?.["SCRIPTC_WIDTH_PLANS"]) || "";

/** A pair being planned. */
interface PlanningFrame {
  readonly key: string;
  readonly depth: number;
  /** Whether a re-entry answered this pair's assumption. */
  hit: boolean;
  /** The low link of the computation that opened it. */
  readonly outerLow: number;
  /** The provisional log's length when it opened. */
  logStart: number;
}

/** An answer that leaned on the open pair at depth `low`. */
interface ProvisionalPlan {
  readonly value: unknown;
  low: number;
  readonly index: number;
}

/** The pairs in progress: a Set as before (has, add, delete), which also keeps each pair's depth and whether a
 * re-entry leaned on it, for the low links of the memo (see above). */
export class PlanningFrames extends Set<string> {
  private readonly frames: PlanningFrame[] = [];
  private readonly depths = new Map<string, number[]>();
  private owner: CoercionState | undefined;

  bind(owner: CoercionState): this {
    this.owner = owner;
    return this;
  }

  /** The frames in progress, outermost first. */
  get open(): readonly PlanningFrame[] {
    return this.frames;
  }

  override has(key: string): boolean {
    if (!super.has(key)) return false;
    const owner = this.owner;
    const depth = this.depths.get(key)?.at(-1);
    if (owner !== undefined && depth !== undefined) {
      this.frames[depth]!.hit = true;
      if (depth < owner.low) owner.low = depth;
    }
    return true;
  }

  override add(key: string): this {
    super.add(key);
    const owner = this.owner;
    if (owner === undefined) return this;
    const frame: PlanningFrame = { key, depth: this.frames.length, hit: false, outerLow: owner.low, logStart: owner.planLog.length };
    this.frames.push(frame);
    let depths = this.depths.get(key);
    if (depths === undefined) this.depths.set(key, (depths = []));
    depths.push(frame.depth);
    owner.low = Infinity;
    return this;
  }

  override delete(key: string): boolean {
    return this.close(key);
  }

  /** Ends the pair `key`'s planning. `consistent`: whether it answered what its re-entries assumed (undefined when
   * the caller cannot say, which forgets what leaned on it). */
  close(key: string, consistent?: boolean): boolean {
    const removed = super.delete(key);
    const owner = this.owner;
    if (owner === undefined) return removed;
    const top = this.frames.at(-1);
    // A key nothing opened (Set.delete answers false): no frame to close.
    if (!removed && top?.key !== key) return removed;
    const frame = this.frames.pop();
    if (frame === undefined || frame.key !== key)
      throw new InternalCompilerError(`conversion planning closed '${key}' out of order`);
    this.depths.get(key)?.pop();
    owner.closePlanningFrame(frame, consistent);
    return removed;
  }

  override clear(): void {
    super.clear();
    this.frames.length = 0;
    this.depths.clear();
  }
}

/** Per-compilation conversion state. Recursive plans are scoped to the
 * active planning stack; only fully validated copy routes are memoized. */
export class CoercionState {
  // Re-entering a recursive pair assumes it is coercible while the outer
  // plan checks its other fields. Remove every assumption on unwind;
  // generated helpers must intern their names before building their bodies.
  readonly planning = new PlanningFrames().bind(this);
  /** Completed widthLiftPlan answers of the outermost query in progress
   * (structural-plans.ts). Cleared at each top-level query; keyed by the
   * complete pair and the context flags that can change the answer. */
  readonly widthPlans = new Map<string, WidthLift | null>();
  /** > 0 while a widthLiftPlan query is on the stack (its own recursion). */
  widthPlanDepth = 0;
  /** How many answers were handed out optimistically because their pair was
   * already in progress. A plan computed after one is not memoized. */
  planningHits = 0;
  /** The lowest open planning frame the answer in progress leaned on (Infinity: none; see the top of this file). */
  low = Infinity;
  /** Answers of the outermost planning question that leaned on no open pair. */
  readonly finalPlans = new Map<string, unknown>();
  /** Answers that leaned on an open pair, and the order they were made in. */
  readonly provisionalPlans = new Map<string, ProvisionalPlan>();
  readonly planLog: string[] = [];
  /** > 0 while a remembered planning question is in progress (`plan`). */
  planDepth = 0;
  /** > 0 while SCRIPTC_WIDTH_PLANS=verify plans a question again the legacy way. */
  private legacyReplay = 0;

  /** Whether planning keeps the legacy memo (SCRIPTC_WIDTH_PLANS=legacy, or verify's replay). */
  legacyPlans(): boolean {
    return WIDTH_PLANS_MODE === "legacy" || this.legacyReplay > 0;
  }

  /** The context flags a planning answer depends on: each is read only as zero or not. */
  planFlags(): string {
    return `${this.assertedOperand > 0 ? 1 : 0}${this.checkedRetags > 0 ? 1 : 0}${this.methodFieldDepth > 0 ? 1 : 0}`;
  }

  /** The answer of the planning question `key`: remembered, or computed and remembered with its low link. The
   * outermost question starts a new memo. `legacy` answers it the legacy way (SCRIPTC_WIDTH_PLANS=verify compares the
   * two at the outermost question, with `same`). */
  plan<T>(key: string, compute: () => T, legacy: () => T, same: (a: T, b: T) => boolean): T {
    if (this.planDepth === 0) {
      this.finalPlans.clear();
      this.provisionalPlans.clear();
      this.planLog.length = 0;
      // Pairs a helper builder opened around this question log from the start of the new memo.
      for (const frame of this.planning.open) frame.logStart = 0;
    }
    if (this.finalPlans.has(key)) return this.finalPlans.get(key) as T;
    const pending = this.provisionalPlans.get(key);
    if (pending !== undefined) {
      if (pending.low < this.low) this.low = pending.low;
      return pending.value as T;
    }
    const root = this.planDepth === 0;
    const outer = this.low;
    this.low = Infinity;
    this.planDepth++;
    let value: T;
    try {
      value = compute();
    } finally {
      this.planDepth--;
    }
    const low = this.low;
    this.low = Math.min(outer, low);
    if (low === Infinity) this.finalPlans.set(key, value);
    else {
      this.provisionalPlans.set(key, { value, low, index: this.planLog.length });
      this.planLog.push(key);
    }
    if (root && WIDTH_PLANS_MODE === "verify") {
      const held = this.low;
      this.legacyReplay++;
      let replayed: T;
      try {
        replayed = legacy();
      } finally {
        this.legacyReplay--;
        this.low = held;
      }
      if (!same(value, replayed))
        throw new InternalCompilerError(
          `SCRIPTC_WIDTH_PLANS=verify: ${key} is ${JSON.stringify(value)} with the low-link memo and ${JSON.stringify(replayed)} with the legacy memo`,
        );
    }
    return value;
  }

  /** A planning frame closed (PlanningFrames.close): settles or forgets what leaned on it. */
  closePlanningFrame(frame: PlanningFrame, consistent: boolean | undefined): void {
    const leaned = this.low < frame.depth ? this.low : Infinity;
    const log = this.planLog;
    if (frame.hit && consistent !== true) {
      // It answered otherwise than its re-entries assumed (or cannot say): what was reached inside it may have leaned on
      // the wrong answer.
      for (let i = frame.logStart; i < log.length; i++) {
        const key = log[i]!;
        if (this.provisionalPlans.get(key)?.index === i) this.provisionalPlans.delete(key);
      }
      if (frame.logStart < log.length) log.length = frame.logStart;
    } else {
      for (let i = frame.logStart; i < log.length; i++) {
        const key = log[i]!;
        const entry = this.provisionalPlans.get(key);
        if (entry === undefined || entry.index !== i || entry.low < frame.depth) continue;
        if (leaned === Infinity) {
          this.provisionalPlans.delete(key);
          this.finalPlans.set(key, entry.value);
        } else entry.low = leaned;
      }
    }
    this.low = Math.min(frame.outerLow, leaned);
  }
  /** > 0 while a record width plan plans or builds its fields: method
   * fields may take checked function adapters (WidthLift funcAdaptChecked). */
  methodFieldDepth = 0;
  /** > 0 while a checked function adapter plans or builds: contravariant
   * parameters may width-lift, and union fields may retag with trapping
   * arms (WidthLift checkedRetag). */
  checkedRetags = 0;
  /** > 0 while a type assertion's operand lowers. The program claimed the
   * value's shape, so a union slot inside it may retag with trapping arms
   * (an arm the asserted target excludes throws, divergence 38's
   * lying-assertion stance) instead of refusing the conversion. */
  assertedOperand = 0;
  /** Plans with the type assertion's checked context suspended: what the
   * program's own types reach without the claim. */
  withoutAssertedClaim<T>(plan: () => T): T {
    const held = this.assertedOperand;
    this.assertedOperand = 0;
    try {
      return plan();
    } finally {
      this.assertedOperand = held;
    }
  }
  // Registry revisions invalidate only fully validated copy-only routes.
  readonly copyRetags = new Map<string, { name: string; shapes: number; unions: number }>();
  // Provenance for checked extraction; consumers must not infer it from names.
  readonly checkedNarrows = new Set<string>();
  // The re-tags that read a union-typed deferred-init field as its declared
  // union, throwing for an unassigned slot (Lowerer.deferredFieldSlot).
  readonly deferredRetags = new Set<string>();
  // The extracted arm of each checked (non-defaulting) extraction helper.
  readonly checkedNarrowArms = new Map<
    string,
    {
      unionId: string;
      tag: number;
      target: IrType;
      widens?: true;
      message?: string;
      origin?: string;
    }
  >();
  readonly retags = new Map<string, string>();
  /** The factories of the general signature adapters (funcCoerceAdapter
   * and its rest-packing form), each with the mode it was built in
   * ("checked" or ""). Provenance for function-views.ts, which builds
   * the same conversions with more parameters; it must not be inferred
   * from the helper's name. */
  readonly signatureAdapters = new Map<string, string>();
  /** The source signature of each variadic function adapter
   * (variadicBoundaryAdapter): the variadic function type its closure
   * stands for, which function-views.ts reads to look through the store
   * when a caller passes more arguments than the slot's type names. */
  readonly variadicAdapterSources = new Map<string, IrType & { kind: "func" }>();
  /** The slot types (typeKey) at which the variadic stores a program made
   * are served, by the callers function-views.ts looked the stored
   * function up for: an array method's name, or the adapter whose test
   * reaches the function. A store is not refused for a caller it names
   * (variadic-functions.ts). */
  readonly variadicWideServed = new Map<string, Set<string>>();
  /** The widening adapter factories function-views.ts gave a look-through
   * to a variadic store's view: a call of one of them passes the stored
   * function every argument. */
  readonly variadicServedAdapters = new Set<string>();
  readonly narrows = new Map<string, string>();
  readonly widthNarrows = new Map<string, string>();
  /** Unions widenReducedReturn produced: only these read through the
   * width-converting extraction (widthNarrowHelper). */
  readonly widenedReturns = new Set<string>();
  /** widenReducedReturn's results by declaration and inferred return type,
   * for the results computed without cutting a widening cycle through
   * another function. Each keeps the type-parameter bindings it was mapped
   * under and answers only under the same bindings. */
  readonly widenedReturnTypes = new Map<ts.Node, Map<ts.Type, WidenedReturn>>();
}

/** A widened inferred return type and the lowering state that mapped it
 * (Lowerer.typeParamBindings and its checker-type and implicit-any twins,
 * and whether an erased generic body is lowering). */
export interface WidenedReturn {
  type: IrType;
  bindings: Lowerer["typeParamBindings"];
  tsBindings: Lowerer["typeParamTsBindings"];
  implicit: Lowerer["implicitParamTypes"];
  erasing: boolean;
}
