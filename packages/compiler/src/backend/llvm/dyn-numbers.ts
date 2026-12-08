/* Numbers in untyped expressions without a box each.
 *
 * `(a + b) * 2 - c` over untyped values made a box for every intermediate number. Here an operator's result is a pair: a box
 * that is null when the value is a number, and that number. Operands that are numbers are read in place and the arithmetic is
 * one instruction; anything else (text, BigInt, objects with valueOf) takes `scr_dyn_number_operator`, which boxes what it
 * needs and runs the same operators as before, in the same order. The expression's reader takes the number as it is, or boxes
 * it once at the end.
 *
 * Functions compiled for size keep the calls: the inline form is larger. */
import { DYN, F64 } from "../../ir/ir.js";
import type { IrExpr } from "../../ir/ir.js";
import { borrowableInputs, emitBorrowedInput } from "./borrowed-inputs.js";
import type { LlValue, LlvmEmitterContext } from "./expr-context.js";

/** ScrDyn's `kind` and payload, and the number kind (scr_dyn.h), on 64-bit targets. */
const KIND_AT = 8, NUMBER_AT = 16, NUMBER_KIND = 2;
const OPERATIONS: ReadonlyMap<string, string> = new Map([["-", "fsub"], ["*", "fmul"], ["/", "fdiv"], ["%", "frem"]]);
const RELATIONS: ReadonlyMap<string, string> = new Map([["<", "olt"], ["<=", "ole"], [">", "ogt"], [">=", "oge"]]);
const RARE = `, !prof !{!"branch_weights", i32 1000, i32 1}`;

/** An untyped value that may be a plain number. */
interface Pair {
  /** An i1, or "true". */
  isNumber: string;
  number: string;
  /** Its box. "null" for a plain number; an operator's result and a list's element are null at run time when they are one. */
  box: string;
  /** An operator's result or a list's element: its box, when there is one, belongs to this expression. */
  result: boolean;
}

type Operator = IrExpr & { kind: "libCall" };

const operation = (e: IrExpr): string | undefined => {
  if (e.kind !== "libCall") return undefined;
  if (e.fn === "dyn.add") return "fadd";
  const op = e.fn === "dyn.arithmetic" ? e.args[2] : undefined;
  return op?.kind === "strLit" ? OPERATIONS.get(op.value) : undefined;
};
const isOperator = (e: IrExpr): e is Operator => operation(e) !== undefined;
/** `list[index]` of untyped code (class-dynamic-dispatch.ts indexDispatch). */
const ELEMENT = "%dyn.class.index.get";
type ElementRead = IrExpr & { kind: "call" };
const isElement = (host: LlvmEmitterContext, e: IrExpr): e is ElementRead =>
  e.kind === "call" && e.callee === ELEMENT && e.args.length === 2 && e.args[1]!.type.kind === "f64" && host.unwindAbi.size === 0;
const plainNumber = (e: IrExpr): IrExpr | null => (e.kind === "dynFrom" && e.value.type.kind === "f64" ? e.value : null);
const inlineHere = (host: LlvmEmitterContext): boolean =>
  host.sizeType === "i64" && !(host.targetOptions.coldFunctions?.has(host.currentFunctionName) ?? false);

function emitPair(host: LlvmEmitterContext, e: IrExpr, borrowed: boolean): Pair {
  const B = host.B, number = plainNumber(e);
  if (number) return { isNumber: "true", number: host.emitExpr(number).name, box: "null", result: false };
  if (isOperator(e)) return emitOperator(host, e);
  if (isElement(host, e)) return emitElement(host, e);
  const v = borrowed ? host.emitReadReceiver(e) : host.emitExpr(e);
  const kindAt = B.tmp(), kind = B.tmp(), isNumber = B.tmp(), numberAt = B.tmp(), value = B.tmp();
  B.line(`${kindAt} = getelementptr inbounds i8, ptr ${v.name}, i64 ${KIND_AT} ; ->kind`);
  B.line(`${kind} = load i32, ptr ${kindAt}`);
  B.line(`${isNumber} = icmp eq i32 ${kind}, ${NUMBER_KIND}`);
  B.line(`${numberAt} = getelementptr inbounds i8, ptr ${v.name}, i64 ${NUMBER_AT} ; ->v`);
  B.line(`${value} = load double, ptr ${numberAt}`);
  return { isNumber, number: value, box: v.name, result: false };
}

