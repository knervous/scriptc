/* A class's table for a computed member (`value[key]`, `key in value`): one arm per member name, over the instance's property
 * bag, which knows the properties the instance has (a declared field's value stays in its slot).
 *
 * Each arm used to carry its whole answer: "own in the bag? the field, else the bag". In a large program of classes those
 * repeated guards were a fifth of the emitted code. Here the guard runs once, with the key itself, and an arm is the comparison
 * and the value. */
import { BOOL, DYN, type IrExpr, type IrStmt, type SrcLoc, STRING, VOID } from "../../ir/ir.js";

type Arm = Extract<IrStmt, { kind: "if" }>;

export type KeyTable = {
  /** One `if (key === "name") { ... }` per name, each always answering. */
  readonly arms: readonly IrStmt[];
  /** The key as a string. */
  readonly key: IrExpr;
  /** The instance's property bag. */
  readonly bag: IrExpr;
  /** The bag's answer for the key, once the arms have none: `dyn.bagGet` or `dyn.reflectGet`, or the probe. */
  readonly answer: (bag: IrExpr, key: IrExpr) => Extract<IrExpr, { kind: "libCall" }>;
  /** The base class's table for this dispatcher, which holds the arms of the fields inherited from it. */
  readonly base: IrStmt | null;
  readonly loc: SrcLoc;
};

/** The local a table keeps the bag in. */
export const BAG_LOCAL = { id: "p.bag", name: "bag", type: DYN, mutable: false } as const;

const armName = (arm: IrStmt): string | null => arm.kind === "if" && arm.cond.kind === "strEq" && arm.cond.right.kind === "strLit" ? arm.cond.right.value : null;
const isKey = (e: IrExpr | undefined, name: string): boolean => e?.kind === "strLit" ? e.value === name : e?.kind === "dynFrom" && isKey(e.value, name);
const isCall = (e: IrExpr | null | undefined, fn: string, name: string): boolean => e?.kind === "libCall" && e.fn === fn && isKey(e.args[1], name);

/** Whether `cond` is true exactly for an instance with an own property `name`: the bag's answer, or the two forms that ask it
 * only when it has to (no bag, or no delete has run). */
function ownTest(cond: IrExpr, name: string): boolean {
  if (isCall(cond, "dyn.hasOwn", name)) return true;
  if (cond.kind !== "ternary") return false;
  const literal = (e: IrExpr, value: boolean): boolean => e.kind === "boolLit" && e.value === value;
  return cond.cond.kind === "libCall" && cond.cond.fn === "dyn.bagDeleted" && isCall(cond.then, "dyn.hasOwn", name) && literal(cond.else_, true) ||
    cond.cond.kind === "dynTest" && cond.cond.test === "undefined" && literal(cond.then, false) && isCall(cond.else_, "dyn.hasOwn", name);
}

/** A read table (`value[key]`, Reflect.get): an own property first (a declared field's slot, else the bag's value), then the
 * accessors and the class, then what the prototype's data holds, then the methods. */
export function readKeyTable(table: KeyTable): IrStmt[] {
  const { loc, key } = table;
  const bag: IrExpr = { kind: "varRef", localId: BAG_LOCAL.id, type: DYN, loc };
  const answer = table.answer(bag, key);
  const own: IrStmt[] = [], plain: IrStmt[] = [], methods: IrStmt[] = [], whole: IrStmt[] = [];
  for (const arm of table.arms) {
    const name = armName(arm);
    const [first, ...rest] = (arm as Arm).then;
    const answers = (e: IrExpr | null | undefined): boolean => isCall(e, answer.fn, name!);
    if (name === null || !first) { whole.push(arm); continue; }
    const value = first.kind === "return" && rest.length === 0 && first.value?.kind === "ternary" && ownTest(first.value.cond, name) ? first.value : null;
    if (value && answers(value.else_)) own.push({ ...(arm as Arm), then: [{ kind: "return", value: value.then, loc }] });
    else if (value && answers(value.then)) plain.push({ ...(arm as Arm), then: [{ kind: "return", value: value.else_, loc }] });
    else if (first.kind === "return" && rest.length === 0 && answers(first.value)) continue;
    else if (first.kind === "if" && !first.else_ && first.then.length === 1 && first.then[0]!.kind === "return" && answers(first.then[0]!.value)) {
      if (ownTest(first.cond, name)) plain.push({ ...(arm as Arm), then: rest });
      else if (isCall(first.cond, "dyn.hasKey", name)) methods.push({ ...(arm as Arm), then: rest });
      else whole.push(arm);
    } else whole.push(arm);
  }
  const bagAnswer: IrStmt = { kind: "return", value: answer, loc };
  const asks = (fn: "dyn.hasOwn" | "dyn.hasKey", then: IrStmt[]): IrStmt => ({ kind: "if", cond: { kind: "libCall", fn, args: [bag, key], type: BOOL, loc }, then, else_: null, loc });
  return [...whole, { kind: "varDecl", localId: BAG_LOCAL.id, init: table.bag, loc },
    ...(own.length || plain.length || table.base ? [asks("dyn.hasOwn", [...own, table.base ?? bagAnswer])] : []),
    ...plain, ...(methods.length ? [asks("dyn.hasKey", [bagAnswer]), ...methods] : []), bagAnswer];
}

