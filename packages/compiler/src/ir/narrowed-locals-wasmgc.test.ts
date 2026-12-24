import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile, deserializeModule, serializeModule } from "../index.js";
import { bindNarrowedLocals } from "./narrowed-locals-wasmgc.js";
import type { IrFunction, IrModule } from "./ir.js";
import { everyStmtList } from "./traverse.js";

async function lower(source: string): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-narrowed-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(entry, source);
    let lowered: IrModule | undefined;
    const result = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", objectIrSink: (m: IrModule) => { lowered = m; } });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    return deserializeModule(serializeModule(lowered!));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const fn = (mod: IrModule, name: string): IrFunction => mod.functions.find((f) => f.name === name)!;
/** How often the function takes an arm out of a union local, and how many locals hold one once. */
function facts(f: IrFunction): { narrows: number; bound: number } {
  let narrows = 0, bound = 0;
  everyStmtList(f.body, {
    expr: (e) => (e.kind === "unionNarrow" && e.value.kind === "varRef" && narrows++, true),
    stmt: (s) => (s.kind === "varDecl" && s.localId.includes("$one") && bound++, true),
  });
  return { narrows, bound };
}

test("a parameter tested for null is taken out of its union once", async () => {
  const mod = bindNarrowedLocals(await lower(`
    function sum(a: Float32Array | null, n: number): number { if (!a) return 0; let s = 0; for (let i = 0; i < n; i++) s += a[i]! * a[i]!; return s; }
    function inside(a: Float32Array | null): number { let s = 0; if (a !== null) { for (let i = 0; i < a.length; i++) s += a[i]!; } return s; }
    function once(a: Float32Array | null): number { if (!a) return 0; return a.length; }
    console.log(sum(new Float32Array(2), 2), inside(null), once(null));
  `));
  expect(facts(fn(mod, "sum"))).toEqual({ narrows: 1, bound: 1 });
  expect(facts(fn(mod, "inside"))).toEqual({ narrows: 1, bound: 1 });
  expect(facts(fn(mod, "once"))).toEqual({ narrows: 1, bound: 0 });
});

test("reads no test guards, a value assigned again and one a closure shares stay as they are", async () => {
  const before = await lower(`
    function untested(a: Float32Array | null, n: number): number { let s = 0; for (let i = 0; i < n; i++) s += a![i]!; return s; }
    function again(a: Float32Array | null): number { if (!a) return 0; const s = a[0]! + a[1]!; a = null; return s; }
    function shared(a: Float32Array | null): number { if (!a) return 0; const drop = (): void => { a = null; }; const s = a[0]! + a[1]!; drop(); return s; }
    console.log(untested(null, 0), again(null), shared(null));
  `), mod = bindNarrowedLocals(before);
  for (const name of ["untested", "again", "shared"]) expect(fn(mod, name)).toBe(fn(before, name));
});

test("tests joined by && and || rule out what each of them does", async () => {
  const mod = bindNarrowedLocals(await lower(`
    function both(a: Float32Array | null, b: Float32Array | null): number { if (!a || b === null) return 0; return a[0]! + a[1]! + b[0]! + b[1]!; }
    function one(a: Float32Array | null, b: Float32Array | null): number { if (!a && !b) return 0; return (a ? a[0]! + a[1]! : 0) + (b ? b[0]! + b[1]! : 0); }
    console.log(both(null, null), one(null, null));
  `));
  expect(facts(fn(mod, "both"))).toEqual({ narrows: 2, bound: 2 });
  // Either may still be null after the test.
  expect(facts(fn(mod, "one")).bound).toBe(0);
});
