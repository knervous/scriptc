import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test, vi } from "vitest";
import {
  BOOL,
  DYN,
  F64,
  JSVAL,
  NULL_T,
  STRING,
  UNDEFINED_T,
  VOID,
  type IrExpr,
  type IrFunction,
  type IrStmt,
  type IrType,
} from "../../ir/ir.js";
import type { Node, Program, SourceFile, Symbol, Type } from "../ts7/adapter.js";
import { closeSourceParser, parseSourceFile } from "../ts7/source-parser-node.js";
import { Lowerer, stmtUsesIsland } from "./lowerer.js";
import { UnionRegistry } from "../type-mapper.js";
import { classMethodValue } from "./class-method-values.js";

const loc = { file: "island.ts", start: 0, end: 1 };
const island: IrExpr = { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc };
const statement: IrStmt = { kind: "exprStmt", expr: island, loc };

test("accounts only the expressions owned by the current source statement", () => {
  expect(stmtUsesIsland(statement)).toBe(true);
  expect(stmtUsesIsland([statement])).toBe(true);
  expect(stmtUsesIsland({ kind: "block", body: [statement], loc })).toBe(false);
  expect(stmtUsesIsland({ kind: "if", cond: { kind: "boolLit", value: true, type: BOOL, loc }, then: [statement], else_: null, loc })).toBe(false);
  expect(stmtUsesIsland({ kind: "if", cond: { kind: "jsExit", value: island, type: BOOL, loc }, then: [], else_: null, loc })).toBe(true);
});

test("inspects expression results without recounting embedded statement lists", () => {
  const expr: IrExpr = { kind: "seqExpr", stmts: [statement], result: { kind: "numLit", value: 0, type: F64, loc }, type: F64, loc };
  expect(stmtUsesIsland({ kind: "exprStmt", expr, loc })).toBe(false);
  expr.result = { kind: "jsExit", value: island, type: F64, loc };
  expect(stmtUsesIsland({ kind: "exprStmt", expr, loc })).toBe(true);
});

test("retains accounting for island library calls and generated loop conditions", () => {
  const call: IrExpr = { kind: "libCall", fn: "island.eval", args: [], type: JSVAL, loc };
  const loop: IrStmt = { kind: "for", init: null, cond: { kind: "jsExit", value: call, type: BOOL, loc }, update: null, body: [], loc };
  expect(stmtUsesIsland({ kind: "block", body: [loop], loc })).toBe(true);
  expect(stmtUsesIsland({ kind: "exprStmt", expr: { kind: "numLit", value: 1, type: F64, loc }, loc })).toBe(false);
});

const record = (shapeId: string): IrType => ({ kind: "record", shapeId });
const plainType = () =>
  ({
    flags: 0,
    isUnionType: () => false,
    getAliasSymbol: () => undefined,
    getAliasTypeArguments: () => [],
    getTypeArguments: () => [],
    getSymbol: () => undefined,
  }) as unknown as Type;
// A real parsed entry file: the lowering reads its entry (lower-modules / lower-island tests).
const entry = parseSourceFile(loc.file, "", "ts");
afterAll(closeSourceParser);
const context = () =>
  new Lowerer(
    {
      getTypeChecker: () => ({ typeToString: () => "Recursive" }),
      getImplementationSourceFiles: () => [],
    } as unknown as Program,
    entry,
    [],
    false,
  );

test("reuses complete copy routes without repeating discriminator planning", () => {
  const lowerer = context();
  const shape = record(lowerer.shapes.intern([{ name: "kind", type: STRING }]));
  const discriminant = { field: "kind", cases: [{ tag: 0, values: ["value"] }] };
  const from = lowerer.unions.intern([shape, UNDEFINED_T], discriminant);
  const to = lowerer.unions.intern([shape, NULL_T], discriminant);
  const plan = vi.spyOn(lowerer, "widthLiftPlan");
  const helper = lowerer.unionRetagHelper(from, to, loc);
  expect(helper).not.toBeNull();
  expect(plan).toHaveBeenCalled();
  plan.mockClear();
  for (let i = 0; i < 20; i++) expect(lowerer.unionRetagHelper(from, to, loc)).toBe(helper);
  expect(plan).not.toHaveBeenCalled();
  expect(lowerer.liftedFns.filter((fn) => fn.name === helper)).toHaveLength(1);
  const recursive = plainType();
  lowerer.shapes.recursiveRef(recursive, () => "Recursive");
  lowerer.shapes.finalizeRecursive(recursive, [{ name: "kind", type: STRING }]);
  expect(lowerer.unionRetagHelper(from, to, loc)).toBe(helper);
  expect(plan).toHaveBeenCalled();
});

