import { expect, test } from "vitest";
import { analyzeIntegerRanges } from "./integer-ranges-wasmgc.js";
import { BOOL, F64, type IrExpr, type IrFunction, type IrStmt } from "./ir.js";

const loc = { file: "test.ts", start: 0, end: 0 };
const num = (value: number): IrExpr => ({ loc, kind: "numLit", value, type: F64 });
const ref = (localId = "x"): IrExpr => ({ loc, kind: "varRef", localId, type: F64 });
const bin = (op: Extract<IrExpr, { kind: "bin" }>["op"], left: IrExpr, right: IrExpr): IrExpr => ({ loc, kind: "bin", op, left, right, type: F64 });
const assign = (value: IrExpr): IrStmt => ({ loc, kind: "assign", localId: "x", value });
const fn = (body: IrStmt[], boxed = false): IrFunction => ({ loc, name: "f", params: [], returnType: F64, locals: [{ id: "x", name: "x", type: F64, mutable: true, ...(boxed ? { boxed: true as const } : {}) }], body });

test("tracks exact additions and bitwise conversions through assignments", () => {
  const sum = bin("+", ref(), bin("<<", ref(), num(3)));
  const unsigned = bin(">>>", ref(), num(0));
  const ranges = analyzeIntegerRanges(fn([assign(bin("|", num(0), num(0))), assign(sum), { loc, kind: "return", value: unsigned }]));
  expect(ranges.get(sum)).toEqual({ min: -4294967296, max: 4294967294 });
  expect(ranges.get(unsigned)).toEqual({ min: 0, max: 4294967295 });
});

test("rejects negative zero, fractions, nonfinite values and imprecise sums", () => {
  for (const value of [-0, 0.5, NaN, Infinity, -Infinity, 9007199254740992]) {
    const sum = bin("+", num(value), num(0));
    expect(analyzeIntegerRanges(fn([{ loc, kind: "return", value: sum }])).get(sum)).toBeNull();
  }
  const exact = bin("-", num(Number.MAX_SAFE_INTEGER), num(1));
  const rounded = bin("+", num(Number.MAX_SAFE_INTEGER), num(2));
  const ranges = analyzeIntegerRanges(fn([assign(exact), { loc, kind: "return", value: rounded }]));
  expect(ranges.get(exact)).toEqual({ min: 9007199254740990, max: 9007199254740990 });
  expect(ranges.get(rounded)).toBeNull();
});

test("preserves uncaptured slots across calls and invalidates writes and boxed locals", () => {
  const sum = (): IrExpr => bin("+", ref(), num(1));
  const call: IrExpr = { loc, kind: "call", callee: "unknown", args: [], type: F64 };
  const afterCall = sum();
  const afterBlock = sum();
  const boxed = sum();
  const ranges = analyzeIntegerRanges(fn([
    assign(num(1)), { loc, kind: "exprStmt", expr: call }, assign(afterCall),
    assign(num(1)), { loc, kind: "block", body: [assign(num(Infinity))] }, { loc, kind: "return", value: afterBlock },
  ]));
  expect(ranges.get(afterCall)).toEqual({ min: 2, max: 2 });
  expect(ranges.get(afterBlock)).toBeNull();
  expect(analyzeIntegerRanges(fn([assign(num(1)), { loc, kind: "return", value: boxed }], true)).get(boxed)).toBeNull();
});

test("analyzes nested bodies independently and snapshots operands before writes", () => {
  const before = ref();
  const write: IrExpr = { loc, kind: "assignExpr", localId: "x", value: num(Infinity), type: F64 };
  const after = ref();
  const nested = bin("+", ref(), num(1));
  const ranges = analyzeIntegerRanges(fn([
    assign(num(1)), { loc, kind: "exprStmt", expr: bin("|", before, write) }, { loc, kind: "exprStmt", expr: after },
    { loc, kind: "block", body: [assign(num(2)), { loc, kind: "return", value: nested }] },
  ]));
  expect(ranges.get(before)).toEqual({ min: 1, max: 1 });
  expect(ranges.get(after)).toBeNull();
  expect(ranges.get(nested)).toEqual({ min: 3, max: 3 });
});

test("shared expression objects never inherit a proof from another occurrence", () => {
  const shared = ref();
  const ranges = analyzeIntegerRanges(fn([
    assign(num(1)), { loc, kind: "exprStmt", expr: shared }, assign(num(Infinity)),
    { loc, kind: "return", value: { loc, kind: "call", callee: "unknown", args: [shared], type: F64 } },
  ]));
  expect(ranges.get(shared)).toBeNull();
});

