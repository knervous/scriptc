// The dynamic-site census (profile/dynamic-sites.ts): the program's own sites apart from the code the compiler generates,
// which a count by file would put on the entry file.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../index.js";
import type { IrFunction, IrModule } from "../ir/ir.js";
import { everyModuleNode, everyStmtList } from "../ir/traverse.js";
import { dynamicCensus, dynamicText, isDynamicSite, programSite, sitesByFile } from "./dynamic-sites.js";

let dir = "";
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "scriptw-dynamic-sites-")); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function census(name: string, text: string, options: Record<string, unknown> = {}): Promise<{ census: ReturnType<typeof dynamicCensus>; mod: IrModule; file: string }> {
  const file = join(dir, name);
  writeFileSync(file, text);
  let mod: IrModule | undefined;
  const r = await compile(file, { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"], projectLib: true, ...options,
    outDir: join(dir, `${name}-out`), outPath: join(dir, `${name}-out`, "app.wasm"), partial: true, objectIrSink: (m: IrModule) => { mod = m; } } as never) as { ok: boolean };
  expect(r.ok).toBe(true);
  return { census: dynamicCensus(mod!), mod: mod!, file };
}

test("a place in a source file is a program site; the 0-0 span generated code is given, and a builtin's, are not", () => {
  expect(programSite({ file: "/p/main.ts", start: 120, end: 131 })).toBe(true);
  expect(programSite({ file: "/p/main.ts", start: 0, end: 4 })).toBe(true);
  expect(programSite({ file: "/p/main.ts", start: 0, end: 0 })).toBe(false);
  expect(programSite({ file: "<builtin>", start: 3, end: 9 })).toBe(false);
  expect(programSite(undefined)).toBe(false);
});

test("the dispatchers and helpers the compiler generates are counted apart from the program's own sites", async () => {
  // Untyped members read through their names (the property dispatchers), a generator walked by a spread (the
  // protocol's dispatchers and an interned helper made where the spread is), and top-level code of the program's own.
  const { census: c, mod, file } = await census("loose.ts", [
    "function total(order: any) { return order.price * order.count; }",
    "function* ids(rows: any) { for (const row of rows) yield row.id + 1; }",
    "const order: any = { price: 3, count: 2 };",
    "console.log(total(order), [...ids([{ id: 1 }, { id: 4 }])], order.price + 1);", ""].join("\n"), { experimentalTsNativeAny: true });
  expect(c.own).toBeGreaterThan(0);
  expect(c.generated).toBeGreaterThan(0);
  expect(c.own + c.generated).toBe(countAll(mod));
  // Every own site is a place in the program's text, and none is at the entry's start.
  expect(sitesByFile(c)).toEqual([[file, c.own]]);
  expect(c.at.every((d) => d.start > 0)).toBe(true);
  // The generated functions' sites are all counted as generated, wherever the functions are located: at the entry's
  // start, or (an interned helper) at the first place that needed it.
  const generatedFns = mod.functions.filter((f) => /^%(dyn\.|iterator\.)/.test(f.name) && sitesIn(f) > 0);
  expect(generatedFns.some((f) => f.loc.start === 0 && f.loc.end === 0 && f.loc.file === file)).toBe(true);
  expect(generatedFns.some((f) => programSite(f.loc))).toBe(true);
  expect(c.generated).toBeGreaterThanOrEqual(generatedFns.reduce((n, f) => n + sitesIn(f), 0));
  expect(dynamicText(c)).toBe(`${c.own} dynamic site${c.own === 1 ? "" : "s"} in its own code (and ${c.generated} in code the compiler generates)`);
}, 240000);

test("a typed program has no dynamic site of its own in its functions", async () => {
  const { census: c } = await census("typed.ts", "function area(w: number, h: number): number { return w * h; }\nconst sizes: number[] = [area(2, 3), area(4, 5)];\nexport const sum = sizes[0]! + sizes[1]!;\n");
  expect(c.own).toBe(0);
}, 240000);

/** The dynamic sites in one function's body. */
function sitesIn(f: IrFunction): number {
  let n = 0;
  everyStmtList(f.body, { expr: (e) => { if (isDynamicSite(e)) n++; return true; }, stmt: () => true });
  return n;
}

/** Every dynamic site of a module, own or not, over the whole module as the counts once walked it. */
function countAll(mod: IrModule): number {
  let n = 0;
  everyModuleNode(mod, { expr: (e) => { if (isDynamicSite(e)) n++; return true; }, stmt: () => true, type: () => true });
  return n;
}