test("keeps narrowing evidence local to each conversion request", () => {
  const lowerer = context();
  const from = lowerer.unions.intern([F64, STRING, UNDEFINED_T]);
  const to = lowerer.unions.intern([F64, NULL_T]);
  const helper = lowerer.unionRetagHelper(from, to, loc, new Set([1]));
  expect(helper).not.toBeNull();
  expect(lowerer.unionRetagHelper(from, to, loc)).toBeNull();
  expect(lowerer.unionRetagHelper(from, to, loc, new Set([0]))).toBeNull();
  expect(lowerer.unionRetagHelper(from, to, loc, new Set([1]))).toBe(helper);
  expect(lowerer.unionRetagHelper(from, to, loc, new Set([1, 0]))).toBe(helper);
});

test("a class route checks the stored base arm before viewing the subclass", () => {
  const lowerer = context();
  const animal: IrType & { kind: "object" } = { kind: "object", className: "Animal" };
  const dog: IrType & { kind: "object" } = { kind: "object", className: "Dog" };
  const from = lowerer.unions.intern([animal, F64]);
  const to = lowerer.unions.intern([dog, F64]);
  const routes = new Map([
    [lowerer.armTag(from, animal), [{ tag: lowerer.armTag(to, dog), arm: dog }]],
  ]);
  const helper = lowerer.unionRetagHelper(from, to, loc, undefined, routes);
  expect(helper).not.toBeNull();
  const body = JSON.stringify(lowerer.liftedFns.find((fn) => fn.name === helper)?.body);
  expect(body).toContain('"kind":"instanceOf"');
  expect(body).toContain('"kind":"downcast"');
  expect(lowerer.unionRetagHelper(from, to, loc, undefined, routes)).toBe(helper);
  // Without the route the base arm has no destination and the plan declines.
  expect(lowerer.unionRetagHelper(from, to, loc)).toBeNull();
});

test("replans after a recursive union gains its final arms", () => {
  const lowerer = context();
  const recursive = plainType();
  const from = lowerer.unions.intern([UNDEFINED_T, NULL_T]);
  const to = lowerer.unions.recursiveRef(recursive, () => "Recursive");
  const trapped = lowerer.unionRetagHelper(from, to, loc);
  expect(trapped).not.toBeNull();
  lowerer.unions.finalizeRecursive(recursive, [UNDEFINED_T]);
  const completed = lowerer.unionRetagHelper(from, to, loc);
  expect(completed).not.toBeNull();
  expect(completed).not.toBe(trapped);
  expect(lowerer.liftedFns.find((fn) => fn.name === completed)?.body).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: "if",
        then: expect.arrayContaining([expect.objectContaining({ kind: "return" })]),
      }),
    ]),
  );
});

test("rechecks width conversions after recursive record definitions settle", () => {
  const lowerer = context();
  const recursive = plainType();
  const source = record(lowerer.shapes.intern([{ name: "value", type: F64 }]));
  const target = record(lowerer.shapes.recursiveRef(recursive, () => "Recursive"));
  const from = lowerer.unions.intern([source, UNDEFINED_T]);
  const to = lowerer.unions.intern([target, NULL_T]);
  expect(lowerer.unionRetagHelper(from, to, loc)).not.toBeNull();
  lowerer.shapes.finalizeRecursive(recursive, [{ name: "value", type: STRING }]);
  expect(lowerer.unionRetagHelper(from, to, loc)).toBeNull();
});

test("method adapter interning does not inspect unrelated lifted functions", () => {
  const lowerer = context();
  let nameReads = 0;
  for (let i = 0; i < 100; i++) {
    const fn: IrFunction = {
      name: `unrelated.${i}`,
      params: [],
      returnType: VOID,
      locals: [],
      body: [],
      loc,
    };
    Object.defineProperty(fn, "name", {
      get() {
        nameReads++;
        return `unrelated.${i}`;
      },
    });
    lowerer.liftedFns.push(fn);
  }
  const owner = lowerer.classes.get("%Error")!;
  const inherited = lowerer.classes.get("%TypeError")!;
  const first = classMethodValue(lowerer, {} as Node, owner, "toString", loc);
  expect(first).toMatchObject({ kind: "closure" });
  for (let i = 0; i < 20; i++) {
    expect(classMethodValue(lowerer, {} as Node, inherited, "toString", loc)).toEqual(first);
  }
  expect(nameReads).toBe(0);
  expect(lowerer.liftedFns.slice(100)).toHaveLength(2);
});

