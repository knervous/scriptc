/* project-gen's TypeScript copy of an unchecked JavaScript module (profile/ts-copy.ts, a virtual source read in the
 * module's place) is that module with the run's types written in, and on the WasmGC emitter its computed-key writes are
 * judged as the module's: an untyped write such as `target[key] = source[key]` in a merge helper leaves the program's
 * class methods unreplaced, as it does in the JavaScript. Counted as TypeScript's (0.7.0's receiver rule, fixture
 * method-replace-computed-key), one such write made every method of the program replaceable, so every typed method
 * call read the instance's property bag first and the copies left the program more dynamic than its JavaScript (the
 * project-gen walkthrough: dynamic sites 1729 -> 2278 with the copies). The same text as a TypeScript file of its own
 * keeps the rule. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { format } from "node:util";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";
import { setVirtualSources } from "../src/frontend/input-tracker.js";

// The module as written, and its TypeScript copy as project-gen writes one: the same code, typed where the run typed it.
const written = `
export function merge(target, ...sources) {
  for (const source of sources) for (const key in source) target[key] = source[key];
  return target;
}
export class Tally {
  constructor(step) { this.count = 0; this.step = step; }
  bump() { this.count += this.step; return this.count; }
  total(times) { for (let i = 0; i < times; i++) this.bump(); return this.count; }
}
`;
const copy = `
export function merge(target: any, ...sources: any[]) {
  for (const source of sources) for (const key in source) target[key] = source[key];
  return target;
}
export class Tally {
  count!: number;
  step!: number;
  constructor(step: number) { this.count = 0; this.step = step; }
  bump(): number { this.count += this.step; return this.count; }
  total(times: number): number { for (let i = 0; i < times; i++) this.bump(); return this.count; }
}
`;
const main = `import { merge, Tally } from "./helper.js";
const options = merge({}, { step: 2 }, { label: "steps" });
const tally = new Tally(options.step);
console.log(tally.total(3), tally.bump(), options.label);
`;

/** Builds main.ts with helper.ts either as the copy of helper.js (a virtual source beside it) or as a file of its own;
 * answers whether a call of `bump` asks whether the method was replaced (compares the slot with the original method),
 * and what the module logs. */
async function build(asCopy: boolean): Promise<{ guarded: boolean; out: string[] }> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-ts-copy-computed-writes-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm"), helper = join(dir, "helper.ts");
    await writeFile(entry, main);
    if (asCopy) {
      await writeFile(join(dir, "helper.js"), written);
      setVirtualSources(new Map([[helper, copy]]));
    } else await writeFile(helper, copy);
    let r;
    try {
      r = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
        experimentalTsNativeAny: true, optimization: "dev", emitIr: true });
    } finally { if (asCopy) setVirtualSources(null); }
    expect(r.ok, r.ok ? "" : r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")).toBe(true);
    const ir = await readFile(`${outPath}.ir`, "utf8");
    const out: string[] = [];
    const log = console.log;
    console.log = (...v: unknown[]) => { out.push(format(...v)); };
    try {
      await (await instantiateWasmGc(await readFile(outPath))).main();
    } finally { console.log = log; }
    return { guarded: /\.original\.bump\b/.test(ir), out };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("a computed-key write in project-gen's TypeScript copy of unchecked JavaScript leaves class methods unreplaced on WasmGC", async () => {
  const asCopy = await build(true);
  expect(asCopy.guarded).toBe(false);
  expect(asCopy.out).toEqual(["6 8 steps"]);
});

test("the same write in a TypeScript file of its own still makes the methods replaceable", async () => {
  const own = await build(false);
  expect(own.guarded).toBe(true);
  expect(own.out).toEqual(["6 8 steps"]);
});
