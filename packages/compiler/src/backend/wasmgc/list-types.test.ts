import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import binaryen from "binaryen";
import { expect, test } from "vitest";
import { compile } from "../../index.js";
import { WASMGC_BINARYEN_FEATURES } from "./emitter.js";

/** The type tests of function `name` of `module`, by nesting depth from the outermost in. */
const typeTests = (module: binaryen.Module, name: string): number[] => {
  const byDepth = new Map<number, number>();
  for (const line of binaryen.emitText(binaryen.getFunctionInfo(module.getFunction(name)).body).split("\n")) { const m = /^( *)\(ref\.test /.exec(line); if (m) byDepth.set(m[1]!.length, (byDepth.get(m[1]!.length) ?? 0) + 1); }
  return [...byDepth].sort((a, b) => a[0] - b[0]).map(([, n]) => n);
};
const sum = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);
/** The module of `source`, optimized for development. */
async function build(source: string): Promise<binaryen.Module> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-list-types-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(entry, source);
    const built = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, optimization: "dev" });
    if (!built.ok) throw new Error(built.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    // (readBinary takes the features to read with, which its declaration leaves out)
    return (binaryen.readBinary as (data: Uint8Array, features: number) => binaryen.Module)(await readFile(outPath), WASMGC_BINARYEN_FEATURES);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* Untyped code asks of nearly every value whether it is a typed array or a typed collection. A large program has hundreds of element types:
 * the answer, and the way to an element, must not take a test per type. */
test("whether a value is a typed array or collection takes one type test, and its type is found through groups", async () => {
  const types = 150;
  const module = await build(`const own = <T>(x: T): any => x;\nconst all: any[] = [\n${Array.from({ length: types }, (_, i) => `  own([{ a${i}: ${i} }]), own(new Map([["k", { a${i}: ${i} }]])),`).join("\n")}\n];\n`
    + `const pair: [number, string] = [1, "p"];\nall.push(pair);\nlet n = 0;\nfor (const x of all) { if (Array.isArray(x)) { n += x.length; x[0] = x[0]; } else n += x.size + (x.get("k") ? 1 : 0); }\nconsole.log(n, all.includes(pair));\n`);
  const tests = (name: string): number[] => typeTests(module, name);
  // (typed arrays, and tuples)
  expect(sum(tests("$tarr.is"))).toBeLessThanOrEqual(2);
  expect(sum(tests("$tarr.len"))).toBeLessThanOrEqual(2);
  expect(sum(tests("$tcoll.is"))).toBe(1);
  // Each type has its test, and few stand at the outermost level: 150 types are 19 groups in 3 of the groups above them.
  expect(sum(tests("$tarr.get"))).toBeGreaterThanOrEqual(types);
  expect(tests("$tarr.get")[0]).toBeLessThanOrEqual(8);
  expect(sum(tests("$tcoll.get"))).toBeGreaterThanOrEqual(types);
  expect(tests("$tcoll.get")[0]).toBeLessThanOrEqual(20);
}, 120_000);

test("an untyped instance's page form, prototype and conversion to a primitive do not test the program's classes one by one", async () => {
  const counts = await Promise.all([20, 60].map(async (types) => {
    const module = await build(`${Array.from({ length: types }, (_, i) => `class K${i} { f${i} = ${i}; }`).join("\n")}\nconst all: any[] = [${Array.from({ length: types }, (_, i) => `new K${i}()`).join(", ")}];\n`
      + `(globalThis as any).__all = all;\nlet n = 0;\nfor (const x of all) n += String(x).length + (Object.getPrototypeOf(x) === K1.prototype ? 1 : 0);\nconsole.log(n);\n`);
    return ["$dyn.toJs", "$dyn.toPrimitive", "$class.protoOf"].map((name) => [name, sum(typeTests(module, name))]);
  }));
  // (they test for the kinds of value there are, whatever the number of classes)
  expect(counts[1]).toEqual(counts[0]);
}, 120_000);