test("literal ownership is reused across values and rechecked when recursive records close", () => {
  const lowerer = context();
  const shape = record(lowerer.shapes.intern([{ name: "kind", type: STRING }]));
  const union = lowerer.unions.intern([shape, UNDEFINED_T], {
    field: "kind",
    cases: [{ tag: 0, values: ["a", "b"] }],
  });
  const inspect = vi.spyOn(lowerer.shapes, "get");
  expect(lowerer.literalUnionArm(union, ["a"])).toEqual(shape);
  inspect.mockClear();
  for (let i = 0; i < 20; i++) expect(lowerer.literalUnionArm(union, ["b"])).toEqual(shape);
  expect(lowerer.literalUnionArm(union, ["missing"])).toBeNull();
  expect(inspect).not.toHaveBeenCalled();

  const recursive = plainType();
  const pendingShape = record(lowerer.shapes.recursiveRef(recursive, () => "Recursive"));
  const pending = lowerer.unions.intern([pendingShape], {
    field: "kind",
    cases: [{ tag: 0, values: ["a"] }],
  });
  expect(lowerer.literalUnionArm(pending, ["a"])).toBeNull();
  lowerer.shapes.finalizeRecursive(recursive, [{ name: "kind", type: STRING }]);
  expect(lowerer.literalUnionArm(pending, ["a"])).toEqual(pendingShape);
  expect(lowerer.literalUnionArm(pending, ["b"])).toBeNull();
});

test("literal ownership sees a recursive union's finalized discriminator", () => {
  const lowerer = context();
  const recursive = plainType();
  const union = lowerer.unions.recursiveRef(recursive, () => "Recursive");
  const shape = record(lowerer.shapes.intern([{ name: "kind", type: STRING }]));
  expect(lowerer.literalUnionArm(union, ["ready"])).toBeNull();
  lowerer.unions.finalizeRecursive(recursive, [shape], {
    field: "kind",
    cases: [{ tag: 0, values: ["ready"] }],
  });
  expect(lowerer.literalUnionArm(union, ["ready"])).toEqual(shape);
});

test("removing undefined reuses the discriminator transformation without hiding recursive completion", () => {
  const lowerer = context();
  const a = record(lowerer.shapes.intern([{ name: "kind", type: STRING }]));
  const b = record(
    lowerer.shapes.intern([
      { name: "kind", type: STRING },
      { name: "value", type: F64 },
    ]),
  );
  const union: IrType = {
    kind: "union",
    unionId: lowerer.unions.intern([a, b, UNDEFINED_T], {
      field: "kind",
      cases: [
        { tag: 0, values: ["a"] },
        { tag: 1, values: ["b"] },
      ],
    }),
  };
  const transform = vi.spyOn(lowerer.unions, "transform");
  const stripped = lowerer.stripUndefinedArm(union);
  for (let i = 0; i < 20; i++) expect(lowerer.stripUndefinedArm(union)).toEqual(stripped);
  expect(transform).toHaveBeenCalledTimes(1);
  if (stripped.kind !== "union") throw new Error("expected two remaining arms");
  expect(lowerer.unions.get(stripped.unionId)?.discriminant).toEqual(
    lowerer.unions.get(union.unionId)?.discriminant,
  );

  const recursive = plainType();
  const pending: IrType = {
    kind: "union",
    unionId: lowerer.unions.recursiveRef(recursive, () => "Recursive"),
  };
  expect(lowerer.stripUndefinedArm(pending)).toEqual(pending);
  lowerer.unions.finalizeRecursive(recursive, [STRING, UNDEFINED_T]);
  expect(lowerer.stripUndefinedArm(pending)).toEqual(STRING);
  expect(lowerer.stripUndefinedArm(union)).toEqual(stripped);
  expect(transform).toHaveBeenCalledTimes(2);
});

test("adding undefined reuses semantic union transformations and sees recursive completion", () => {
  const lowerer = context();
  const a = record(lowerer.shapes.intern([{ name: "kind", type: STRING }]));
  const b = record(
    lowerer.shapes.intern([
      { name: "kind", type: STRING },
      { name: "value", type: F64 },
    ]),
  );
  const discriminant = {
    field: "kind",
    cases: [
      { tag: 0, values: ["a"] },
      { tag: 1, values: ["b"] },
    ],
  };
  const union: IrType = { kind: "union", unionId: lowerer.unions.intern([a, b], discriminant) };
  const transform = vi.spyOn(lowerer.unions, "transform");
  const added = lowerer.withUndefinedArmOf(union);
  for (let i = 0; i < 20; i++) expect(lowerer.withUndefinedArmOf(union)).toEqual(added);
  expect(transform).toHaveBeenCalledTimes(1);
  if (added?.kind !== "union") throw new Error("expected optional union");
  // The arms are stored in typeKey order, which the fork's hashed shape ids set (here b's before a's), and the cases
  // follow their tags: each case keeps its values and names the same arm, whatever its tag.
  const addedDef = lowerer.unions.get(added.unionId);
  expect(addedDef?.discriminant?.field).toBe(discriminant.field);
  const armOfCase = addedDef?.discriminant?.cases.map((c) => ({ arm: addedDef.arms[c.tag], values: c.values }));
  expect(armOfCase?.sort((x, y) => (x.values[0]! < y.values[0]! ? -1 : 1))).toEqual([
    { arm: a, values: ["a"] },
    { arm: b, values: ["b"] },
  ]);

  const recursive = plainType();
  const pending: IrType = {
    kind: "union",
    unionId: lowerer.unions.recursiveRef(recursive, () => "Recursive"),
  };
  const before = lowerer.withUndefinedArmOf(pending);
  lowerer.unions.finalizeRecursive(recursive, [a, b], discriminant);
  expect(lowerer.withUndefinedArmOf(pending)).toEqual(added);
  expect(lowerer.withUndefinedArmOf(pending)).not.toEqual(before);
  expect(lowerer.withUndefinedArmOf(union)).toEqual(added);
  expect(transform).toHaveBeenCalledTimes(4);
});

