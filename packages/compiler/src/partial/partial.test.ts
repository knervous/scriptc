import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { compile } from "../index.js";
import { buildPartial } from "./partial.js";

afterEach(() => { delete process.env["SCRIPTC_PARTIAL_MAX_ROUNDS"]; delete process.env["SCRIPTC_PARTIAL_KEEP"]; });

// A program whose refusals cascade: each round refuses the next function, so every round fences one more.
async function rounds(file = join(mkdtempSync(join(tmpdir(), "partial-rounds-")), "main.ts")): Promise<number> {
  const text = Array.from({ length: 20 }, (_, i) => `export function f${i}(): number {\n  return ${i};\n}\n`).join("");
  writeFileSync(file, text);
  const r = await buildPartial(async (rewrite) => {
    const now = rewrite?.(file, text) ?? text;
    const next = Array.from({ length: 20 }, (_, i) => i).find((i) => now.includes(`return ${i};`));
    if (next === undefined) return { ok: true, diagnostics: [] };
    const start = now.indexOf(`return ${next};`);
    return { ok: false, diagnostics: [{ code: "SC1090", message: "refused", loc: { file, start, end: start + 1 } } as never] };
  }, (path) => readFileSync(path, "utf8"));
  return r.rounds;
}

test("a partial build runs 8 rounds at most, or SCRIPTC_PARTIAL_MAX_ROUNDS", async () => {
  expect(await rounds()).toBe(8);
  process.env["SCRIPTC_PARTIAL_MAX_ROUNDS"] = "21";
  expect(await rounds()).toBe(21);
  process.env["SCRIPTC_PARTIAL_MAX_ROUNDS"] = "3";
  expect(await rounds()).toBe(3);
});

test("SCRIPTC_PARTIAL_KEEP starts a rebuild from the last build's fences while the file is the same", async () => {
  const dir = mkdtempSync(join(tmpdir(), "partial-keep-")), file = join(dir, "main.ts");
  process.env["SCRIPTC_PARTIAL_KEEP"] = join(dir, "kept.json");
  process.env["SCRIPTC_PARTIAL_MAX_ROUNDS"] = "30";
  expect(await rounds(file)).toBe(21);
  expect(await rounds(file)).toBe(1);
  expect(await rounds(join(dir, "other.ts"))).toBe(21);
});

// A variable fenced in TypeScript is declared `any`: a bare `let run;` read by a function is an implicit any, which a
// strict project refuses, and nothing smaller is left to fence. JavaScript has no annotations.
test.each([
  ["ts", "export let run: (ms: number) => void = slow(1, 2, 3);\n", "export let run: any;"],
  ["ts", "const [a, b]: [number, string] = pair(1, 2, 3);\n", "let [a, b]: any = {};"],
  ["js", "export const run = slow(1, 2, 3, 4, 5, 6);\n", "export let run;"],
])("a fenced variable in .%s", async (ext, text, fenced) => {
  const file = join(mkdtempSync(join(tmpdir(), "partial-variable-")), `main.${ext}`);
  writeFileSync(file, text);
  const r = await buildPartial(async (rewrite) => (rewrite?.(file, text) ?? text) === text
    ? { ok: false, diagnostics: [{ code: "SC1090", message: "refused", loc: { file, start: text.indexOf("="), end: text.indexOf("=") + 1 } } as never] }
    : { ok: true, diagnostics: [] }, (path) => readFileSync(path, "utf8"));
  const out = [...r.texts.values()][0]!;
  expect(out.startsWith(fenced)).toBe(true);
  expect(out.length).toBe(text.length);
});

test("a fenced TypeScript class keeps its type parameters and members", async () => {
  const text = "export abstract class Box<K extends string, V = K> extends Map<K, V> {\n  abstract size2(): number;\n  one = 1; two = 2; three = 3; four = 4;\n}\n";
  const file = join(mkdtempSync(join(tmpdir(), "partial-class-")), "main.ts");
  writeFileSync(file, text);
  const r = await buildPartial(async (rewrite) => (rewrite?.(file, text) ?? text) === text
    ? { ok: false, diagnostics: [{ code: "SC1090", message: "refused", loc: { file, start: text.indexOf("Map"), end: text.indexOf("Map") + 3 } } as never] }
    : { ok: true, diagnostics: [] }, (path) => readFileSync(path, "utf8"));
  // Its members stay as well, typed any: a subclass overrides them and calls super with arguments.
  expect([...r.texts.values()][0]).toMatch(/^export class Box<K extends string, V = K> \{ constructor\(\.\.\.fenced: any\[\]\) .* size2\(\.\.\.fenced: any\[\]\): any \{ throw fenced; \} declare one: any;/);
  expect(r.fences[0]!.name).toBe("Box");
  expect(r.refusals.length).toBe(1);
});

// The executable cache's key knows the files on disk: without the fences in it, the second partial build was the first
// one's executable with no fences listed, and the same program built without `partial` was not refused.
test("a cached partial build lists its fences, and is not the plain build's", async () => {
  const dir = mkdtempSync(join(tmpdir(), "partial-cached-")), entry = join(dir, "main.ts");
  writeFileSync(entry, "function odd(v: [number, string], at: 0 | 1): number | string { return v[at]; }\nconsole.log(process.argv.length > 9 ? odd([1, \"a\"], 1) : \"ran\");\n");
  process.env["SCRIPTC_CACHE_DIR"] = join(dir, "cache");
  try {
    const build = (partial: boolean) => compile(entry, { outputKind: "exe", backend: "llvm", outDir: dir, outPath: join(dir, "main"), partial } as never) as unknown as Promise<{ ok: boolean; partial?: unknown[] }>;
    const first = await build(true);
    expect([first.ok, first.partial!.length]).toEqual([true, 1]);
    const again = await build(true);
    expect([again.ok, again.partial!.length]).toEqual([true, 1]);
    expect((await build(false)).ok).toBe(false);
  } finally { delete process.env["SCRIPTC_CACHE_DIR"]; }
}, 120_000);

// Refusals arrive in waves: a function's compile stops at its first refusal, so fencing it shows the next. A partial
// build's refusals (project-gen's refusals.json, the dry run's refused places) are every wave's, not the first round's;
// a use of a fenced declaration (SC2004) is the fence's doing and is left out.
test("a partial build's refusals are every round's, without the fences' own follow-ons", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "partial-waves-")), "main.ts");
  const text = Array.from({ length: 3 }, (_, i) => `export function f${i}(): number {\n  return ${i};\n}\n`).join("") + "f0();\n";
  writeFileSync(file, text);
  const r = await buildPartial(async (rewrite) => {
    const now = rewrite?.(file, text) ?? text;
    const next = [0, 1, 2].find((i) => now.includes(`return ${i};`));
    if (next === undefined) return { ok: true, diagnostics: [] };
    const start = now.indexOf(`return ${next};`), call = now.indexOf("f0();");
    const diagnostics = [{ code: "SC1090", message: `refused ${next}`, loc: { file, start, end: start + 1 } }];
    if (next > 0) diagnostics.push({ code: "SC2004", message: "inherits the blocker", loc: { file, start: call, end: call + 1 } });
    return { ok: false, diagnostics: diagnostics as never };
  }, (path) => readFileSync(path, "utf8"));
  expect(r.refusals.map((d) => [d.code, d.message])).toEqual([["SC1090", "refused 0"], ["SC1090", "refused 1"], ["SC1090", "refused 2"]]);
});
