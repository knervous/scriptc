/* A type that names `Object` (a TypeScript annotation, or a JSDoc type that TypeScript 7 reparses into a JavaScript
 * file's tree) reads no value: the method census must not count it as an extracted reflection function, which may
 * install any method name. Counted, the census found an unknown key in every program whose JSDoc says `@type {Object}`
 * (three.js says it hundreds of times), so it no longer proved that a method read only through its prototype
 * (`Base.prototype.m.call(this)`) is never replaced, and every class arm of a dynamic call of that method read the
 * instance's property bag first. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "node:util";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";

const helper = `
/** Shapes whose JSDoc names Object in the forms a type takes. */
export class Shape {
  /** @param {Object} [options] - The options. */
  constructor(options) { this.options = options ?? null; this.n = 2; }
  /** @return {Object} The size, as a plain object. */
  info() { return { n: this.n }; }
}
export class Square extends Shape {
  /** @return {Object} The size, doubled. */
  info() { return { n: Shape.prototype.info.call(this).n * 2 }; }
}
/** @type {Object<string, number>} */
export const table = { a: 1 };
/** @param {?(Object|string)} value - A shape. @return {number} Its size. */
export function size(value) { return value.info().n; }
`;
const main = `import { Shape, Square, size, table } from "./helper.js";
const s = new Shape();
const typed: Object = s;
console.log(size(s), size(new Square({})), table.a, typeof typed);
`;

/** The IR functions whose name starts with `prefix`, with the locals each body reads. */
function bodiesOf(ir: { functions: { name: string; body: unknown }[] }, prefix: string): { name: string; reads: Set<string> }[] {
  return ir.functions.filter((f) => f.name.startsWith(prefix)).map((f) => {
    const reads = new Set<string>();
    JSON.stringify(f.body, (k, v: unknown) => { if (k === "localId" && typeof v === "string") reads.add(v); return v; });
    return { name: f.name, reads };
  });
}

test("a type naming Object is no reflection: a method read only through its prototype stays unreplaceable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-type-object-census-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(join(dir, "helper.js"), helper);
    await writeFile(entry, main);
    const r = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
      experimentalTsNativeAny: true, interfaceClassArms: true, optimization: "dev", emitIr: true });
    expect(r.ok, r.ok ? "" : r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")).toBe(true);
    const arms = bodiesOf(JSON.parse(await readFile(`${outPath}.ir`, "utf8")), "%dyn.class.method");
    // `value.info()` is a dynamic call: it has a class arm for Shape and one for Square.
    expect(arms.length).toBe(2);
    // An arm that reads `p.callback` first looks for a replacement of the method in the instance's property bag.
    expect(arms.filter((a) => a.reads.has("p.callback")).map((a) => a.name)).toEqual([]);
    // A browser build logs through the page's console.
    const out: string[] = [];
    const log = console.log;
    console.log = (...v: unknown[]) => { out.push(format(...v)); };
    try {
      await (await instantiateWasmGc(await readFile(outPath))).main();
    } finally { console.log = log; }
    expect(out).toEqual(["2 4 1 object"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