/** A probe's table (`key in value`, hasOwnProperty, propertyIsEnumerable): the arms the bag does not answer, then the bag. */
export function probeKeyTable(table: KeyTable): IrStmt[] {
  const answer = table.answer(table.bag, table.key);
  return [...table.arms.filter((arm) => {
    const name = armName(arm);
    const [first] = (arm as Arm).then;
    return name === null || first?.kind !== "return" || !isCall(first.value, answer.fn, name);
  }), { kind: "return", value: answer, loc: table.loc }];
}

/** The key of a table as `fn`'s argument: `dyn.reflectGet` takes an untyped key. */
export const keyArgument = (fn: string, key: IrExpr, loc: SrcLoc): IrExpr =>
  fn === "dyn.reflectGet" && key.type.kind === STRING.kind ? { kind: "dynFrom", value: key, type: DYN, loc } : key;

export type WriteTable = {
  /** One `if (key === "name") { ... }` per name, each always answering. */
  readonly arms: readonly IrStmt[];
  readonly key: IrExpr;
  /** The class's name, as the refusal of a method's name says it. */
  readonly className: string;
  /** Whether every instance has the field from its construction, unless a delete has run (rootDefinedField). */
  readonly constructed: (field: string) => boolean;
  /** Reflect.set: the write answers whether it was made, and may name another receiver. */
  readonly reflect: boolean;
  /** The write of a name with no arm, always answering: the bag's. */
  readonly fallback: readonly IrStmt[];
  /** The base class's table for this dispatcher, which holds the arms of the fields inherited from it. */
  readonly base: IrStmt | null;
  readonly loc: SrcLoc;
};

/** The helpers whose plain field stores record the field's creation themselves, at the end of the table. */
export const storesRecordedByTable = (statement: Extract<IrStmt, { kind: "fieldSet" }>): boolean => isStored(statement.value) && isLocal(statement.obj, "p.receiver");
const isLocal = (e: IrExpr | undefined, id: string): boolean => e?.kind === "varRef" && e.localId === id;
const isStored = (e: IrExpr | undefined): boolean => isLocal(e, "p.1");
export const methodAssignment = (name: string, className: string): [string, string] =>
  [`assigning '`, `', a method of a compiled ${className} instance, through an untyped reference is not supported yet (the instance's calls are dispatched statically)`].map((part, i) => i === 0 ? part + name : part) as [string, string];

/** A write table (`value[key] = stored`, Reflect.set). A field's arm is its store alone: the test for another receiver before the
 * stores and the record of a field's creation after them run once, with the key. The names of methods, whose assignment is
 * refused, share one throw, and a name whose write is the bag's has no arm. */