const condition = (op: Extract<IrExpr, { kind: "bin" }>["op"], left: IrExpr, right: IrExpr): IrExpr => ({ loc, kind: "bin", op, left, right, type: BOOL });
const observe = (value: IrExpr): IrStmt => ({ loc, kind: "exprStmt", expr: value });

test("joins branch assignments and refines signed masks on guarded paths", () => {
  const inside = ref(), joined = ref();
  const ranges = analyzeIntegerRanges(fn([
    assign(bin("|", ref("unknown"), num(0))),
    { loc, kind: "if", cond: condition(">=", ref(), num(0)), then: [observe(inside), assign(bin("&", ref(), num(255)))], else_: [assign(num(7))] },
    observe(joined),
  ]));
  expect(ranges.get(inside)).toEqual({ min: 0, max: 2147483647 });
  expect(ranges.get(joined)).toEqual({ min: 0, max: 255 });
});

test("assignment snapshots and lazy joins do not overwrite earlier operands", () => {
  const before = ref(), after = ref(), last = ref();
  const write: IrExpr = { loc, kind: "assignExpr", localId: "x", value: num(3), type: F64 };
  const ternary: IrExpr = { loc, kind: "ternary", cond: condition("===", ref("flag"), num(0)), then: write, else_: num(5), type: F64 };
  const ranges = analyzeIntegerRanges(fn([assign(num(1)), observe(bin("+", before, ternary)), observe(after),
    observe({ loc, kind: "logical", op: "&&", left: ref("flag"), right: { ...write, value: num(9) }, type: F64 }), observe(last)]));
  expect(ranges.get(before)).toEqual({ min: 1, max: 1 });
  expect(ranges.get(after)).toEqual({ min: 1, max: 3 });
  expect(ranges.get(last)).toEqual({ min: 1, max: 9 });
});

test("guards that mutate a compared binding cannot refine its later value", () => {
  const current = ref();
  const writes: IrExpr = { loc, kind: "seqExpr", stmts: [assign(bin(">>>", ref("unknown"), num(0)))], result: num(100), type: F64 };
  const ranges = analyzeIntegerRanges(fn([assign(num(1)), { loc, kind: "if", cond: condition("<", ref(), writes), then: [observe(current)], else_: null }]));
  expect(ranges.get(current)).toEqual({ min: 0, max: 4294967295 });
});

test("labeled exits and do-while conditions cannot lend facts to skipped paths", () => {
  const afterBlock = ref(), firstBody = ref();
  const ranges = analyzeIntegerRanges(fn([
    assign(num(100)), { loc, kind: "block", labels: ["done"], body: [
      { loc, kind: "if", cond: condition("===", ref("flag"), num(0)), then: [{ loc, kind: "break", label: "done" }], else_: null }, assign(num(1)),
    ] }, observe(afterBlock),
    { loc, kind: "doWhile", cond: condition("<", { loc, kind: "assignExpr", localId: "x", value: num(0), type: F64 }, num(-1)), body: [observe(firstBody)] },
  ]));
  expect(ranges.get(afterBlock)).toBeNull();
  expect(ranges.get(firstBody)).toBeNull();
});

test("unit induction is exact but loop-carried assignments remain unknown", () => {
  const counter = ref(), carried = ref("state"), after = ref();
  const f = fn([{ loc, kind: "for", init: { loc, kind: "varDecl", localId: "x", init: num(0) },
    cond: condition("<", ref(), num(10)), update: assign(bin("+", ref(), num(1))), body: [observe(counter), observe(carried),
      { loc, kind: "assign", localId: "state", value: num(3) }],
  }, observe(after)]);
  f.locals.push({ id: "state", name: "state", type: F64, mutable: true });
  const ranges = analyzeIntegerRanges(f);
  expect(ranges.get(counter)).toEqual({ min: 0, max: 9 });
  expect(ranges.get(carried)).toBeNull();
  expect(ranges.get(after)).toBeNull();
});

test("entry ranges seed eligible locals until a write replaces them", () => {
  const product = bin("*", ref(), num(16));
  const after = bin("+", ref(), num(1));
  const seeded = analyzeIntegerRanges(fn([{ loc, kind: "exprStmt", expr: product }, assign(bin("/", ref(), num(2))), { loc, kind: "return", value: after }]),
    new Set(), new Map([["x", { min: 0, max: 255 }]]));
  expect(seeded.get(product)).toEqual({ min: 0, max: 4080 });
  expect(seeded.get(after)).toBeNull();
  // A boxed local takes no entry fact.
  const boxedProduct = bin("*", ref(), num(16));
  expect(analyzeIntegerRanges(fn([{ loc, kind: "return", value: boxedProduct }], true), new Set(), new Map([["x", { min: 0, max: 255 }]])).get(boxedProduct)).toBeNull();
});

