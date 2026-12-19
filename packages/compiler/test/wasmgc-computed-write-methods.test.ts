/* On the WasmGC emitter a write by a computed key in an unchecked JavaScript file (`this[key] = value`, as untyped
 * libraries set options) leaves the program's class methods as they are, as the fork's census did before upstream's:
 * the class arms of a dynamic method call call the method, with no read of the instance's property bag first. Upstream's
 * census makes every method name replaceable once any such write exists, and 0.7.0 kept that on WasmGC for every
 * receiver that can hold a class instance, which in an unchecked file is every receiver: on the demo site's three.js
 * build that gave every method arm a property-bag fallback and every name a bag reader (about 7 MB of the module, which
 * wasm-opt could then not take). TypeScript code keeps the rule (fixture method-replace-computed-key). */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "node:util";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";

const helper = `
export class Material {
  constructor() { this.color = 0; this.opacity = 1; }
  setValues(values) {
    for (const key in values) {
      if (key in this) this[key] = values[key];
    }
  }
  describe() { return "material " + this.color + "/" + this.opacity; }
  copy(source) { this.color = source.color; this.opacity = source.opacity; return this; }
}
export class Basic extends Material {
  describe() { return "basic " + this.color; }
}
export function show(material, values) {
  material.setValues(values);
  return material.copy(material).describe();
}
`;
const main = `import { Basic, Material, show } from "./helper.js";
console.log(show(new Material(), { color: 3, opacity: 0.5 }), show(new Basic(), { color: 7, missing: 1 }));
`;

/** The IR functions whose name starts with `prefix`, with the locals each body reads. */
function bodiesOf(ir: { functions: { name: string; body: unknown }[] }, prefix: string): { name: string; reads: Set<string> }[] {
  return ir.functions.filter((f) => f.name.startsWith(prefix)).map((f) => {
    const reads = new Set<string>();
    JSON.stringify(f.body, (k, v: unknown) => { if (k === "localId" && typeof v === "string") reads.add(v); return v; });
    return { name: f.name, reads };
  });
}

test("a computed-key write in unchecked JavaScript leaves class methods unreplaced on WasmGC: method arms call the method alone", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-computed-write-methods-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(join(dir, "helper.js"), helper);
    await writeFile(entry, main);
    const r = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
      experimentalTsNativeAny: true, interfaceClassArms: true, optimization: "dev", emitIr: true });
    expect(r.ok, r.ok ? "" : r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")).toBe(true);
    const arms = bodiesOf(JSON.parse(await readFile(`${outPath}.ir`, "utf8")), "%dyn.class.method");
    // setValues, copy and describe are dynamic calls with an arm for each class.
    expect(arms.length).toBe(6);
    // An arm that reads `p.callback` first looks for a replacement of the method in the instance's property bag.
    expect(arms.filter((a) => a.reads.has("p.callback")).map((a) => a.name)).toEqual([]);
    // A browser build logs through the page's console.
    const out: string[] = [];
    const log = console.log;
    console.log = (...v: unknown[]) => { out.push(format(...v)); };
    try {
      await (await instantiateWasmGc(await readFile(outPath))).main();
    } finally { console.log = log; }
    expect(out).toEqual(["material 3/0.5 basic 7"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