/** Both operands, left first. The call that takes the boxes releases those of `owned`: 1 for the left, 2 for the right. */
function emitPairs(host: LlvmEmitterContext, e: Operator): { left: Pair; right: Pair; both: string; owned: number } {
  const operands = [e.args[0]!, e.args[1]!], borrowed = borrowableInputs(host, operands);
  const left = emitPair(host, operands[0]!, borrowed[0]!);
  // The right operand can throw: until it is there, the frame holds the left one's box.
  const held: LlValue | null = left.result ? host.own({ name: left.box, type: DYN }) : null;
  const right = emitPair(host, operands[1]!, borrowed[1]!);
  if (held) host.toFrame(held);
  let both = left.isNumber;
  if (both === "true") both = right.isNumber;
  else if (right.isNumber !== "true") {
    both = host.B.tmp();
    host.B.line(`${both} = and i1 ${left.isNumber}, ${right.isNumber}`);
  }
  return { left, right, both, owned: (left.result ? 1 : 0) + (right.result ? 2 : 0) };
}

function emitOperator(host: LlvmEmitterContext, e: Operator): Pair {
  const B = host.B, { left, right, both, owned } = emitPairs(host, e);
  const fast = B.newLabel("num.f"), slow = B.newLabel("num.s"), join = B.newLabel("num.j");
  B.condBr(both, fast, slow, RARE);
  B.startBlock(slow);
  const slot = B.slot();
  B.entryAllocas.push(`${slot} = alloca double`);
  const op = e.fn === "dyn.add" ? "null" : host.emitExpr(e.args[2]!).name;
  const box = B.tmp(), converted = B.tmp();
  host.declare(`declare ptr @scr_dyn_number_operator(ptr, double, ptr, double, ptr, i32, ptr)`);
  B.line(`${box} = call ptr @scr_dyn_number_operator(ptr ${left.box}, double ${left.number}, ptr ${right.box}, double ${right.number}, ptr ${op}, i32 ${owned}, ptr ${slot})`);
  host.emitPendingCheck();
  B.line(`${converted} = load double, ptr ${slot}`);
  const slowEnd = B.currentLabel();
  B.br(join);
  B.startBlock(fast);
  const computed = B.tmp();
  B.line(`${computed} = ${operation(e)!} double ${left.number}, ${right.number}`);
  B.br(join);
  B.startBlock(join);
  const number = B.tmp(), result = B.tmp(), isNumber = B.tmp();
  B.line(`${number} = phi double [ ${computed}, %${fast} ], [ ${converted}, %${slowEnd} ]`);
  B.line(`${result} = phi ptr [ null, %${fast} ], [ ${box}, %${slowEnd} ]`);
  B.line(`${isNumber} = icmp eq ptr ${result}, null`);
  return { isNumber, number, box: result, result: true };
}

/** `list[index]`: the runtime answers a number in a list, a typed list or a typed array as it is, and calls the dispatcher for
 * every other read. */
function emitElement(host: LlvmEmitterContext, e: ElementRead): Pair {
  const B = host.B, slot = B.slot();
  B.entryAllocas.push(`${slot} = alloca double`);
  const list = emitBorrowedInput(host, e.args[0]!), index = host.emitExpr(e.args[1]!);
  const box = B.tmp(), number = B.tmp(), isNumber = B.tmp();
  host.declare(`declare ptr @scr_dyn_number_element(ptr, double, ptr, ptr)`);
  B.line(`${box} = call ptr @scr_dyn_number_element(ptr ${list.name}, double ${index.name}, ptr @${host.callTarget(e.callee)}, ptr ${slot})`);
  host.emitPendingCheck();
  B.line(`${number} = load double, ptr ${slot}`);
  B.line(`${isNumber} = icmp eq ptr ${box}, null`);
  return { isNumber, number, box, result: true };
}