test("optional union widening keeps refused and missing contracts current", () => {
  const lowerer = context();
  const recursive = plainType();
  const pending: IrType = {
    kind: "union",
    unionId: lowerer.unions.recursiveRef(recursive, () => "Recursive"),
  };
  expect(lowerer.withUndefinedArmOf(pending)).not.toBeNull();
  lowerer.unions.finalizeRecursive(recursive, [{ kind: "promise", inner: F64 }, STRING]);
  expect(lowerer.withUndefinedArmOf(pending)).toBeNull();
  expect(lowerer.withUndefinedArmOf(pending)).toBeNull();

  // Union ids come from their arms, so a fresh registry names the union
  // this one has not interned yet.
  const missing: IrType = { kind: "union", unionId: new UnionRegistry().intern([F64, STRING]) };
  expect(lowerer.withUndefinedArmOf(missing)).toBeNull();
  expect(lowerer.unions.intern([F64, STRING])).toBe(missing.unionId);
  expect(lowerer.withUndefinedArmOf(missing)?.kind).toBe("union");
  expect(lowerer.withUndefinedArmOf(VOID)).toBeNull();
  expect(lowerer.withUndefinedArmOf(JSVAL)).toBe(JSVAL);
});

test("stdlib provenance is cached by symbol identity, including merged and shadowed declarations", () => {
  const userFile = parseSourceFile("user.ts", "", "ts");
  const library = { fileName: "library.d.ts" } as SourceFile;
  const userDeclaration = { getSourceFile: () => userFile } as Node;
  const libraryDeclaration = { getSourceFile: () => library } as Node;
  let declarationReads = 0;
  const symbolWith = (declarations: readonly Node[]): Symbol =>
    ({
      get declarations() {
        declarationReads++;
        return declarations;
      },
    }) as unknown as Symbol;
  const builtin = symbolWith([userDeclaration, libraryDeclaration]),
    shadow = symbolWith([userDeclaration]);
  const lowerer = new Lowerer(
    { getTypeChecker: () => ({}) } as unknown as Program,
    userFile,
    [],
    false,
  );
  vi.spyOn(lowerer, "isStdlibFile").mockImplementation((file) => file === library);
  for (let i = 0; i < 20; i++) {
    expect(lowerer.isStdlibSymbol(builtin)).toBe(true);
    expect(lowerer.isStdlibSymbol(shadow)).toBe(false);
    expect(lowerer.isStdlibSymbol(undefined)).toBe(false);
  }
  expect(declarationReads).toBe(2);
});

/** A credentials-shaped record pair: the source declares every target
 * field plus `type`, both carry an `unknown` index signature. */
function credentialPair(lowerer: Lowerer): {
  source: IrType;
  target: IrType;
  sourceId: string;
  targetId: string;
} {
  const sourceId = lowerer.shapes.intern(
    [
      { name: "access", type: STRING },
      { name: "expires", type: F64 },
      { name: "refresh", type: STRING },
      { name: "type", type: STRING },
    ],
    false,
    DYN,
    ["refresh", "access", "expires", "type"],
  );
  const targetId = lowerer.shapes.intern(
    [
      { name: "access", type: STRING },
      { name: "expires", type: F64 },
      { name: "refresh", type: STRING },
    ],
    false,
    DYN,
  );
  return { source: record(sourceId), target: record(targetId), sourceId, targetId };
}

test("an index-signature record destination takes the overflow capture reshape", () => {
  const lowerer = context();
  const { source, target } = credentialPair(lowerer);
  expect(lowerer.widthLiftPlan(source, target)).toEqual({ how: "ovf" });
  // A required destination field the source does not declare has no
  // fresh-record default: the reshape declines.
  const required = record(
    lowerer.shapes.intern(
      [
        { name: "access", type: STRING },
        { name: "scope", type: STRING },
      ],
      false,
      DYN,
    ),
  );
  expect(lowerer.widthLiftPlan(source, required)).toBeNull();
});

