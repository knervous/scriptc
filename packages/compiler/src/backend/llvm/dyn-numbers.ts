/* Numbers in untyped expressions without a box each.
 *
 * `(a + b) * 2 - c` over untyped values made a box for every intermediate number. Here an operator's result is a pair: a box
 * that is null when the value is a number, and that number. Operands that are numbers are read in place and the arithmetic is
 * one instruction; anything else (text, BigInt, objects with valueOf) takes `scr_dyn_number_operator`, which boxes what it
 * needs and runs the same operators as before, in the same order. The expression's reader takes the number as it is, or boxes
 * it once at the end.
 *
 * A local whose every use is such an operand (`const dx = x - a[0]`) is kept as a pair too: its slot holds the box, null for a
 * number, and a second slot the number.
 *
 * `const [x, z] = list[i]` whose names are such locals reads the numbers straight from a row of numbers (NumberRow).
 *
 * On the LLVM lanes the jsword pass (ir/jsword.ts) rewrites a dynamic-tier function's operators to `js.*` over jsword values,
 * whose numbers are immediates, and keeps its arithmetic locals as jsword locals, so the operator pairs above serve the dyn
 * operators left elsewhere. What the pass leaves boxed is the row: its names stay dyn locals read as `js.fromDyn(name)`,
 * which counts as an operand here and makes its word from the pair (emitNumberLocalWord), and its read is upstream's keyed
 * read (`%dyn.class.computed.<n>`) rather than the fork's index helper (rowRead).
 *
 * Functions compiled for size keep the calls: the inline form is larger. */
import { DYN, F64 } from "../../ir/ir.js";
import type { IrExpr, IrFunction, IrStmt } from "../../ir/ir.js";
import { borrowableInputs, emitBorrowedInput } from "./borrowed-inputs.js";
import { JS_BITS } from "./jsword-encoding.js";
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
/** The list and number index of a row's read: the fork's index helper, or, on the LLVM lanes, upstream's keyed read
 * (`%dyn.class.computed.<n>(list, key)`, a read when it takes two arguments and answers a value) whose key is a number
 * or dynFrom of one, under js.toDyn in a dynamic-tier function (whose helpers answer jswords). Only the row's fast path
 * replaces the read: its plain path emits the statement as it is. */
function rowRead(host: LlvmEmitterContext, e: IrExpr): { list: IrExpr; index: IrExpr } | null {
  if (isElement(host, e)) return { list: e.args[0]!, index: e.args[1]! };
  const read = e.kind === "libCall" && e.fn === "js.toDyn" && e.args.length === 1 ? e.args[0]! : e;
  if (read.kind !== "call" || !read.callee.startsWith("%dyn.class.computed.") || read.args.length !== 2 || host.unwindAbi.size !== 0) return null;
  if (read.type.kind !== "dyn" && read.type.kind !== "jsword") return null;
  const [list, key] = read.args as [IrExpr, IrExpr];
  const index = key.type.kind === "f64" ? key : key.kind === "dynFrom" && key.value.type.kind === "f64" ? key.value : null;
  return index === null ? null : { list, index };
}
/** `js.fromDyn(local)`: the jsword pass's operand of a `js.*` operator (or any other jsword reader) over a dyn local. */
const wordOfLocal = (e: IrExpr): (IrExpr & { kind: "varRef" }) | null =>
  e.kind === "libCall" && e.fn === "js.fromDyn" && e.args.length === 1 && e.args[0]!.kind === "varRef" ? e.args[0]! as IrExpr & { kind: "varRef" } : null;
const plainNumber = (e: IrExpr): IrExpr | null => (e.kind === "dynFrom" && e.value.type.kind === "f64" ? e.value : null);
const inlineHere = (host: LlvmEmitterContext): boolean =>
  host.sizeType === "i64" && !(host.targetOptions.coldFunctions?.has(host.currentFunctionName) ?? false);
const numberLocal = (host: LlvmEmitterContext, e: IrExpr): string | undefined => (e.kind === "varRef" ? host.numberLocals.get(e.localId) : undefined);
const relationOf = (e: IrExpr): string | undefined => {
  const op = e.kind === "libCall" && e.fn === "dyn.compare" ? e.args[2] : undefined;
  return op?.kind === "strLit" ? RELATIONS.get(op.value) : undefined;
};

/** `const [x, z] = list[i]` where each name is a number local. The frontend makes three kinds of statements of it: `first`
 * holds the row, the next one takes `count` values from its iterator, and one more declares each name. */
export interface NumberRow { first: IrStmt; list: IrExpr; index: IrExpr; count: number; names: { id: string; at: number }[]; rest: IrStmt[]; held: string[] }

