// A project-gen run's member and field sites in the build (docs/profile-pipeline.md, guarded fast paths): what the record
// build notes at constant-key accesses and through a `this` alias, how the build reads a run's decisions (current, stale
// and missing files), and builds given a stale or a foreign run, which must answer as JavaScript does.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vitest";
import { compile } from "../index.js";
import { instantiateWasmGc } from "../backend/wasmgc/host.js";
import { readObserved } from "./observed.js";

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const fresh = (): string => { const d = mkdtempSync(join(tmpdir(), "scriptw-observed-")); dirs.push(d); return d; };
const sha = (t: string): string => createHash("sha256").update(t).digest("hex");
const gate = resolve(fileURLToPath(import.meta.url), "../../../../../tests/wasmgc-browser");

const NESTED = `const lib = (function () {
  function Cell(tag, key) { this.tag = tag; this.key = key; this.next = null; }
  function walk(head) { let s = ""; for (let x = head; x !== null; x = x.next) s += x.key + x.tag; return s; }
  return { Cell, walk };
})();
function link(a, b) { a.next = b; return a; }
console.log(lib.walk(link(new lib.Cell(1, "a"), new lib.Cell(2, "b"))), lib.walk({ key: "p", tag: 3, next: null }));
export {};
`;

test("the record build notes each constant-key access's receiver, and stores through a `this` alias", async () => {
  const dir = fresh(), out = join(dir, "out");
  writeFileSync(join(dir, "lib.mjs"), NESTED);
  mkdirSync(out, { recursive: true });
  const r = await compile(join(dir, "lib.mjs"), { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"],
    experimentalTsNativeAny: true, profileRecord: true, release: false, optimization: "dev", outPath: join(out, "app.wasm"), outDir: join(out, "gen") } as never);
  expect(r.ok).toBe(true);
  const mod = await instantiateWasmGc(new Uint8Array(readFileSync(join(out, "app.wasm"))), { error: () => {} });
  const log = console.log;
  console.log = () => {};
  try { await mod.main(); } finally { console.log = log; }
  const ex = mod.instance.exports as Record<string, (i?: number) => number | string>;
  const table = JSON.parse(readFileSync(join(out, "app.wasm.profile-sites.json"), "utf8")) as { kinds: string[]; slots: number; sites: { kind: string; param?: string; op?: string; start: number; end: number }[] };
  const keys = Array.from({ length: ex["__prof_cls_n"]!() as number }, (_, c) => JSON.parse(String(ex["__prof_cls_key"]!(c + 1))) as { name: string });
  const saw = (k: number) => `${ex["__prof_get"]!(k * table.slots)} ${[0, 1].map((j) => ex["__prof_cls"]!(k * 2 + j) as number).filter((c) => c > 0).map((c) => keys[c - 1]!.name).join(",")}`
    + ` other ${ex["__prof_get"]!(k * table.slots + 1 + table.kinds.length + 2)}`;
  const at = (text: string, kind: string, from = 0) => table.sites.findIndex((s) => s.kind === kind && s.start === NESTED.indexOf(text, from) && s.end === s.start + text.length);
  // Reads in walk: two Cells, then a plain object (a class of none).
  expect(saw(at("x.key", "member"))).toBe("3 Cell other 1");
  expect(table.sites[at("x.next", "member")]).toMatchObject({ param: "next", op: "get" });
  // A write: its span is the assignment's.
  expect(saw(at("a.next = b", "member"))).toBe("1 Cell other 0");
  expect(table.sites[at("a.next = b", "member")]).toMatchObject({ param: "next", op: "set" });
  // Top-level code is not the program's own function: no sites there.
  expect(table.sites.filter((s) => s.kind === "member" && s.start > NESTED.indexOf("console.log"))).toEqual([]);
  // The constructor's own puts are field sites (through `this.0`), not member sites.
  expect(at("this.tag = tag", "field")).toBeGreaterThanOrEqual(0);
  expect(at("this.tag", "member")).toBe(-1);
  expect(table.kinds.filter((_, j) => (ex["__prof_get"]!(at("this.tag = tag", "field") * table.slots + 1 + j) as number) > 0)).toEqual(["int32"]);
}, 120_000);