test("a union record arm routes into an index-signature arm by overflow capture", () => {
  const lowerer = context();
  const { source, target, sourceId, targetId } = credentialPair(lowerer);
  const from = lowerer.unions.intern([source, UNDEFINED_T]);
  const to = lowerer.unions.intern([target, UNDEFINED_T]);
  const helper = lowerer.unionRetagHelper(from, to, loc);
  expect(helper).not.toBeNull();
  const capture = lowerer.valueHelpers.get(`ovf:${sourceId}:${targetId}`);
  expect(capture).toBeDefined();
  // The retag helper applies the capture to the record arm and keeps the
  // unit arm's tag.
  expect(JSON.stringify(lowerer.liftedFns.find((fn) => fn.name === helper)?.body)).toContain(
    capture!,
  );
  expect(lowerer.unionRetagHelper(from, to, loc)).toBe(helper);
  expect(lowerer.liftedFns.filter((fn) => fn.name === capture)).toHaveLength(1);
});

test("a destination declaring required members the source lacks takes the checked widening", () => {
  const lowerer = context();
  const source = record(
    lowerer.shapes.intern([{ name: "role", type: STRING }], false, undefined, ["role"]),
  );
  const target = record(
    lowerer.shapes.intern(
      [
        { name: "content", type: STRING },
        { name: "role", type: STRING },
        { name: "timestamp", type: F64 },
      ],
      false,
      undefined,
      ["role", "content", "timestamp"],
    ),
  );
  // The relation the whole lowering asks speculatively keeps its base
  // answer: no plan, so no existing conversion changes.
  expect(lowerer.widthLiftPlan(source, target)).toBeNull();
  expect(lowerer.checkedWidthLift(source, target)).toEqual({ how: "checkedWiden" });
  // The apply half crosses the value as a live capsule and checks it
  // against the destination.
  const value: IrType = source;
  const applied = lowerer.applyWidthLift(
    { how: "checkedWiden" },
    { kind: "varRef", localId: "v.0", type: value, loc },
    target,
    loc,
  );
  expect(applied).toEqual({
    kind: "dynCheck",
    value: {
      kind: "dynFrom",
      value: { kind: "varRef", localId: "v.0", type: value, loc },
      liveRef: true,
      type: DYN,
      loc,
    },
    type: target,
    loc,
  });
});

test("the checked widening declines a destination field the source declares differently", () => {
  const lowerer = context();
  const source = record(lowerer.shapes.intern([{ name: "role", type: STRING }]));
  const target = record(
    lowerer.shapes.intern([
      { name: "content", type: STRING },
      { name: "role", type: F64 },
    ]),
  );
  expect(lowerer.widthLiftPlan(source, target)).toBeNull();
  // A destination member the source lacks that is optional stays the
  // field-copy plan's own absent completion.
  const completed = lowerer.shapes.intern(
    [
      {
        name: "content",
        type: { kind: "union", unionId: lowerer.unions.intern([STRING, UNDEFINED_T]) },
      },
      { name: "role", type: STRING },
    ],
    false,
    undefined,
    ["role", "content"],
  );
  expect(lowerer.widthLiftPlan(source, record(completed))).toEqual({ how: "width" });
});

test("the checked widening stays out of the union plan", () => {
  const lowerer = context();
  const source = record(lowerer.shapes.intern([{ name: "role", type: STRING }]));
  const wider = record(
    lowerer.shapes.intern([
      { name: "content", type: STRING },
      { name: "role", type: STRING },
    ]),
  );
  const exact: IrType = {
    kind: "union",
    unionId: lowerer.unions.intern([source, UNDEFINED_T]),
  };
  const mixed: IrType = {
    kind: "union",
    unionId: lowerer.unions.intern([wider, UNDEFINED_T]),
  };
  expect(lowerer.widthLiftPlan(source, exact)).toEqual({
    how: "wrap",
    tag: lowerer.armTag(exact.unionId, source),
  });
  // A destination union whose arms only fit through the checked widening
  // keeps the base answer: the widening is asked for by name at the
  // conversion site that refused, never as a speculative plan a union
  // conversion would build the code of a compiling program around.
  expect(lowerer.widthLiftPlan(source, mixed)).toBeNull();
  expect(lowerer.checkedWidthLift(source, wider)).toEqual({ how: "checkedWiden" });
});