function numberRow(host: LlvmEmitterContext, list: readonly IrStmt[], start: number): NumberRow | null {
  const first = list[start]!, taken = list[start + 1];
  const read = first.kind === "varDecl" && first.init ? rowRead(host, first.init) : null;
  if (first.kind !== "varDecl" || read === null || taken?.kind !== "varDecl" || taken.init?.kind !== "dynIterN") return null;
  const { list: from, index } = read, { value, count } = taken.init;
  if (from.kind !== "varRef" || index.kind !== "varRef" && index.kind !== "numLit" || count === 0 || count > 4) return null;
  const opened = value.kind === "seqExpr" && value.stmts.length === 1 ? value.stmts[0]! : null;
  if (opened?.kind !== "varDecl" || opened.init?.kind !== "varRef" || opened.init.localId !== first.localId) return null;
  const rest: IrStmt[] = [taken], names: NumberRow["names"] = [];
  for (let i = start + 2; i < list.length; i++) {
    const s = list[i]!, read = s.kind === "varDecl" ? s.init : null;
    if (s.kind !== "varDecl" || read?.kind !== "libCall" || read.fn !== "dyn.arrAt") break;
    const [pack, at] = read.args as [IrExpr, IrExpr];
    if (pack.kind !== "varRef" || pack.localId !== taken.localId || at.kind !== "numLit" || at.value >= count) break;
    rest.push(s);
    names.push({ id: s.localId, at: at.value });
  }
  return names.length === 0 ? null : { first, list: from, index, count, names, rest, held: [first.localId, taken.localId] };
}

/** Such a pattern: the row's numbers in place, or the statements as they are for a row of anything else. */
export function emitNumberRow(host: LlvmEmitterContext, row: NumberRow, emitPlain: () => void): void {
  const B = host.B, list = host.emitReadReceiver(row.list), index = host.emitExpr(row.index);
  const out = B.slot(), found = B.tmp(), plain = B.newLabel("row.p"), numbers = B.newLabel("row.n"), join = B.newLabel("row.j");
  B.entryAllocas.push(`${out} = alloca [${row.count} x double]`);
  host.declare(`declare zeroext i1 @scr_dyn_row_numbers(ptr, double, ${host.sizeType}, ptr)`);
  B.line(`${found} = call zeroext i1 @scr_dyn_row_numbers(ptr ${list.name}, double ${index.name}, ${host.sizeType} ${row.count}, ptr ${out})`);
  B.condBr(found, numbers, plain);
  B.startBlock(numbers);
  for (const id of row.held) B.line(`store ptr null, ptr ${host.binding(id).slot}`);
  for (const { id, at } of row.names) {
    const place = B.tmp(), value = B.tmp();
    B.line(`${place} = getelementptr inbounds double, ptr ${out}, i64 ${at}`);
    B.line(`${value} = load double, ptr ${place}`);
    B.line(`store ptr null, ptr ${host.binding(id).slot}`);
    B.line(`store double ${value}, ptr ${host.numberLocals.get(id)!}`);
  }
  B.br(join);
  B.startBlock(plain);
  emitPlain();
  B.br(join);
  B.startBlock(join);
}

/** The untyped locals of `fn` that become pairs: each is declared with a value, is written at least once from an expression
 * that makes a number without a box, and is read only as an operand or where a number is checked. */
