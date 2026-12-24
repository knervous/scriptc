import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile, deserializeModule, serializeModule } from "../../index.js";
import { literalsMadeAnew } from "./literal-functions.js";
import type { IrModule } from "../../ir/ir.js";
import { everyStmtList } from "../../ir/traverse.js";

async function lower(source: string): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-literal-functions-"));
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

/** The functions whose literals are made anew, by the name of the function that evaluates them. */
async function anew(source: string): Promise<string[]> {
  const mod = await lower(source), names = literalsMadeAnew(mod), out: string[] = [];
  for (const f of mod.functions) everyStmtList(f.body, { stmt: () => true, expr: (e) => { if (e.kind === "closure" && names.has(e.fnName)) out.push(f.name); return true; } });
  return out.sort();
}

test("a literal a function keeps or returns is made at each call", async () => {
  expect(await anew(`
    let n = 0; const kept: (() => void)[] = [];
    function returned(): () => void { return () => { n++; }; }
    function pushed(): void { kept.push(() => { n--; }); }
    pushed(); console.log(returned() === returned(), kept.length);
  `)).toEqual(["pushed", "returned"]);
});

test("module code makes a literal once, unless a loop repeats it", async () => {
  expect(await anew(`
    let n = 0; const kept: (() => void)[] = [];
    const once = (): void => { n++; }; kept.push(once, () => { n--; });
    console.log(kept.length);
  `)).toEqual([]);
  expect(await anew(`
    let n = 0; const kept: (() => void)[] = [];
    for (let i = 0; i < 2; i++) kept.push(() => { n++; });
    console.log(kept.length);
  `)).toHaveLength(1);
});

test("nobody can tell apart what a list helper calls, and a declared function is one", async () => {
  expect(await anew(`
    let n = 0; function declared(): void { n++; }
    function helpers(list: number[]): number { return list.map((x) => x + 1).filter((x) => x > 2).length; }
    function get(): () => void { return declared; }
    console.log(helpers([1, 2, 3]), get() === get());
  `)).toEqual([]);
});

test("a literal with captures has an environment of its own already; one that uses itself as a value stays shared", async () => {
  expect(await anew(`
    type Step = (n: number) => unknown;
    function captures(k: number): Step { return (n) => n + k; }
    function itself(): Step { return function self(n: number): unknown { return n === 0 ? self : self(n - 1); }; }
    function calls(): Step { return function down(n: number): unknown { return n === 0 ? "end" : down(n - 1); }; }
    console.log(captures(1)(2), itself()(1) !== null, calls()(3));
  `)).toEqual(["calls"]);
});
