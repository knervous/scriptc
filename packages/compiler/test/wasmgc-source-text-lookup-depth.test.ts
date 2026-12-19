/* `$fn.sourceText`, the WasmGC emitter's lookup of a function's own source text (Function.prototype.toString), tests
 * one function after another instead of nesting each test in the last one's else. The nesting was as deep as the list of
 * functions that keep their text was long: 8,500 deep in a three.js build, which overflowed the stack of wasm-opt's
 * worker threads (a bus error with no message, "wasm-opt failed ...: no output"). */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { format } from "node:util";
import binaryen from "binaryen";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";

const COUNT = 300;
// Every function bound to `onBuild` keeps its text: a `.onBuild.toString()` read names them.
const helper = `export const hooks = [
${Array.from({ length: COUNT }, (_, i) => `  { onBuild: function () { return ${i}; } },`).join("\n")}
];
export function texts() { return hooks.map((h) => h.onBuild.toString()).join("|"); }
`;
const main = `import { texts } from "./helper.js";
console.log(texts());
`;

/** The nesting depth of `if`s and blocks in an expression tree (through returns). */
function nesting(expr: number): number {
  if (!expr) return 0;
  const id = binaryen.getExpressionId(expr);
  const api = binaryen as unknown as {
    Block: { getNumChildren(e: number): number; getChildAt(e: number, i: number): number };
    If: { getIfTrue(e: number): number; getIfFalse(e: number): number };
    Return: { getValue(e: number): number };
  };
  if (id === binaryen.BlockId) {
    let deepest = 0;
    for (let i = 0; i < api.Block.getNumChildren(expr); i++) deepest = Math.max(deepest, nesting(api.Block.getChildAt(expr, i)));
    return 1 + deepest;
  }
  if (id === binaryen.IfId) return 1 + Math.max(nesting(api.If.getIfTrue(expr)), nesting(api.If.getIfFalse(expr)));
  if (id === binaryen.ReturnId) return nesting(api.Return.getValue(expr));
  return 0;
}

test("the source-text lookup stays shallow however many functions keep their text", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-source-text-depth-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(join(dir, "helper.js"), helper);
    await writeFile(entry, main);
    const r = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
      experimentalTsNativeAny: true, interfaceClassArms: true, optimization: "dev" });
    expect(r.ok, r.ok ? "" : r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")).toBe(true);
    const bytes = await readFile(outPath);
    // readBinary takes the feature set as a second argument (not in index.d.ts).
    const mod = (binaryen.readBinary as unknown as (bytes: Uint8Array, features: number) => binaryen.Module)(bytes, binaryen.Features.All);
    try {
      const lookup = mod.getFunction("$fn.sourceText");
      expect(lookup).not.toBe(0);
      // A guard for null, then one test per function: the nested chain was COUNT deep.
      expect(nesting(binaryen.getFunctionInfo(lookup).body)).toBeLessThan(8);
    } finally { mod.dispose(); }
    // The texts are still Node's. (A browser build logs through the page's console.)
    const node = await import(pathToFileURL(join(dir, "helper.js")).href) as { texts(): string };
    const out: string[] = [];
    const log = console.log;
    console.log = (...v: unknown[]) => { out.push(format(...v)); };
    try {
      await (await instantiateWasmGc(new Uint8Array(bytes))).main();
    } finally { console.log = log; }
    expect(out).toEqual([node.texts()]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
