import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, test } from "vitest";
import * as ts from "../ts7/adapter.js";
import { FrontendServices } from "../services.js";
import { Ts7Api } from "../ts7/rpc-api.js";
import { clearResolveCaches } from "../resolve.js";
import { F64, STRING, UNDEFINED_T, type IrType } from "../../ir/ir.js";
import { SurelyKinds, jsScalarArray, scalarKindsOf } from "./js-speculative-types.js";

const directories: string[] = [];
afterEach(() => {
  clearResolveCaches();
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const NUMBER = new Set(["number"] as const);
const NUMBER_OR_UNIT = new Set(["number", "unit"] as const);

const SOURCE = `
export function literal() { return 1.5; }
export function arithmetic(x) { return x * 2; }
export function both(x, y) { return x * y; }
export function passOn(x) { let n = 0; n = x; return n; }
export function counted() { let n = 0; n += 1; n++; return n; }
export function viaCall() { return literal() + 1; }
export function viaUntyped(x) { return passOn(x) - 0; }
export function negate(x) { return -x; }
export function shift(x) { return x >>> 0; }
export function maybe(x) { if (x) return 1; }
export function strings(x) { return "a" + x; }
export function element(t) { const e = t[0]; return e; }
export function mutual() { let a = 0, b = 0; a = b; b = a; return a; }
export function destructured(x) { let n = 0; [n] = [x]; return n; }
`;

function withProof(run: (proof: SurelyKinds, fn: (name: string) => ts.FunctionDeclaration) => void): void {
  const dir = mkdtempSync(join(process.platform === "win32" ? tmpdir() : "/tmp", "scriptc-jsspec-"));
  directories.push(dir);
  const file = join(dir, "main.js");
  writeFileSync(file, SOURCE);
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  const services = new FrontendServices((options) => new Ts7Api(options), dir);
  const host = services.createProgramHost({ cwd: dir });
  const program = host.createProgram([file], { allowJs: true, noLib: true, types: [] });
  try {
    const sf = program.getSourceFile(file)!;
    const fn = (name: string): ts.FunctionDeclaration => {
      const found = sf.statements.nodes.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === name);
      if (!found) throw new Error(`no function ${name}`);
      return found;
    };
    run(new SurelyKinds(program.getTypeChecker()), fn);
  } finally { program.dispose(); host.close(); services.close(); }
}

test("the returns proof keeps a number only where every returned value is surely one", () => {
  withProof((proof, fn) => {
    expect(proof.returnsWithin(fn("literal"), NUMBER)).toBe(true);
    // A BigInt times a number throws, so a number literal operand proves a number result.
    expect(proof.returnsWithin(fn("arithmetic"), NUMBER)).toBe(true);
    // Two untyped operands can both be BigInts.
    expect(proof.returnsWithin(fn("both"), NUMBER)).toBe(false);
    // The checker calls `n` a number; an untyped argument was stored in it.
    expect(proof.returnsWithin(fn("passOn"), NUMBER)).toBe(false);
    expect(proof.returnsWithin(fn("counted"), NUMBER)).toBe(true);
    expect(proof.returnsWithin(fn("viaCall"), NUMBER)).toBe(true);
    expect(proof.returnsWithin(fn("viaUntyped"), NUMBER)).toBe(true);
    expect(proof.returnsWithin(fn("negate"), NUMBER)).toBe(false);
    expect(proof.returnsWithin(fn("shift"), NUMBER)).toBe(true);
    // Falling off the end returns undefined.
    expect(proof.returnsWithin(fn("maybe"), NUMBER)).toBe(false);
    expect(proof.returnsWithin(fn("maybe"), NUMBER_OR_UNIT)).toBe(true);
    expect(proof.returnsWithin(fn("strings"), new Set(["string"] as const))).toBe(true);
    // An element read of an untyped value is anything.
    expect(proof.returnsWithin(fn("element"), NUMBER_OR_UNIT)).toBe(false);
    // Bindings that only copy each other's numbers are numbers (the greatest fixpoint).
    expect(proof.returnsWithin(fn("mutual"), NUMBER)).toBe(true);
    expect(proof.returnsWithin(fn("destructured"), NUMBER)).toBe(false);
  });
});

test("scalar kinds of IR types", () => {
  const unions = new Map<string, readonly IrType[]>([["u", [F64, UNDEFINED_T]]]);
  const arms = (id: string) => unions.get(id);
  expect(scalarKindsOf(F64, arms)).toEqual(new Set(["number"]));
  expect(scalarKindsOf({ kind: "union", unionId: "u" }, arms)).toEqual(new Set(["number", "unit"]));
  expect(scalarKindsOf({ kind: "dyn" }, arms)).toBeNull();
  expect(jsScalarArray({ kind: "array", elem: STRING }, arms)).toBe(true);
  expect(jsScalarArray({ kind: "array", elem: { kind: "dyn" } }, arms)).toBe(false);
});
