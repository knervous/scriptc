// The project-gen check: what it counts, when it warns, and what the build cache remembers of it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../index.js";
import { dryRunProjectGen, mostlyUntyped, noteProjectGenRan, projectGenCheck, surveyUntyped, type UntypedSurvey } from "./check.js";
import { packageOfPath } from "./packages.js";

let dir = "";
const cache = process.env["SCRIPTC_CACHE_DIR"], off = process.env["SCRIPTC_NO_CACHE"];
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "scriptw-check-"));
  mkdirSync(join(dir, "cache"), { mode: 0o700 });
  process.env["SCRIPTC_CACHE_DIR"] = join(dir, "cache");
  delete process.env["SCRIPTC_NO_CACHE"];
});
afterAll(() => {
  if (cache === undefined) delete process.env["SCRIPTC_CACHE_DIR"]; else process.env["SCRIPTC_CACHE_DIR"] = cache;
  if (off !== undefined) process.env["SCRIPTC_NO_CACHE"] = off;
  rmSync(dir, { recursive: true, force: true });
});

const source = (name: string, text: string): string => { const file = join(dir, name); writeFileSync(file, text); return file; };
/** `count` functions, each taking `type`, all called. */
const functions = (count: number, type: string): string =>
  Array.from({ length: count }, (_, i) => `function f${i}(x: ${type}): number { return x + ${i}; }`).join("\n") + `\nconsole.log(${Array.from({ length: count }, (_, i) => `f${i}(1)`).join(" + ")});\n`;
/** A page build of `file` with the check's hook; answers what the check said. */
async function build(file: string, options: Parameters<typeof projectGenCheck>[1] extends infer O ? Omit<O & object, "log"> : never = {}): Promise<string[]> {
  const lines: string[] = [], check = await projectGenCheck(file, { ...options, log: (line) => lines.push(line) });
  const r = await compile(file, { outputKind: "wasmgc", browser: true, dynModel: "native", outDir: dir, outPath: join(dir, "out.wasm"), optimization: "dev", ...(check ? { onLowered: check.lowered } : {}) } as never) as { ok: boolean; diagnostics?: never[] };
  if (!r.ok) check?.refused(r.diagnostics ?? []);
  return lines;
}

test("class members count, a page object is not an untyped value, and a generic function counts once", async () => {
  const file = source("members.ts", `class A { v = 1; get w(): number { return this.v; } add(n: any): void { this.v += n; } static of(x: number): A { const a = new A(); a.v = x; return a; } }
function id(node: HTMLElement): string { return node.id; }
function same<T>(x: T): T { return x; }
const a = A.of(2); a.add(3); console.log(a.w, same(1), same("s"), id(document.body));
`);
  for (const experimentalTsNativeAny of [false, true]) {
    let s: UntypedSurvey | undefined;
    await compile(file, { outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny, outDir: dir, outPath: join(dir, "m.wasm"), objectIrSink: (mod: never) => { s = surveyUntyped(mod); } } as never);
    // (A's constructor, w, add, of; id; same)
    expect(s).toMatchObject({ functions: 6, untyped: 1 });
  }
});

test("the limits: a count and a share, of the whole program or of its own code", () => {
  const survey = (own: [number, number], pkg: [number, number]): UntypedSurvey => ({ functions: own[1] + pkg[1], untyped: own[0] + pkg[0],
    scopes: [{ name: "", untyped: own[0], functions: own[1] }, { name: "p", untyped: pkg[0], functions: pkg[1] }] });
  expect(mostlyUntyped(survey([10, 12], [0, 0]))).toBe(false);
  expect(mostlyUntyped(survey([60, 500], [0, 0]))).toBe(false);
  expect(mostlyUntyped(survey([0, 100], [200, 210]))).toBe(true);
  expect(mostlyUntyped(survey([60, 100], [0, 1000]))).toBe(true);
});

test("a mostly untyped program warns until project-gen ran over the same packages", async () => {
  const typed = source("typed.ts", functions(60, "number")), loose = source("loose.ts", functions(60, "any"));
  expect(await build(typed)).toEqual([]);
  const [warning] = await build(loose, { packages: [] });
  expect(warning).toContain("60 of 60 functions take or return a value without a type");
  expect(warning).toContain(`Run first: scriptw project-gen`);
  expect(await build(loose)).toHaveLength(1);
  await noteProjectGenRan(loose, dir, ["p"]);
  expect((await build(loose, { packages: ["p"] }))[0]).toMatch(/; project-gen ran on \d{4}-\d\d-\d\d and its results are in /);
  expect((await build(loose, { packages: ["p", "q"] }))[0]).toContain("Run first: scriptw project-gen");
});

test("a skip is remembered, said on each build, and undone", async () => {
  const file = source("skipped.ts", functions(60, "any"));
  expect(await build(file, { skip: true })).toEqual([expect.stringContaining("for later builds of this program too")]);
  expect(await build(file)).toEqual([expect.stringMatching(/^project-gen check skipped for this program since \d{4}-\d\d-\d\d/)]);
  expect((await build(file, { check: true }))[0]).toContain("warning: 60 of 60");
  expect((await build(file))[0]).toContain("warning: 60 of 60");
  process.env["SCRIPTC_NO_CACHE"] = "1";
  try { expect(await build(file, { skip: true })).toEqual([expect.stringContaining("no build cache to remember it in")]); } finally { delete process.env["SCRIPTC_NO_CACHE"]; }
});

test("many refused places warn; a few, or the program's own type errors, do not", async () => {
  const refusals = (count: number): never[] => Array.from({ length: count }, (_, i) => ({ code: "SC1090", message: `form ${i} is not supported yet`, loc: { file: source(`r${i}.ts`, "x;\n"), start: 0, end: 1 } })) as never[];
  const said = async (diagnostics: never[]): Promise<string[]> => { const lines: string[] = []; (await projectGenCheck(join(dir, "refused.ts"), { log: (l) => lines.push(l) }))!.refused(diagnostics); return lines; };
  expect(await said(refusals(9))).toEqual([]);
  expect((await said(refusals(12)))[0]).toContain("the compiler refuses code at 12 places in 12 files");
  expect(await said(refusals(12).map((d) => ({ ...(d as object), code: "SC0001" })) as never[])).toEqual([]);
});

test("the dry run counts without a browser and recommends by the same limits", async () => {
  const typed = await dryRunProjectGen({ entry: source("dry.ts", functions(3, "number")) });
  expect(typed).toMatchObject({ lines: ["the compiler refuses nothing in it", "0 of 3 functions take or return a value without a type", expect.stringMatching(/^\d+ dynamic sites? in its own code \(and \d+ in code the compiler generates\)$/)], recommended: false });
  expect(typed.lines).toHaveLength(3);
  expect((await dryRunProjectGen({ entry: source("dry-any.ts", functions(60, "any")) })).recommended).toBe(true);
});

test("a package is the innermost node_modules segment's", () => {
  expect(packageOfPath("/app/node_modules/.pnpm/@vue+shared@3.5.0/node_modules/@vue/shared/dist/shared.js")).toBe("@vue/shared");
  expect(packageOfPath("node_modules/a/node_modules/b/index.js")).toBe("b");
  expect(packageOfPath("C:\\app\\node_modules\\@s\\p\\i.js")).toBe("@s/p");
  expect(packageOfPath("/app/src/main.ts")).toBe(null);
});