export function findNumberLocals(host: LlvmEmitterContext, fn: IrFunction): { locals: string[]; rows: NumberRow[] } {
  if (!inlineHere(host) || fn.async || fn.generator) return { locals: [], rows: [] };
  const closed = new Set([...fn.params.map((p) => p.localId), ...(fn.captures ?? []).map((c) => c.localId)]);
  const open = new Set(fn.locals.filter((l) => l.type.kind === "dyn" && !l.boxed && !l.tdz && !closed.has(l.id)).map((l) => l.id));
  const numbers = new Set<string>(), held = new Set<string>();
  let rows: NumberRow[] = [];
  // Every place that names a local counts, so a node this doesn't know keeps the local as it is. So does a write inside an
  // expression, which could free the box its other operand has just read.
  let inside = 0;
  const visit = (node: unknown): void => {
    if (typeof node === "string") { open.delete(node); held.delete(node); }
    if (typeof node !== "object" || node === null || open.size === 0) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const row = (node[i] as IrStmt | null)?.kind === "varDecl" ? numberRow(host, node as IrStmt[], i) : null;
        if (row === null || !row.names.every((n) => open.has(n.id)) || !row.held.every((id) => open.has(id))) { visit(node[i]); continue; }
        rows.push(row);
        visit(row.list);
        visit(row.index);
        for (const { id } of row.names) numbers.add(id);
        for (const id of row.held) held.add(id);
        i += row.rest.length;
      }
      return;
    }
    const e = node as IrExpr | IrStmt;
    const operand = (value: IrExpr): void => { if (value.kind !== "varRef") visit(value); };
    if (e.kind === "libCall" && (isOperator(e) || relationOf(e) !== undefined)) { operand(e.args[0]!); operand(e.args[1]!); return; }
    // (a dynamic-tier function's operand: emitNumberLocalWord makes its word without a box)
    if (wordOfLocal(e as IrExpr) !== null) return;
    if (e.kind === "dynCheck" && e.type.kind === "f64" && e.inferredSite === undefined && e.pathIndex === undefined) return operand(e.value);
    const value = e.kind === "varDecl" ? e.init : e.kind === "assign" ? e.value : null;
    if (value !== null && (e.kind === "varDecl" || e.kind === "assign" && inside === 0) && open.has(e.localId)) {
      if (isOperator(value) || isElement(host, value) || plainNumber(value) !== null) numbers.add(e.localId);
      return visit(value);
    }
    const sequence = e.kind === "seqExpr" ? 1 : 0;
    inside += sequence;
    for (const key in e) if (key !== "loc" && key !== "type" && key !== "kind") visit((e as unknown as Record<string, unknown>)[key]);
    inside -= sequence;
  };
  if (open.size > 0) visit(fn.body);
  // (a row is read in place when nothing else names what holds it)
  rows = rows.filter((row) => row.names.every((n) => open.has(n.id)) && row.held.every((id) => held.has(id)));
  return { locals: [...open].filter((id) => numbers.has(id)), rows };
}

/** Declares or writes such a local; `slot` is its box's. */
export function storeNumberLocal(host: LlvmEmitterContext, id: string, slot: string, value: IrExpr, declares: boolean): void {
  const B = host.B;
  let pair: Pair;
  if (isOperator(value) || isElement(host, value) || plainNumber(value) !== null) pair = emitPair(host, value, false);
  else {
    const v = host.emitExpr(value);
    host.toFrame(v);
    const read = boxPair(host, v.name), drop = B.newLabel("num.u"), kept = B.newLabel("num.o"), from = B.currentLabel(), box = B.tmp();
    B.condBr(read.isNumber, drop, kept);
    B.startBlock(drop);
    host.releaseFrame(v.name, DYN);
    B.br(kept);
    B.startBlock(kept);
    B.line(`${box} = phi ptr [ null, %${drop} ], [ ${v.name}, %${from} ]`);
    pair = { ...read, box };
  }
  if (!declares) {
    const old = B.tmp(), held = B.tmp(), release = B.newLabel("num.r"), join = B.newLabel("num.w");
    B.line(`${old} = load ptr, ptr ${slot}`);
    B.line(`${held} = icmp ne ptr ${old}, null`);
    B.condBr(held, release, join);
    B.startBlock(release);
    host.releaseFrame(old, DYN);
    B.br(join);
    B.startBlock(join);
  }
  B.line(`store ptr ${pair.box}, ptr ${slot}`);
  B.line(`store double ${pair.number}, ptr ${host.numberLocals.get(id)!}`);
}

/** A read of such a local as an untyped value. */
export function boxNumberLocal(host: LlvmEmitterContext, e: IrExpr & { kind: "varRef" }): LlValue {
  const B = host.B, value = emitPair(host, e, false), make = B.newLabel("num.b"), keep = B.newLabel("num.h"), join = B.newLabel("num.k");
  B.condBr(value.isNumber, make, keep);
  B.startBlock(make);
  const made = B.tmp(), t = B.tmp();
  B.line(`${made} = call ptr @${host.dyn.toDynHelper(F64)}(double ${value.number})`);
  const makeEnd = B.currentLabel();
  B.br(join);
  B.startBlock(keep);
  const retained = host.retainFrame(value.box, DYN), keepEnd = B.currentLabel();
  B.br(join);
  B.startBlock(join);
  B.line(`${t} = phi ptr [ ${made}, %${makeEnd} ], [ ${retained}, %${keepEnd} ]`);
  return host.own({ name: t, type: DYN });
}

/** `js.fromDyn` of such a local (wordOfLocal), the jsword it makes: a number as an immediate word, without the box
 * boxNumberLocal would make for it, or the local's box under the cell tag (scr_js.h, jsword-encoding.ts). */