test("a lifted function is found by name through the index, never by scanning the list", () => {
  // Lowerer.liftedFnNamed answers `liftedFns.find((fn) => fn.name === name)`
  // from an index. A scan reads every lifted function of the program, tens of
  // thousands in a large one, at each lookup.
  const scan =
    /\bliftedFns\s*\.\s*(?:some|find|findIndex|findLast|findLastIndex)\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*\1\.name\s*===/g;
  // A site that asks more than "is there a function of this name", with the
  // reason the index does not answer it.
  const otherQuestions = new Map([
    // Whether any function of the name has captures, not only the first.
    ["frontend/lowering/native-ffi.ts", 1],
  ]);
  const sourceRoot = fileURLToPath(new URL("../..", import.meta.url));
  const found = new Map<string, number>();
  const visit = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) visit(path);
      else if (name.endsWith(".ts") && !name.endsWith(".test.ts")) {
        const count = readFileSync(path, "utf8").match(scan)?.length ?? 0;
        if (count > 0) found.set(relative(sourceRoot, path).split("\\").join("/"), count);
      }
    }
  };
  visit(sourceRoot);
  expect([...found]).toEqual([...otherQuestions]);
});

test("the lifted-function index answers what a scan of the list answers", () => {
  const lowerer = context();
  const named = (name: string): IrFunction => ({
    name,
    params: [],
    returnType: VOID,
    locals: [],
    body: [],
    loc,
  });
  const scanned = (name: string) => lowerer.liftedFns.find((fn) => fn.name === name);
  const before = lowerer.liftedFns.length;
  expect(lowerer.liftedFnNamed("%helper.a")).toBeUndefined();
  const first = named("%helper.a");
  lowerer.liftedFns.push(first, named("%helper.b"), named("%helper.a"));
  // The first function of a name, as `find` returns it, and a function pushed
  // after an earlier lookup.
  expect(lowerer.liftedFnNamed("%helper.a")).toBe(first);
  expect(lowerer.liftedFnNamed("%helper.a")).toBe(scanned("%helper.a"));
  expect(lowerer.liftedFnNamed("%helper.b")).toBe(scanned("%helper.b"));
  expect(lowerer.liftedFnNamed("%helper.c")).toBeUndefined();
  expect(lowerer.liftedFnNamed(undefined)).toBeUndefined();
  const later = named("%helper.c");
  lowerer.liftedFns.push(later);
  expect(lowerer.liftedFnNamed("%helper.c")).toBe(later);
  // record-links.ts removes helpers from the middle of the list
  // (restoreStringConversions): the functions behind them move down, and one
  // pushed afterwards lands where the index had already been.
  lowerer.liftedFns.splice(before + 1, 1);
  const afterRemoval = named("%helper.d");
  lowerer.liftedFns.push(afterRemoval);
  for (const name of ["%helper.a", "%helper.b", "%helper.c", "%helper.d"])
    expect(lowerer.liftedFnNamed(name)).toBe(scanned(name));
  expect(lowerer.liftedFnNamed("%helper.b")).toBeUndefined();
  expect(lowerer.liftedFnNamed("%helper.d")).toBe(afterRemoval);
  // Removing the first of two functions with one name leaves the second.
  lowerer.liftedFns.splice(before, 1);
  expect(lowerer.liftedFnNamed("%helper.a")).toBe(scanned("%helper.a"));
  expect(lowerer.liftedFnNamed("%helper.a")).not.toBe(first);
  lowerer.liftedFns.splice(before, 0, first);
  expect(lowerer.liftedFnNamed("%helper.a")).toBe(first);
  // The unit journal cuts the list back and tells the index.
  const table = lowerer.journalTables().find((entry) => entry.name === "liftedFns")!;
  table.truncate!(before + 1);
  expect(lowerer.liftedFns).toEqual([...lowerer.liftedFns.slice(0, before), first]);
  expect(lowerer.liftedFnNamed("%helper.a")).toBe(first);
  expect(lowerer.liftedFnNamed("%helper.b")).toBeUndefined();
  expect(lowerer.liftedFnNamed("%helper.c")).toBeUndefined();
});

