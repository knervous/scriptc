/* A class's table for a computed member (`value[key]`, `key in value`): one arm per member name, over the instance's property
 * bag, which knows the properties the instance has (a declared field's value stays in its slot).
 *
 * Each arm used to carry its whole answer: "own in the bag? the field, else the bag". In a large program of classes those
 * repeated guards were a fifth of the emitted code. Here the guard runs once, with the key itself, and an arm is the comparison
 * and the value.
 *
 * On the LLVM lane a field with a plain value has no arm either: the runtime finds it in the class's own field table
 * (backend/llvm/field-tables.ts) by the instance's class number. A class with no other members then needs no table of its own:
 * every such class has the same one.
 *
 * A TypeScript class keeps its declared fields out of the bag: they are always there. Its tables (slotReadTable, slotProbeTable,
 * slotWriteTable) answer for them first, then ask the bag, again with the key itself. The arms of the fields stay here, for the
 * passes that choose a field's layout by what reads and stores it. The LLVM backend emits them as one search of the class's
 * field table (backend/llvm/key-fields.ts). */
import { BOOL, DYN, F64, type IrExpr, type IrStmt, type SrcLoc, STRING, VOID } from "../../ir/ir.js";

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
  /** The class's declared fields, when the field table answers for every inherited one (plainField); else null. */
  readonly fields: ReadonlySet<string> | null;
  readonly loc: SrcLoc;
};

/** The local a table keeps the bag in. */
export const BAG_LOCAL = { id: "p.bag", name: "bag", type: DYN, mutable: false } as const;
/** The locals of a field table's answers: the value read, and what a store did. */
export const FIELD_LOCAL = { id: "p.field", name: "field", type: DYN, mutable: false } as const;
export const STORED_LOCAL = { id: "p.stored", name: "stored", type: F64, mutable: false } as const;

/** Whether the field table answers for a field of type `type`: an untyped one, whose slot holds its value as it is. */
export const plainField = (type: { readonly kind: string }): boolean => type.kind === "dyn";
const fieldAnswer = (e: IrExpr | null): boolean => e?.kind === "fieldGet" && isLocal(e.obj, "p.receiver") && plainField(e.type);
const fieldCall = (fn: "dyn.classFieldGet" | "dyn.classFieldHas", key: IrExpr, loc: SrcLoc): IrExpr =>
  ({ kind: "libCall", fn, args: [{ kind: "varRef", localId: "p.0", type: DYN, loc }, key], type: fn === "dyn.classFieldGet" ? DYN : BOOL, loc });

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
  // A declared field the bag answers for has to stay ahead of the field table.
  const named = new Set(own.map(armName));
  const tabled = table.fields !== null && table.arms.every((arm) => named.has(armName(arm)) || whole.includes(arm) || !table.fields!.has(armName(arm)!));
  const asks = (fn: "dyn.hasOwn" | "dyn.hasKey", then: IrStmt[]): IrStmt => ({ kind: "if", cond: { kind: "libCall", fn, args: [bag, key], type: BOOL, loc }, then, else_: null, loc });
  return [...whole, { kind: "varDecl", localId: BAG_LOCAL.id, init: table.bag, loc },
    ...(tabled && (own.length || table.base) ? [asks("dyn.hasOwn", [
      ...own.filter((arm) => !fieldAnswer(((arm as Arm).then[0] as Extract<IrStmt, { kind: "return" }>).value)), ...fromFieldTable(key, loc), bagAnswer])]
      : own.length || plain.length || table.base ? [asks("dyn.hasOwn", [...own, table.base ?? bagAnswer])] : []),
    ...plain, ...(methods.length ? [asks("dyn.hasKey", [bagAnswer]), ...methods] : []), bagAnswer];
}

/** `return` the value of the declared field the key names, if it names one. An undefined value is asked about: no field
 * answers undefined too. */
