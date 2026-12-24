import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

/* experimentalSplitProof and the standalone proof (backend/wasmgc/split-proof.ts). What the checker accepts and refuses is
 * tests/wasmshake/proof.test.mjs, which needs the native tool; this runs the WebAssembly one scriptw ships. */

// A split that goes wrong on request, as a defect in split.ts would: one constant of the first module's code is changed.
const broken = vi.hoisted(() => ({ on: false }));
vi.mock("../src/backend/wasmgc/split.js", async (original) => {
  const real = await original<typeof import("../src/backend/wasmgc/split.js")>();
  return { ...real, splitModule: (...args: Parameters<typeof real.splitModule>) => {
    const r = real.splitModule(...args);
    if (broken.on) { const at = Buffer.from(r.first).indexOf(Buffer.from([0x41, 0xd7, 0xd5, 0x01])); expect(at).toBeGreaterThan(0); r.first[at + 1]! ^= 1; }
    return r;
  } };
});
const { compile } = await import("../src/index.js");
const { functionNames, RAN_SCHEMA } = await import("../src/backend/wasmgc/split.js");
const { proveSplit, proveSplitFiles } = await import("../src/backend/wasmgc/split-proof.js");

// 27351 is the constant the broken split changes.
const SOURCE = `
export function early(n: number): number { return (n | 0) === 27351 ? 1 : n + 2; }
function helper(words: string[]): string { return words.map((w) => w + "!").sort().join("-"); }
export function late(n: number): number { if (n < 0) throw new RangeError("negative"); return helper(["a", "b"]).length + n; }
early(1);
`;
let dir = "";
const at = (...p: string[]): string => join(dir, ...p), bytes = (...p: string[]): Uint8Array => new Uint8Array(readFileSync(at(...p)));
/** Builds main.ts into a directory of its own. */
const build = async (into: string, options: Record<string, unknown> = {}) => {
  mkdirSync(at(into), { recursive: true });
  return compile(at("main.ts"), { outDir: at(into), outPath: at(into, "app.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", release: true, wasmLink: { exports: ["early", "late"] }, ...options } as Parameters<typeof compile>[1]);
};
const parts = (into: string): string[] => readdirSync(at(into)).filter((f) => f.startsWith("app.cold."));

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "split-proof-test-"));
  writeFileSync(at("main.ts"), SOURCE);
  const record = await build("record", { experimentalColdSplit: "record" });
  if (!record.ok) throw new Error(JSON.stringify(record.diagnostics).slice(0, 600));
  writeFileSync(at("ran.json"), JSON.stringify({ schema: RAN_SCHEMA, functions: [...functionNames(bytes("record", "app.wasm")).values()].filter((n) => /early|main/.test(n)) }));
  for (const [into, options] of [["whole", {}], ["split", { experimentalColdSplit: "ran.json" }], ["proven", { experimentalColdSplit: "ran.json", experimentalSplitProof: true }]] as const) {
    const r = await build(into, options);
    if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 600));
  }
}, 240000);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("a proven build writes the same files, and its report says what was compared", () => {
  expect(parts("proven")).toEqual(parts("split"));
  for (const f of ["app.wasm", ...parts("split")]) expect(Buffer.compare(bytes("proven", f), bytes("split", f)), f).toBe(0);
  const report = (into: string) => JSON.parse(readFileSync(at(into, "app.wasm.split.json"), "utf8")) as { proof?: { proven: boolean; functions: number; stubs: number } };
  expect(report("split").proof).toBeUndefined();
  expect(report("proven").proof).toMatchObject({ proven: true });
  expect(report("proven").proof!.functions).toBeGreaterThan(10);
  expect(report("proven").proof!.stubs).toBeGreaterThan(0);
});

test("a split that is not the module fails the build with SC3030 and writes nothing", async () => {
  broken.on = true;
  try {
    const r = await build("broken", { experimentalColdSplit: "ran.json", experimentalSplitProof: true });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics).toMatchObject([{ code: "SC3030", message: expect.stringMatching(/^the split build is not proven equal to the module built whole: function \d+ of the original: its code differs/) }]);
    expect(existsSync(at("broken", "app.wasm"))).toBe(false);
    expect(parts("broken")).toEqual([]);
  } finally { broken.on = false; }
}, 60000);

test("files are proven against a build without the split, and anything else is not", async () => {
  const whole = at("whole", "app.wasm"), first = at("split", "app.wasm");
  expect(await proveSplitFiles(whole, first)).toMatchObject({ proven: true });
  expect(await proveSplitFiles(whole, whole)).toEqual({ proven: false, reason: "app.wasm is not the first module of a split build" });
  expect(await proveSplitFiles(at("main.ts"), first)).toEqual({ proven: false, reason: "main.ts is not a WebAssembly module" });
  expect(await proveSplitFiles(at("record", "app.wasm"), first)).toMatchObject({ proven: false });
  // A part that is missing, and one that was cut short.
  mkdirSync(at("copy"), { recursive: true });
  writeFileSync(at("copy", "app.wasm"), bytes("split", "app.wasm"));
  const [part] = parts("split");
  expect(await proveSplitFiles(whole, at("copy", "app.wasm"))).toMatchObject({ proven: false, reason: expect.stringMatching(/^app\.cold\.[0-9a-f]+\.wasm cannot be read: ENOENT/) });
  writeFileSync(at("copy", part!), bytes("split", part!).subarray(0, 200));
  expect(await proveSplitFiles(whole, at("copy", "app.wasm"))).toMatchObject({ proven: false, reason: expect.stringMatching(/^app\.cold\.[0-9a-f]+\.wasm cannot be read: /) });
});

test("a record that names a path is not followed", async () => {
  const module = Buffer.from(bytes("split", "app.wasm")), [part] = parts("split");
  const found = module.indexOf(part!);
  expect(found).toBeGreaterThan(0);
  module.write("../", found);
  mkdirSync(at("path"), { recursive: true });
  writeFileSync(at("path", "app.wasm"), module);
  expect(await proveSplitFiles(at("whole", "app.wasm"), at("path", "app.wasm"))).toMatchObject({ proven: false, reason: expect.stringMatching(/which is not a file beside the module$/) });
});

test("the checker answers for each split alone, and names a file it cannot read", async () => {
  const whole = bytes("whole", "app.wasm"), first = bytes("split", "app.wasm"), [file] = parts("split"), part = { file: file!, bytes: bytes("split", file!) };
  const [good, renamed, again] = await Promise.all([proveSplit(whole, first, [part]), proveSplit(whole, first, [{ ...part, file: "other.wasm" }]), proveSplit(whole, first, [part])]);
  expect(good).toMatchObject({ proven: true });
  expect(again).toEqual(good);
  expect(renamed).toMatchObject({ proven: false, reason: expect.stringContaining('not "other.wasm"') });
  expect(await proveSplit(whole.subarray(0, 100), first, [part])).toMatchObject({ proven: false, reason: expect.stringMatching(/^the whole module cannot be read: /) });
  expect(await proveSplit(whole, first, [])).toMatchObject({ proven: false });
});

test("the shipped checker is the one its record names, built from the sources in the tree", () => {
  const r = spawnSync(process.execPath, [join(import.meta.dirname, "../../../vendor/wasmshake/checker/build.mjs"), "--check"], { encoding: "utf8" });
  expect(r.stderr).toBe("");
  expect(r.stdout).toMatch(/^split-checker: current/);
}, 120000);