export function writeKeyTable(table: WriteTable): IrStmt[] {
  const { loc, key, reflect } = table;
  const value = (v: boolean): IrExpr => ({ kind: "boolLit", value: v, type: BOOL, loc });
  const done: IrStmt = { kind: "return", value: reflect ? value(true) : null, loc };
  const self: IrExpr = { kind: "varRef", localId: "p.0", type: DYN, loc }, stored: IrExpr = { kind: "varRef", localId: "p.1", type: DYN, loc };
  const whole: IrStmt[] = [], stores: { arm: Arm; store: Extract<IrStmt, { kind: "fieldSet" }>; constructed: boolean }[] = [], refused: Arm[] = [], plain: Arm[] = [];
  for (const statement of table.arms) {
    const name = armName(statement), arm = statement as Arm;
    if (name === null) { whole.push(statement); continue; }
    const body = reflect && arm.then.length === 3 && arm.then[0]!.kind === "if" && foreignReceiver(arm.then[0]!, name) ? arm.then.slice(1) : arm.then;
    const [first, second] = body;
    if (body.length === 2 && first!.kind === "fieldSet" && first!.field === name && (!reflect || body !== arm.then) && storesRecordedByTable(first!) && second!.kind === "return") {
      stores.push({ arm, store: first!, constructed: table.constructed(name) });
    } else if (body.length === 1 && first!.kind === "throw" && first!.value.kind === "libCall" && first!.value.args[0]?.kind === "strLit" &&
      first!.value.args[0].value === methodAssignment(name, table.className).join("")) refused.push(arm);
    else if (reflect ? body.length === 1 && first!.kind === "return" && isCall(first!.value, "dyn.reflectSet", name)
      : body.length === 2 && first!.kind === "exprStmt" && isCall(first!.expr, "dyn.bagSet", name)) plain.push(arm);
    else whole.push(arm);
  }
  const anyOf = (arms: readonly Arm[]): IrExpr => arms.map((arm) => arm.cond).reduce((left, right) => ({ kind: "logical", op: "||", left, right, type: BOOL, loc }));
  const when = (cond: IrExpr, then: readonly IrStmt[]): IrStmt => ({ kind: "if", cond, then: [...then], else_: null, loc });
  const text = (v: string): IrExpr => ({ kind: "strLit", value: v, type: STRING, loc });
  const out: IrStmt[] = [...whole];
  if (refused.length) {
    const [before, after] = methodAssignment("", table.className);
    out.push(when(anyOf(refused), [{ kind: "throw", value: { kind: "libCall", fn: "error.new", args: [
      { kind: "strConcat", left: { kind: "strConcat", left: text(before), right: key, type: STRING, loc }, right: text(after), type: STRING, loc },
    ], type: { kind: "object", className: "%TypeError" }, loc }, loc }]));
  }
  // The base's table may have an arm of its own for such a name.
  if (plain.length && table.base) out.push(when(anyOf(plain), table.fallback));
  const rest = table.base ? [table.base] : [...table.fallback];
  if (!stores.length) return [...out, ...rest];
  if (reflect) out.push(when({ kind: "dynScalarEq", left: self, right: { kind: "varRef", localId: "p.reflectReceiver", type: DYN, loc }, negated: true, type: BOOL, loc }, [
    when(anyOf(stores.map((s) => s.arm)), [{ kind: "return", value: { kind: "libCall", fn: "dyn.reflectSetData",
      args: [{ kind: "varRef", localId: "p.reflectReceiver", type: DYN, loc }, { kind: "dynFrom", value: key, type: DYN, loc }, stored], type: BOOL, loc }, loc }]),
  ]));
  const arms = (constructed: boolean, label: string): IrStmt[] => stores.filter((s) => s.constructed === constructed)
    .map(({ arm, store }) => ({ ...arm, then: [store, { kind: "break", label, loc }] }));
  const created: IrStmt = { kind: "exprStmt", expr: { kind: "call", callee: "%dyn.class.fieldNamed", args: [self, key], type: VOID, loc }, loc };
  return [...out,
    { kind: "block", labels: ["created"], body: [
      { kind: "block", labels: ["stored"], body: [...arms(true, "stored"), ...arms(false, "created"), ...rest], loc },
      when({ kind: "unary", op: "!", operand: { kind: "libCall", fn: "dyn.bagDeleted", args: [], type: BOOL, loc }, type: BOOL, loc }, [done]),
    ], loc },
    created, done];
}

/** `if (instance !== receiver) return Reflect's write on the receiver itself`, as reflectPropertyBody begins a field's arm. */
const foreignReceiver = (statement: Arm, name: string): boolean => statement.cond.kind === "dynScalarEq" && statement.cond.negated === true &&
  isLocal(statement.cond.right, "p.reflectReceiver") && statement.then.length === 1 && statement.then[0]!.kind === "return" && isCall(statement.then[0]!.value, "dyn.reflectSetData", name);