test("widthLiftPlan routes a record matching a narrower arm of a recursive discriminated union", () => {
  const lowerer = context();
  // The fork's union registry asks a recursive type's identity (Lowerer.unionIdentity), so the stub is a type.
  const exprType = plainType();
  const exprId = lowerer.unions.recursiveRef(exprType, () => "Expr");
  const expr: IrType = { kind: "union", unionId: exprId };
  const optExpr: IrType = {
    kind: "union",
    unionId: lowerer.unions.intern([expr, UNDEFINED_T]),
  };
  const optBool: IrType = {
    kind: "union",
    unionId: lowerer.unions.intern([BOOL, UNDEFINED_T]),
  };
  const lit = record(
    lowerer.shapes.intern([
      { name: "kind", type: STRING },
      { name: "value", type: F64 },
    ]),
  );
  const selfRef = record(lowerer.shapes.intern([{ name: "kind", type: STRING }]));
  const callValue = record(
    lowerer.shapes.intern([
      { name: "args", type: { kind: "array", elem: expr } },
      { name: "callee", type: expr },
      { name: "kind", type: STRING },
      { name: "receiver", type: optExpr },
      { name: "untyped", type: optBool },
    ]),
  );
  const newValue = record(
    lowerer.shapes.intern([
      { name: "args", type: { kind: "array", elem: expr } },
      { name: "callee", type: expr },
      { name: "kind", type: STRING },
    ]),
  );
  lowerer.unions.finalizeRecursive(exprType, [lit, selfRef, callValue, newValue], {
    field: "kind",
    cases: [
      { tag: 0, values: ["lit"] },
      { tag: 1, values: ["selfRef"] },
      { tag: 2, values: ["callValue"] },
      { tag: 3, values: ["newValue"] },
    ],
  });

  // Exact match for newValue (tag 3) must still route by kind because callValue
  // keeps every field of newValue and adds optional receiver/untyped slots.
  expect(lowerer.widthLiftPlan(newValue, expr)).toEqual({ how: "discriminantRoute" });
  const routed = lowerer.applyWidthLift(
    { how: "discriminantRoute" },
    { kind: "varRef", localId: "v.0", type: newValue, loc },
    expr,
    loc,
  );
  expect(routed.kind).toBe("call");
  const routeFn = lowerer.liftedFnNamed((routed as { callee: string }).callee);
  expect(routeFn).toBeDefined();
  const routeJson = JSON.stringify(routeFn!.body);
  expect(routeJson).toContain('"callValue"');
  expect(routeJson).toContain('"newValue"');
  // The callValue branch widens into callValue's shape with absent optional fields.
  const callBranch = routeFn!.body.find(
    (stmt) => stmt.kind === "if" && JSON.stringify(stmt.cond).includes('"callValue"'),
  );
  expect(callBranch?.kind).toBe("if");
  const widthCallee = /"%rec\.width\.[^"]+"/.exec(JSON.stringify(callBranch))?.[0]?.slice(1, -1);
  expect(widthCallee).toBeDefined();
  const widthFn = lowerer.liftedFnNamed(widthCallee!);
  expect(widthFn?.returnType).toEqual(callValue);
  expect(JSON.stringify(widthFn?.body)).toContain('"fieldAbsent"');

  // Narrower field types (tag < 0) fit both callValue and newValue and must
  // route by kind before absentOnly can collapse the selection to newValue.
  const narrowCall = record(
    lowerer.shapes.intern([
      { name: "args", type: { kind: "array", elem: expr } },
      { name: "callee", type: lit },
      { name: "kind", type: STRING },
    ]),
  );
  expect(lowerer.widthLiftPlan(narrowCall, expr)).toEqual({ how: "discriminantRoute" });

  // callValue itself also routes because newValue drops only optional fields.
  expect(lowerer.widthLiftPlan(callValue, expr)).toEqual({ how: "discriminantRoute" });

  // lit keeps a direct wrap: selfRef drops lit's required `value` field.
  expect(lowerer.widthLiftPlan(lit, expr)).toEqual({ how: "wrap", tag: 0 });
});

test("widthLiftPlan routes a record whose field type widens in a sibling discriminated arm", () => {
  const lowerer = context();
  const numOrStr: IrType = { kind: "union", unionId: lowerer.unions.intern([F64, STRING]) };
  const armA = record(
    lowerer.shapes.intern([
      { name: "kind", type: STRING },
      { name: "x", type: F64 },
    ]),
  );
  const armB = record(
    lowerer.shapes.intern([
      { name: "kind", type: STRING },
      { name: "x", type: numOrStr },
    ]),
  );
  const union: IrType = {
    kind: "union",
    unionId: lowerer.unions.intern([armA, armB], {
      field: "kind",
      cases: [
        { tag: 0, values: ["a"] },
        { tag: 1, values: ["b"] },
      ],
    }),
  };
  expect(lowerer.widthLiftPlan(armA, union)).toEqual({ how: "discriminantRoute" });
});

test("reuses completed width plans within one conversion query", () => {
  const lowerer = context();
  // Each layer is a record of two fields of the previous layer; the empty
  // base makes every layer lift into every shallower one, so both fields of
  // each pair ask the same nested question. The union's two sibling arms
  // ask it once more apiece.
  const layers = 30;
  let prev: IrType = record(lowerer.shapes.intern([]));
  const levels: IrType[] = [prev];
  for (let i = 1; i <= layers; i++) {
    prev = record(
      lowerer.shapes.intern([
        { name: "a", type: prev },
        { name: "b", type: prev },
      ]),
    );
    levels.push(prev);
  }
  const union: IrType = {
    kind: "union",
    unionId: lowerer.unions.intern([levels[layers - 2]!, levels[layers - 3]!]),
  };
  expect(lowerer.widthLiftPlan(levels[layers]!, union)).toBeNull();
});