/** An untyped `+`, arithmetic or relational operator with plain numbers in it, or null where the runtime's own call is as good. */
export function emitDynNumberOperator(host: LlvmEmitterContext, e: Operator): LlValue | null {
  if (!inlineHere(host)) return null;
  const B = host.B;
  if (e.fn === "dyn.compare") {
    const op = e.args[2], relation = op?.kind === "strLit" ? RELATIONS.get(op.value) : undefined;
    if (relation === undefined) return null;
    const { left, right, both, owned } = emitPairs(host, e);
    const fast = B.newLabel("rel.f"), slow = B.newLabel("rel.s"), join = B.newLabel("rel.j");
    B.condBr(both, fast, slow, RARE);
    B.startBlock(slow);
    const called = B.tmp();
    host.declare(`declare zeroext i1 @scr_dyn_number_relation(ptr, double, ptr, double, ptr, i32)`);
    B.line(`${called} = call zeroext i1 @scr_dyn_number_relation(ptr ${left.box}, double ${left.number}, ptr ${right.box}, double ${right.number}, ptr ${host.emitExpr(op!).name}, i32 ${owned})`);
    host.emitPendingCheck();
    const slowEnd = B.currentLabel();
    B.br(join);
    B.startBlock(fast);
    const compared = B.tmp();
    B.line(`${compared} = fcmp ${relation} double ${left.number}, ${right.number}`);
    B.br(join);
    B.startBlock(join);
    const t = B.tmp();
    B.line(`${t} = phi i1 [ ${compared}, %${fast} ], [ ${called}, %${slowEnd} ]`);
    return { name: t, type: e.type };
  }
  if (!isOperator(e) || !e.args.slice(0, 2).some((a) => isOperator(a) || isElement(host, a) || plainNumber(a) !== null)) return null;
  const value = emitOperator(host, e);
  const make = B.newLabel("num.b"), join = B.newLabel("num.k"), from = B.currentLabel();
  B.condBr(value.isNumber, make, join, RARE);
  B.startBlock(make);
  const made = B.tmp(), t = B.tmp();
  B.line(`${made} = call ptr @${host.dyn.toDynHelper(F64)}(double ${value.number})`);
  const makeEnd = B.currentLabel();
  B.br(join);
  B.startBlock(join);
  B.line(`${t} = phi ptr [ ${made}, %${makeEnd} ], [ ${value.box}, %${from} ]`);
  return host.own({ name: t, type: DYN });
}

/** `value` read as a number: an operator's result or a list's element with no box, or null for any other expression. Where the value is no number,
 * `check` names the helper that throws. */
export function emitDynNumberCheck(host: LlvmEmitterContext, value: IrExpr, check: () => string, note?: () => void): LlValue | null {
  if (!inlineHere(host) || !isOperator(value) && !isElement(host, value)) return null;
  const B = host.B, pair = emitPair(host, value, false);
  const fail = B.newLabel("num.n"), done = B.newLabel("num.d"), from = B.currentLabel();
  B.condBr(pair.isNumber, done, fail, RARE);
  B.startBlock(fail);
  const held = host.own({ name: pair.box, type: DYN }), checked = B.tmp();
  B.line(`${checked} = call double @${check()}(ptr ${pair.box}, ptr null)`);
  host.emitPendingCheck(undefined, false, undefined, note);
  host.toFrame(held);
  host.releaseFrame(pair.box, DYN);
  const failEnd = B.currentLabel();
  B.br(done);
  B.startBlock(done);
  const t = B.tmp();
  B.line(`${t} = phi double [ ${pair.number}, %${from} ], [ ${checked}, %${failEnd} ]`);
  return { name: t, type: F64 };
}

/** `list[index]` of untyped code as an untyped value: a list's and a typed list's elements without the dispatcher's tests. */
export function emitDynElement(host: LlvmEmitterContext, e: IrExpr): LlValue | null {
  if (!isElement(host, e) || !inlineHere(host)) return null;
  const list = emitBorrowedInput(host, e.args[0]!), index = host.emitExpr(e.args[1]!), t = host.B.tmp();
  host.declare(`declare ptr @scr_dyn_element(ptr, double, ptr)`);
  host.B.line(`${t} = call ptr @scr_dyn_element(ptr ${list.name}, double ${index.name}, ptr @${host.callTarget(e.callee)})`);
  const out = host.own({ name: t, type: e.type });
  host.emitPendingCheck();
  return out;
}
