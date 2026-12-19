/* On the WasmGC emitter only the functions a `.toString` read names keep their source text (Function.prototype.toString),
 * as in the fork. Upstream also keeps the text of every function a module boxes once the module converts any dynamic
 * value to text or calls any method dynamically, which untyped JavaScript nearly always does: on the demo site's
 * three.js build that was 8,500 functions, with their texts in the module and a lookup as long. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "node:util";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";

// The module boxes functions (callbacks handed around as values), converts untyped values to text, calls methods
// dynamically, and names one function with a `.toString` read.
const helper = `
export const hooks = { onBuild: function (shader) { shader.flat = true; } };
export function adder(n) { return function add(x) { return x + n; }; }
export function label(value) { return "[" + String(value.name) + "] " + \`\${value.size}\`; }
export function apply(list, fn) { return list.map(fn).join(","); }
export function key() { return hooks.onBuild.toString(); }
`;
const main = `import { adder, apply, key, label } from "./helper.js";
console.log(apply([1, 2], adder(10)), label({ name: "disk", size: 3 }), key().length);
`;

test("a module that converts untyped values to text keeps only the source text a toString read names", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-boxed-source-text-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(join(dir, "helper.js"), helper);
    await writeFile(entry, main);
    const r = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
      experimentalTsNativeAny: true, interfaceClassArms: true, optimization: "dev", emitIr: true });
    expect(r.ok, r.ok ? "" : r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")).toBe(true);
    const ir = JSON.parse(await readFile(`${outPath}.ir`, "utf8")) as { functions: { name: string; sourceText?: string }[] };
    // hooks.onBuild alone: adder's `add`, apply's and map's callbacks keep none.
    expect(ir.functions.filter((f) => f.sourceText !== undefined).map((f) => f.sourceText)).toEqual(["function (shader) { shader.flat = true; }"]);
    // A browser build logs through the page's console.
    const out: string[] = [];
    const log = console.log;
    console.log = (...v: unknown[]) => { out.push(format(...v)); };
    try {
      await (await instantiateWasmGc(await readFile(outPath))).main();
    } finally { console.log = log; }
    expect(out).toEqual(["11,12 [disk] 3 41"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