test("a counter's update reads the range its condition proved: for (k = -3; k <= 3; k++)", () => {
  const update = bin("+", ref(), num(1));
  const other = (): IrStmt => ({ loc, kind: "assign", localId: "y", value: num(Infinity) });
  const loop: IrStmt = {
    loc, kind: "for",
    init: { loc, kind: "varDecl", localId: "x", init: num(-3) },
    cond: { ...bin("<=", ref(), num(3)), type: BOOL },
    update: { loc, kind: "assign", localId: "x", value: update },
    body: [other()],
  };
  const f = fn([loop]);
  f.locals.push({ id: "y", name: "y", type: F64, mutable: true });
  expect(analyzeIntegerRanges(f).get(update)).toEqual({ min: -2, max: 4 });
  // A local the body writes keeps no condition fact at the update.
  const yUpdate = bin("+", ref("y"), num(1));
  const guarded: IrStmt = {
    loc, kind: "for",
    init: { loc, kind: "varDecl", localId: "x", init: num(0) },
    cond: { ...bin("<", ref("y"), num(3)), type: BOOL },
    update: { loc, kind: "assign", localId: "y", value: yUpdate },
    body: [other()],
  };
  const g = fn([{ loc, kind: "assign", localId: "y", value: num(0) }, guarded]);
  g.locals.push({ id: "y", name: "y", type: F64, mutable: true });
  expect(analyzeIntegerRanges(g).get(yUpdate)).toBeNull();
});

test("strided counters reach only start + n·step: for (c = 0; c < 16; c += 4) reads c as [0, 12]", () => {
  const loop = (start: number, op: "<" | "<=" | ">" | ">=", limit: number, update: IrExpr, body: IrStmt[]): IrStmt => ({
    loc, kind: "for", init: { loc, kind: "varDecl", localId: "x", init: num(start) }, cond: condition(op, ref(), num(limit)),
    update: { loc, kind: "assign", localId: "x", value: update }, body,
  });
  const read = (): IrExpr => ref();
  const cases: [number, "<" | "<=" | ">" | ">=", number, IrExpr, { min: number; max: number } | null][] = [
    [0, "<", 16, bin("+", ref(), num(4)), { min: 0, max: 12 }],
    [1, "<", 17, bin("+", ref(), num(4)), { min: 1, max: 13 }],
    [0, "<=", 12, bin("+", ref(), num(3)), { min: 0, max: 12 }],
    [0, "<=", 13, bin("+", ref(), num(3)), { min: 0, max: 12 }],
    [-8, "<", 8, bin("+", ref(), num(8)), { min: -8, max: 0 }],
    [15, ">=", 0, bin("-", ref(), num(4)), { min: 3, max: 15 }],
    [12, ">", -1, bin("+", ref(), num(-4)), { min: 0, max: 12 }],
    // Moving away from its bound, a non-literal bound, or a step past MAX_STRIDE: no range, as before.
    [0, ">", -10, bin("+", ref(), num(4)), null],
    [0, "<", 16, bin("+", ref(), num(8192)), null],
  ];
  for (const [start, op, limit, update, want] of cases) {
    const inBody = read();
    expect(analyzeIntegerRanges(fn([loop(start, op, limit, update, [observe(inBody)])])).get(inBody)).toEqual(want);
  }
  // A body that writes the counter, or a start that is not one value, keeps no strided fact.
  const written = read();
  expect(analyzeIntegerRanges(fn([loop(0, "<", 16, bin("+", ref(), num(4)), [observe(written), assign(num(1))])])).get(written)).toBeNull();
  const unknownStart = read();
  const f = fn([{ loc, kind: "for", init: { loc, kind: "varDecl", localId: "x", init: ref("y") }, cond: condition("<", ref(), num(16)),
    update: { loc, kind: "assign", localId: "x", value: bin("+", ref(), num(4)) }, body: [observe(unknownStart)] }]);
  f.locals.push({ id: "y", name: "y", type: F64, mutable: true });
  expect(analyzeIntegerRanges(f).get(unknownStart)).toBeNull();
  // The empty loop: the head holds only the start (the body, never reached, keeps it).
  const never = read();
  expect(analyzeIntegerRanges(fn([loop(20, "<", 16, bin("+", ref(), num(4)), [observe(never)])])).get(never)).toEqual({ min: 20, max: 20 });
});