const fromFieldTable = (key: IrExpr, loc: SrcLoc): IrStmt[] => {
  const field: IrExpr = { kind: "varRef", localId: FIELD_LOCAL.id, type: DYN, loc };
  return [{ kind: "varDecl", localId: FIELD_LOCAL.id, init: fieldCall("dyn.classFieldGet", key, loc), loc },
    { kind: "if", cond: { kind: "logical", op: "||", left: { kind: "unary", op: "!", operand: { kind: "dynTest", test: "undefined", value: field, type: BOOL, loc }, type: BOOL, loc },
      right: fieldCall("dyn.classFieldHas", key, loc), type: BOOL, loc }, then: [{ kind: "return", value: field, loc }], else_: null, loc }];
};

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
  /** As a read table's. */
  readonly fields: ReadonlySet<string> | null;
  readonly loc: SrcLoc;
};

/** The helpers whose plain field stores record the field's creation themselves, at the end of the table. */
export const storesRecordedByTable = (statement: Extract<IrStmt, { kind: "fieldSet" }>): boolean => isStored(statement.value) && isLocal(statement.obj, "p.receiver");
const isLocal = (e: IrExpr | undefined, id: string): boolean => e?.kind === "varRef" && e.localId === id;
const isStored = (e: IrExpr | undefined): boolean => isLocal(e, "p.1");
export const getterAlone = (name: string, className: string): string => `Cannot set property ${name} of #<${className}> which has only a getter`;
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
  const tabled = table.fields !== null && [...refused, ...plain].every((arm) => !table.fields!.has(armName(arm)!));
  if (tabled && (stores.length || table.base)) {
    // Every field that is left is an untyped one: the class's field table has it.
    const result: IrExpr = { kind: "varRef", localId: STORED_LOCAL.id, type: F64, loc };
    const is = (n: number): IrExpr => ({ kind: "bin", op: "===", left: result, right: { kind: "numLit", value: n, type: F64, loc }, type: BOOL, loc });
    if (reflect) out.push(when({ kind: "dynScalarEq", left: self, right: { kind: "varRef", localId: "p.reflectReceiver", type: DYN, loc }, negated: true, type: BOOL, loc }, [
      when(fieldCall("dyn.classFieldHas", key, loc), [{ kind: "return", value: { kind: "libCall", fn: "dyn.reflectSetData",
        args: [{ kind: "varRef", localId: "p.reflectReceiver", type: DYN, loc }, { kind: "dynFrom", value: key, type: DYN, loc }, stored], type: BOOL, loc }, loc }]),
    ]));
    return [...out, { kind: "varDecl", localId: STORED_LOCAL.id, init: { kind: "libCall", fn: "dyn.classFieldSet", args: [self, key, stored], type: F64, loc }, loc },
      when(is(1), [done]),
      when(is(2), [{ kind: "exprStmt", expr: { kind: "call", callee: "%dyn.class.fieldNamed", args: [self, key], type: VOID, loc }, loc }, done]),
      ...table.fallback];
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

const bool = (value: boolean, loc: SrcLoc): IrExpr => ({ kind: "boolLit", value, type: BOOL, loc });
const isBool = (e: IrExpr | null | undefined, value: boolean): boolean => e?.kind === "boolLit" && e.value === value;
const when = (cond: IrExpr, then: readonly IrStmt[], loc: SrcLoc): Arm => ({ kind: "if", cond, then: [...then], else_: null, loc });
const anyOf = (arms: readonly Arm[], loc: SrcLoc): IrExpr => arms.map((arm) => arm.cond).reduce((left, right) => ({ kind: "logical", op: "||", left, right, type: BOOL, loc }));

/** The declared field of the instance whose untyped value is `e`, or null. */
export function slotRead(e: IrExpr | null): Extract<IrExpr, { kind: "fieldGet" }> | null {
  const at = e?.kind === "dynFrom" && e.fnName === undefined && e.fnLength === undefined ? e.value : e;
  return at?.kind === "fieldGet" && isLocal(at.obj, "p.receiver") && (at !== e || at.type.kind === "dyn") ? at : null;
}

/** The declared fields a class inherits are its base's table's to answer. */
const inheritedFields = (table: { readonly key: IrExpr; readonly base: IrStmt | null; readonly loc: SrcLoc }): IrStmt[] =>
  table.base ? [when(fieldCall("dyn.classFieldHas", table.key, table.loc), [table.base], table.loc)] : [];

/** As `cond`, which asks the instance's bag for one name (ownTest), for the name in `key`. */
function ownTestOf(cond: IrExpr, key: IrExpr): IrExpr {
  if (cond.kind === "ternary") return { ...cond, then: ownTestOf(cond.then, key), else_: ownTestOf(cond.else_, key) };
  return cond.kind === "libCall" && cond.fn === "dyn.hasOwn" ? { ...cond, args: [cond.args[0]!, key] } : cond;
}

/** A TypeScript class's read table: the declared fields, then an own property of another name, then the accessors and the
 * class, then what the prototype's data holds, then the methods. */
export function slotReadTable(table: KeyTable): IrStmt[] {
  const { loc, key } = table;
  const bag: IrExpr = { kind: "varRef", localId: BAG_LOCAL.id, type: DYN, loc };
  const answer = table.answer(table.bag, key);
  const whole: IrStmt[] = [], slots: Arm[] = [], plain: Arm[] = [], methods: Arm[] = [], tests: IrExpr[] = [];
  for (const statement of table.arms) {
    const name = armName(statement), arm = statement as Arm, [first, ...rest] = arm.then;
    const answers = (e: IrExpr | null | undefined): boolean => isCall(e, answer.fn, name!);
    if (name === null || !first) whole.push(statement);
    else if (first.kind === "return") {
      const value = first.value;
      if (slotRead(value)) slots.push(arm);
      else if (value?.kind === "ternary" && ownTest(value.cond, name) && answers(value.then)) {
        plain.push({ ...arm, then: [{ kind: "return", value: value.else_, loc }] });
        tests.push(value.cond);
      } else if (!answers(value)) whole.push(arm);
    } else if (first.kind === "if" && !first.else_ && first.then.length === 1 && first.then[0]!.kind === "return" && answers(first.then[0]!.value)) {
      if (ownTest(first.cond, name)) {
        plain.push({ ...arm, then: rest });
        tests.push(first.cond);
      } else if (isCall(first.cond, "dyn.hasKey", name)) methods.push({ ...arm, then: rest });
      else whole.push(arm);
    } else whole.push(arm);
  }
  // The test that leaves an instance without a bag as it is, where one of the arms has it.
  const own = tests.find((test) => test.kind === "ternary") ?? tests[0];
  const answered = table.answer(bag, key);
  return [...whole, ...slots, ...inheritedFields(table),
    ...(own ? [when(ownTestOf(own, key), [{ kind: "return", value: answer, loc }], loc)] : []), ...plain,
    ...(methods.length ? [{ kind: "varDecl", localId: BAG_LOCAL.id, init: table.bag, loc } as const,
      when({ kind: "libCall", fn: "dyn.hasKey", args: [bag, key], type: BOOL, loc }, [{ kind: "return", value: answered, loc }], loc), ...methods,
      { kind: "return", value: answered, loc } as const] : [{ kind: "return", value: answer, loc } as const])];
}

/** A TypeScript class's probe: its declared fields are there, and for `in` its members too. */
export function slotProbeTable(table: KeyTable): IrStmt[] {
  const { loc, key } = table;
  const answer = table.answer(table.bag, key);
  const whole: IrStmt[] = [], there: Arm[] = [];
  for (const statement of table.arms) {
    const name = armName(statement), arm = statement as Arm, first = arm.then[0];
    const value = name !== null && first?.kind === "return" ? first.value : null;
    if (isBool(value, true)) { if (!table.fields!.has(name!)) there.push(arm); }
    else if (!value || !isCall(value, answer.fn, name!)) whole.push(statement);
  }
  const yes: IrStmt = { kind: "return", value: bool(true, loc), loc };
  return [...whole, ...(table.fields!.size ? [when(fieldCall("dyn.classFieldHas", key, loc), [yes], loc)] : []),
    ...(there.length ? [when(anyOf(there, loc), [yes], loc)] : []), { kind: "return", value: answer, loc }];
}

/** A TypeScript class's write table: its setters, the names whose assignment is refused, its declared fields, the bag. */
export function slotWriteTable(table: WriteTable): IrStmt[] {
  const { loc, key, reflect, className } = table;
  const whole: IrStmt[] = [], slots: Arm[] = [], methods: Arm[] = [], getters: Arm[] = [], refused: Arm[] = [];
  for (const statement of table.arms) {
    const name = armName(statement), arm = statement as Arm;
    if (name === null) { whole.push(statement); continue; }
    const body = reflect && arm.then[0]?.kind === "if" && foreignReceiver(arm.then[0], name) ? arm.then.slice(1) : arm.then;
    const [first, second] = body;
    const thrown = body.length === 1 && first!.kind === "throw" && first!.value.kind === "libCall" && first!.value.fn === "error.new" && first!.value.args[0]?.kind === "strLit" ? first!.value.args[0].value : null;
    if (body.length === 2 && first!.kind === "fieldSet" && first!.field === name && isLocal(first!.obj, "p.receiver") && second!.kind === "return" && (!reflect || body !== arm.then)) slots.push({ ...arm, then: body });
    else if (thrown === methodAssignment(name, className).join("")) methods.push(arm);
    else if (thrown === getterAlone(name, className)) getters.push(arm);
    else if (reflect && body.length === 1 && first!.kind === "return" && isBool(first!.value, false)) refused.push(arm);
    else if (!(reflect ? body.length === 1 && first!.kind === "return" && isCall(first!.value, "dyn.reflectSet", name)
      : body.length === 2 && first!.kind === "exprStmt" && isCall(first!.expr, "dyn.bagSet", name))) whole.push(arm);
  }
  const text = (value: string): IrExpr => ({ kind: "strLit", value, type: STRING, loc });
  const join = (left: IrExpr, right: IrExpr): IrExpr => ({ kind: "strConcat", left, right, type: STRING, loc });
  const refuse = (arms: readonly Arm[], before: string, after: string): IrStmt[] => arms.length ? [when(anyOf(arms, loc), [{ kind: "throw", value: {
    kind: "libCall", fn: "error.new", args: [join(join(text(before), key), text(after))], type: { kind: "object", className: "%TypeError" }, loc }, loc }], loc)] : [];
  const self: IrExpr = { kind: "varRef", localId: "p.0", type: DYN, loc }, receiver: IrExpr = { kind: "varRef", localId: "p.reflectReceiver", type: DYN, loc };
  const [getterBefore, getterAfter] = getterAlone("\0", className).split("\0") as [string, string];
  return [...whole, ...refuse(methods, ...methodAssignment("", className)), ...refuse(getters, getterBefore, getterAfter),
    ...(refused.length ? [when(anyOf(refused, loc), [{ kind: "return", value: bool(false, loc), loc }], loc)] : []),
    ...(reflect && (slots.length || table.base) ? [when({ kind: "dynScalarEq", left: self, right: receiver, negated: true, type: BOOL, loc }, [
      when(fieldCall("dyn.classFieldHas", key, loc), [{ kind: "return", value: { kind: "libCall", fn: "dyn.reflectSetData",
        args: [receiver, { kind: "dynFrom", value: key, type: DYN, loc }, { kind: "varRef", localId: "p.1", type: DYN, loc }], type: BOOL, loc }, loc }], loc)], loc)] : []),
    ...slots, ...inheritedFields(table), ...table.fallback];
}