test("an overflow plan made under an in-progress assumption does not survive its failure", () => {
  const lowerer = context();
  // A source whose index value cannot enter the destination's: the completed
  // plan is null, but while the pair is marked in progress the overflow
  // planner answers optimistically. A plan made from that answer must not be
  // reused by a sibling query after the assumption fails.
  const sourceId = lowerer.shapes.intern([], false, STRING);
  const destId = lowerer.shapes.intern([], false, F64);
  const source = record(sourceId);
  const dest = record(destId);
  lowerer.coercions.widthPlanDepth = 1; // an outer conversion query is open
  try {
    const key = `ovfp:${sourceId}:${destId}`;
    lowerer.coercions.planning.add(key);
    try {
      expect(lowerer.widthLiftPlan(source, dest)).toEqual({ how: "ovf" });
    } finally {
      lowerer.coercions.planning.delete(key);
    }
    expect(lowerer.widthLiftPlan(source, dest)).toBeNull();
  } finally {
    lowerer.coercions.widthPlanDepth = 0;
    lowerer.coercions.widthPlans.clear();
  }
});

// A write to a `const` throws a TypeError in JavaScript. TypeScript reports it (TS2588) where it checks the file; a .js or
// .jsx file with checkJs off reaches the lowering, which refuses it (SC1090). On the browser lane with native any that
// refusal is the function's runtime fence, so the program builds and the write throws when it runs. It was an
// assignment to an immutable local, which the IR validator rejected as an internal error (SC9001) that stopped the build.
test("a write to a const is TS2588 in TypeScript and a refusal in unchecked JavaScript, never an internal error", async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { compile } = await import("../../index.js");
  const body = "export function start() {\n  const current = true;\n  const stop = () => (current = false);\n  return current ? stop : null;\n}\n";
  const build = async (ext: "js" | "ts") => {
    const dir = mkdtempSync(join(tmpdir(), "scriptc-const-write-"));
    try {
      writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { allowJs: true } }));
      writeFileSync(join(dir, `guard.${ext}`), body);
      writeFileSync(join(dir, "main.ts"), `import { start } from "./guard.${ext === "js" ? "js" : "ts"}";\nconsole.log(typeof start);\n`);
      let lowered: { functions: IrFunction[] } | undefined;
      const r = await compile(join(dir, "main.ts"), {
        outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main.wasm"),
        objectIrSink: (m: { functions: IrFunction[] }) => { lowered = m; },
      } as never) as unknown as { ok: boolean; diagnostics?: { code: string; message: string }[] };
      return { r, lowered };
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const ts = await build("ts");
  expect(ts.r.ok).toBe(false);
  expect(ts.r.diagnostics!.map((d) => [d.code, d.message])).toEqual([["SC0001", "Cannot assign to 'current' because it is a constant."]]);
  const js = await build("js");
  expect(js.r.ok).toBe(true);
  const fences = js.lowered!.functions.flatMap((f) => f.body).filter((s) => s.kind === "runtimeFence") as { code: string; message: string }[];
  expect(fences.map((f) => f.code)).toEqual(["SC1090"]);
  expect(fences[0]!.message).toContain("assignments to the const 'current'");
}, 120_000);

// A Map that a page library holds and hands back (a React ref's `.current`, typed `Map<K, V>` by its declaration) is a
// page value: the compiled Map crossed to the page as a handle, with no `size` of its own. Its `size` is a refusal, as its
// methods are, which a partial build fences; it was SC9001. (Read as a page member it answered undefined, silently.)
test("the size of a Map a page library hands back is a refusal, not an internal error", async () => {
  const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { compile } = await import("../../index.js");
  const dir = mkdtempSync(join(tmpdir(), "scriptc-page-map-size-"));
  try {
    const lib = join(dir, "node_modules", "reflib");
    mkdirSync(lib, { recursive: true });
    writeFileSync(join(lib, "package.json"), JSON.stringify({ name: "reflib", main: "index.js", types: "index.d.ts" }));
    writeFileSync(join(lib, "index.d.ts"), "export function useRef<T>(initial: T): { current: T };\n");
    writeFileSync(join(lib, "index.js"), "exports.useRef = function (initial) { return { current: initial }; };\n");
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true } }));
    writeFileSync(join(dir, "main.ts"), "import { useRef } from 'reflib';\nconst pending = useRef(new Map<string, number>());\nconsole.log(pending.current.size === 0 ? 'empty' : 'full');\n");
    const r = await compile(join(dir, "main.ts"), {
      outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main.wasm"), objectIrSink: () => {},
    } as never) as unknown as { ok: boolean; diagnostics?: { code: string; message: string }[] };
    expect((r.diagnostics ?? []).map((d) => d.code)).toEqual(["SC2020"]);
    expect(r.diagnostics![0]!.message).toContain("Map.size on a Map a page object holds");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 120_000);