export function emitNumberLocalWord(host: LlvmEmitterContext, e: IrExpr & { kind: "libCall" }): LlValue | null {
  const local = wordOfLocal(e);
  if (local === null || numberLocal(host, local) === undefined) return null;
  const B = host.B, value = emitPair(host, local, false), immediate = B.newLabel("num.i"), cell = B.newLabel("num.c"), join = B.newLabel("num.x");
  B.condBr(value.isNumber, immediate, cell);
  B.startBlock(immediate);
  const raw = B.tmp(), nan = B.tmp(), bits = B.tmp();
  B.line(`${raw} = bitcast double ${value.number} to i64`);
  B.line(`${nan} = fcmp uno double ${value.number}, ${value.number}`);
  B.line(`${bits} = select i1 ${nan}, i64 ${JS_BITS.canonicalNan}, i64 ${raw}`);
  const immediateEnd = B.currentLabel();
  B.br(join);
  B.startBlock(cell);
  const retained = host.retainFrame(value.box, DYN), address = B.tmp(), tagged = B.tmp();
  B.line(`${address} = ptrtoint ptr ${retained} to i64`);
  B.line(`${tagged} = or i64 ${address}, ${JS_BITS.cellTag}`);
  const cellEnd = B.currentLabel();
  B.br(join);
  B.startBlock(join);
  const word = B.tmp(), t = B.tmp();
  B.line(`${word} = phi i64 [ ${bits}, %${immediateEnd} ], [ ${tagged}, %${cellEnd} ]`);
  B.line(`${t} = inttoptr i64 ${word} to ptr`);
  return host.own({ name: t, type: e.type });
}

function emitPair(host: LlvmEmitterContext, e: IrExpr, borrowed: boolean): Pair {
  const B = host.B, number = plainNumber(e);
  if (number) return { isNumber: "true", number: host.emitExpr(number).name, box: "null", result: false };
  if (isOperator(e)) return emitOperator(host, e);
  if (isElement(host, e)) return emitElement(host, e);
  const local = numberLocal(host, e);
  if (local !== undefined) {
    const box = B.tmp(), held = B.tmp(), isNumber = B.tmp();
    B.line(`${box} = load ptr, ptr ${host.binding((e as IrExpr & { kind: "varRef" }).localId).slot}`);
    B.line(`${held} = load double, ptr ${local}`);
    B.line(`${isNumber} = icmp eq ptr ${box}, null`);
    return { isNumber, number: held, box, result: false };
  }
  return boxPair(host, (borrowed ? host.emitReadReceiver(e) : host.emitExpr(e)).name);
}

/** The value in `box`, read in place. */
function boxPair(host: LlvmEmitterContext, box: string): Pair {
  const B = host.B, kindAt = B.tmp(), kind = B.tmp(), isNumber = B.tmp(), numberAt = B.tmp(), value = B.tmp();
  B.line(`${kindAt} = getelementptr inbounds i8, ptr ${box}, i64 ${KIND_AT} ; ->kind`);
  B.line(`${kind} = load i32, ptr ${kindAt}`);
  B.line(`${isNumber} = icmp eq i32 ${kind}, ${NUMBER_KIND}`);
  B.line(`${numberAt} = getelementptr inbounds i8, ptr ${box}, i64 ${NUMBER_AT} ; ->v`);
  B.line(`${value} = load double, ptr ${numberAt}`);
  return { isNumber, number: value, box, result: false };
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
    const op = e.args[2], relation = relationOf(e);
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
  if (!isOperator(e) || !e.args.slice(0, 2).some((a) => isOperator(a) || isElement(host, a) || plainNumber(a) !== null || numberLocal(host, a) !== undefined)) return null;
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

/** `value` read as a number: an operator's result, a list's element or such a local with no box, or null for any other expression. Where the value is no number,
 * `check` names the helper that throws. */
export function emitDynNumberCheck(host: LlvmEmitterContext, value: IrExpr, check: () => string, note?: () => void): LlValue | null {
  if (!inlineHere(host) || !isOperator(value) && !isElement(host, value) && numberLocal(host, value) === undefined) return null;
  const B = host.B, pair = emitPair(host, value, false);
  const fail = B.newLabel("num.n"), done = B.newLabel("num.d"), from = B.currentLabel();
  B.condBr(pair.isNumber, done, fail, RARE);
  B.startBlock(fail);
  const held = pair.result ? host.own({ name: pair.box, type: DYN }) : null, checked = B.tmp();
  B.line(`${checked} = call double @${check()}(ptr ${pair.box}, ptr null)`);
  host.emitPendingCheck(undefined, false, undefined, note);
  if (held) {
    host.toFrame(held);
    host.releaseFrame(pair.box, DYN);
  }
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