test("a run's decisions are read by span, key and op; a file that no longer hashes as recorded gives none", () => {
  const dir = fresh(), out = join(dir, ".scriptw", "gen");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(dir, "a.js"), "A"); writeFileSync(join(dir, "b.js"), "B now"); writeFileSync(join(dir, "d.js"), "D as compiled");
  // d.js: the record build read it rewritten (`compiled`), as this build does; its disk text (`inputs`) is not what counts.
  writeFileSync(join(out, "project-gen.json"), JSON.stringify({ schema: "scriptw-project-gen/1", root: "../..", inputs: { "a.js": sha("A"), "b.js": sha("B then"), "d.js": sha("D on disk") },
    compiled: { "d.js": sha("D as compiled") }, outputs: {} }));
  const site = (file: string, start: number, extra: object) => ({ kind: "member", file, fn: "f", start, end: start + 5, param: "tag", op: "get", type: "object", ...extra });
  writeFileSync(join(out, "profile.json"), JSON.stringify({ schema: "scriptw-profile/2", root: ".", scope: "program", unreached: [], sites: [
    site("a.js", 10, { classes: [{ kind: "function", name: "Cell", file: "a.js", start: 0 }] }),
    site("a.js", 20, { classes: [{ kind: "function", name: "Cell", file: "b.js", start: 0 }] }),
    site("b.js", 10, {}),
    site("c.js", 10, {}),
    { kind: "field", file: "a.js", fn: "Cell", start: 30, end: 40, type: "int32" },
    site("d.js", 10, {}),
  ] }));
  const o = readObserved(out, (f) => { try { return readFileSync(f, "utf8"); } catch { return undefined; } }, dir)!;
  expect(o.member(join(dir, "a.js"), 10, 15, "tag", "get")?.classes).toEqual([{ kind: "function", name: "Cell", file: join(dir, "a.js"), start: 0 }]);
  expect(o.member(join(dir, "a.js"), 10, 15, "tag", "set")).toBeUndefined();
  expect(o.member(join(dir, "a.js"), 10, 15, "flags", "get")).toBeUndefined();
  // A class declared in a stale file is not the class this build compiles there: the site is left out.
  expect(o.member(join(dir, "a.js"), 20, 25, "tag", "get")).toBeUndefined();
  expect(o.member(join(dir, "b.js"), 10, 15, "tag", "get")).toBeUndefined();
  expect(o.field(join(dir, "a.js"), 30, 40)).toBe("int32");
  expect(o.madeObjects(join(dir, "a.js"), 0)).toBe(true);
  expect(o.member(join(dir, "d.js"), 10, 15, "tag", "get")).toEqual({ classes: [], kinds: ["object"] });
  expect(o.report).toEqual({ files: { current: 2, stale: ["b.js"], missing: ["c.js"] }, sites: { member: 2, field: 1, stale: 2 } });
  expect(readObserved(join(dir, "nothing"), () => undefined, dir)).toBeNull();
});

/** Builds `entry` (dev and release) with the run in `profile`, runs each in Node: its lines, and the build's record. */
async function runWith(entry: string, profile: string, dir: string): Promise<{ lane: string; lines: string; observed: { files: unknown; sites: unknown; guarded: { structs: unknown[] } | null }; summary: unknown }[]> {
  const out = [];
  for (const [lane, o] of [["dev", { release: false, optimization: "dev" }], ["release", { release: true, optimization: "release" }]] as const) {
    const wasm = join(dir, `app.${lane}.wasm`);
    const r = await compile(entry, { outputKind: "wasmgc", browser: true, dynModel: "native", conditions: ["wasmgc"], experimentalTsNativeAny: true,
      outPath: wasm, outDir: join(dir, `gen-${lane}`), profile, ...o } as never);
    expect(r.ok).toBe(true);
    const summary = (r as { observed?: unknown }).observed;
    const lines: string[] = [], log = console.log;
    console.log = (...a: unknown[]) => { lines.push(a.map(String).join(" ")); };
    try { await (await instantiateWasmGc(new Uint8Array(readFileSync(wasm)), { error: () => {} })).main(); } finally { console.log = log; }
    out.push({ lane, lines: lines.join("\n") + "\n", observed: JSON.parse(readFileSync(`${wasm}.observed.json`, "utf8")), summary });
  }
  return out;
}

test("a stale run (the helper edited since) guards nothing, says so, and the program answers as JavaScript does", async () => {
  // The gate fixture's helper and run, in a copy of the gate's layout, with the helper then edited.
  const dir = fresh();
  for (const p of ["fixtures/js-pgo-ctor-guards.ts", "fixtures/js-pgo-ctor-guards-helper.js", "pgo/js-pgo-ctor-guards"]) cpSync(join(gate, p), join(dir, p), { recursive: true });
  const helper = join(dir, "fixtures/js-pgo-ctor-guards-helper.js");
  writeFileSync(helper, readFileSync(helper, "utf8").replace("if (x.tag === 5) sum += 100;", "if (x.tag === 5) sum += 1000;"));
  const entry = join(dir, "fixtures/js-pgo-ctor-guards.ts");
  const want = execFileSync(process.execPath, [entry], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  for (const run of await runWith(entry, join(dir, "pgo/js-pgo-ctor-guards"), dir)) {
    expect(run.lines, run.lane).toBe(want);
    expect(run.observed.files).toEqual({ current: 0, stale: ["fixtures/js-pgo-ctor-guards-helper.js"], missing: [] });
    expect(run.observed.sites).toMatchObject({ member: 0, field: 0 });
    // The compile's result says what was left out, so a caller can warn (scriptw build, the demo site's build).
    expect(run.summary).toMatchObject({ used: 0, staleFiles: ["fixtures/js-pgo-ctor-guards-helper.js"], missingFiles: [] });
    expect((run.summary as { left: number }).left).toBeGreaterThan(10);
    expect(run.observed.guarded?.structs).toEqual([]);
  }
}, 300_000);

test("a foreign run (another program's) guards nothing and the program answers as JavaScript does", async () => {
  const dir = fresh();
  for (const p of ["pgo/js-pgo-ctor-guards"]) cpSync(join(gate, p), join(dir, p), { recursive: true });
  // Another program, in the place the run names a file of its own: its spans mean nothing here.
  mkdirSync(join(dir, "fixtures"), { recursive: true });
  writeFileSync(join(dir, "fixtures/main.mjs"), NESTED);
  const want = execFileSync(process.execPath, [join(dir, "fixtures/main.mjs")], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  for (const run of await runWith(join(dir, "fixtures/main.mjs"), join(dir, "pgo/js-pgo-ctor-guards"), dir)) {
    expect(run.lines, run.lane).toBe(want);
    expect(run.observed.files).toEqual({ current: 0, stale: [], missing: ["fixtures/js-pgo-ctor-guards-helper.js"] });
    expect(run.observed.guarded?.structs).toEqual([]);
  }
}, 300_000);
