// project-gen's linked mode (profile/linked.ts, linked-page.ts): an app of two pieces linked over one shared memory
// (tests/project-gen-linked), checked, compiled with each piece's link options, and started together as the page starts
// them, here under Node.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { compile } from "../index.js";
import { SITE_SLOTS, CLASS_SLOT, type ProfileSiteInfo } from "../ir/profile-record.js";
import type { MigrationEdit } from "../migrate/rules.js";
import { assist, lowersPieces, mergeCopies, mergePlans } from "./assistant.js";
import { dryRunProjectGen } from "./check.js";
import { commonRoot, mergeSites, pieceCompileOptions, resolveLinked, type LinkedConfig } from "./linked.js";
import { memoryImport, startLinked } from "./linked-page.js";

const fixture = resolve(fileURLToPath(import.meta.url), "../../../../../tests/project-gen-linked");
const config = JSON.parse(readFileSync(join(fixture, "scriptw.project-gen.json"), "utf8")) as { compile: Record<string, unknown>; linked: LinkedConfig };
const linked = resolveLinked(config.linked, fixture);
// The CLI's `nativeAny` as the compile option it stands for (npm/wasmgc/lib/compile.mjs).
const compileOptions = { experimentalTsNativeAny: true };
let dir = "";
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "scriptw-linked-")); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("the config is checked: names usable as namespaces, entries and manifests that exist, frames among the exports", () => {
  expect(linked.pieces.map((p) => p.entry)).toEqual([join(fixture, "ledger/main.ts"), join(fixture, "board/main.ts")]);
  expect(linked.ffi).toBe(join(fixture, "core.json"));
  expect(commonRoot(linked.pieces.map((p) => p.entry))).toBe(fixture);
  const wrong = { ...config.linked, pieces: [{ name: "a.b", entry: "nowhere.ts" }, { name: "x", entry: "ledger/main.ts", frame: "tick" }, { name: "x", entry: "board/main.ts", manifests: ["none.json"] }] };
  let message = "";
  try { resolveLinked(wrong, fixture); } catch (e) { message = (e as Error).message; }
  expect(message).toContain("a piece's name must be a link namespace");
  expect(message).toContain("its entry nowhere.ts does not exist");
  expect(message).toContain("piece x: its frame tick is not one of its exports");
  expect(message).toContain("two pieces are named x");
  expect(message).toContain("none.json does not exist");
});

test("a piece compiles with the shared FFI manifest plus its own link manifests, and its link contract", () => {
  const [ledger, board] = linked.pieces as [LinkedConfig["pieces"][number], LinkedConfig["pieces"][number]];
  const options = pieceCompileOptions(linked, board, join(dir, "options"), { conditions: ["extra"] });
  const ffi = JSON.parse(readFileSync(options["ffiProfilePath"] as string, "utf8")) as { ffi_format: number; functions: { name: string }[] };
  expect(ffi.ffi_format).toBe(6);
  expect(ffi.functions.map((f) => f.name)).toEqual(["core_ticks", "ledger_add", "ledger_checksum"]);
  expect(options["conditions"]).toEqual(["wasmgc", "extra"]);
  expect(options["wasmLink"]).toEqual({
    namespace: "board", exports: ["board_seen", "board_frame"], ffiModule: "core",
    imports: { ledger_add: { module: "ledger", name: "ledger.ledger_add" }, ledger_checksum: { module: "ledger", name: "ledger.ledger_checksum" } },
    memory: { module: "core", name: "memory", shared: true }, allocator: { module: "core", alloc: "core_alloc", free: "core_free" },
  });
  // A function two manifests declare is refused, as the link would refuse it.
  const twice = join(dir, "twice.link.json");
  writeFileSync(twice, JSON.stringify({ functions: [{ name: "core_ticks", symbol: "core_ticks", params: [], returns: "f64" }] }));
  expect(() => pieceCompileOptions(linked, { ...ledger, manifests: [twice] }, join(dir, "options"))).toThrow(/core_ticks is declared by both/);
});

const site = (file: string, start: number, kind: ProfileSiteInfo["kind"] = "param"): ProfileSiteInfo => ({ kind, fn: "f", file, start, end: start + 5, index: 0, param: "x" });
/** A dump of `n` sites: each site's counters from `fill` (slot -> count), its two class numbers from `cls`. */
const dumpOf = (fill: Record<number, number>[], cls: number[][], keys: string[]) => ({
  sites: fill.length, keys,
  data: fill.flatMap((f) => Array.from({ length: SITE_SLOTS }, (_, j) => f[j] ?? 0)),
  cls: cls.flat(),
});

test("a site two pieces recorded is one site with both pieces' counts and the classes most seen among both", () => {
  const A = JSON.stringify({ kind: "class", name: "A", file: "/s.ts", start: 1 }), B = JSON.stringify({ kind: "class", name: "B", file: "/s.ts", start: 9 }), C = JSON.stringify({ kind: "class", name: "C", file: "/s.ts", start: 20 });
  const object = 1 + 8; // VALUE_KINDS: "object" is the 9th kind
  // Piece one: the shared site saw 3 objects of A and 1 of B; piece two: 5 of C, 2 of A. And one site of its own each.
  const sites = [site("/shared.ts", 10), site("/one.ts", 4), site("/shared.ts", 10), site("/two.ts", 7)];
  const dump = dumpOf([
    { 0: 4, [object]: 4, [CLASS_SLOT]: 3, [CLASS_SLOT + 1]: 1 }, { 0: 2, 4: 2 },
    { 0: 7, [object]: 7, [CLASS_SLOT]: 5, [CLASS_SLOT + 1]: 2 }, { 0: 1, 5: 1 },
  ], [[1, 2], [0, 0], [3, 4], [0, 0]], [A, B, C, A]);
  const merged = mergeSites(sites, dump);
  expect(merged.sites.map((s) => s.file)).toEqual(["/shared.ts", "/one.ts", "/two.ts"]);
  const counters = (k: number) => merged.dump.data.slice(k * SITE_SLOTS, (k + 1) * SITE_SLOTS);
  expect(counters(0)[0]).toBe(11);
  expect(counters(0)[object]).toBe(11);
  // A 5 (3 + 2), C 5, B 1 outside the two: ties go by key.
  expect(counters(0).slice(CLASS_SLOT)).toEqual([5, 5, 1]);
  expect(merged.dump.cls!.slice(0, 2).map((c) => JSON.parse(merged.dump.keys![c - 1]!).name)).toEqual(["A", "C"]);
  expect(counters(1)[4]).toBe(2);
  expect(counters(2)[5]).toBe(1);
  // No shared site: the tables as they were.
  expect(mergeSites(sites.slice(0, 2), dumpOf([{ 0: 1 }, { 0: 2 }], [[0, 0], [0, 0]], [])).sites).toHaveLength(2);
});

test("the dry run reports each piece's static half with its link options", async () => {
  const r = await dryRunProjectGen({ entry: linked.pieces[0]!.entry, compile: compileOptions, linked });
  expect(r.pieces?.map((p) => [p.name, p.ok, p.refused.roots, p.untyped?.untyped])).toEqual([["ledger", true, 0, 1], ["board", true, 0, 1]]);
  expect(r.lines.filter((l) => l.startsWith("ledger: "))).toHaveLength(3);
  expect(r.lines).toContain("board: 1 of 4 functions take or return a value without a type (the program's own code 1)");
  // board reads members of an untyped value: the dispatchers the compiler generates for them are counted apart, and
  // every site of the program's own is in its own source.
  const board = r.pieces![1]!;
  expect(board.dynamic!.generated).toBeGreaterThan(0);
  expect(board.dynamic!.byFile.map(([f]) => f)).toEqual([join(fixture, "board/main.ts")]);
  expect(r.lines.find((l) => l.startsWith("board: ") && l.includes("dynamic sites"))).toMatch(/^board: \d+ dynamic sites in its own code \(and [1-9]\d* in code the compiler generates\)$/);
  expect(r.recommended).toBe(false);
}, 240000);

test("the pieces start together over the page's memory and allocator: mains in order, imports both ways, frames, counters", async () => {
  // Each piece's record build, as project-gen builds it.
  const pieces: { name: string; bytes: Uint8Array; sites: number; frame?: string }[] = [];
  for (const p of linked.pieces) {
    const out = join(dir, "record", p.name, "app.wasm");
    mkdirSync(dirname(out), { recursive: true });
    const r = await compile(p.entry, { outputKind: "wasmgc", browser: true, dynModel: "native", projectLib: true, ...pieceCompileOptions(linked, p, join(dir, "link"), compileOptions),
      profileRecord: true, release: false, optimization: "dev", outDir: join(dirname(out), "gen"), outPath: out } as never) as { ok: boolean; diagnostics?: { message: string }[] };
    expect(r.ok, r.diagnostics?.map((d) => d.message).join("; ")).toBe(true);
    const table = JSON.parse(readFileSync(`${out}.profile-sites.json`, "utf8")) as { sites: unknown[] };
    pieces.push({ name: p.name, bytes: new Uint8Array(readFileSync(out)), sites: table.sites.length, ...(p.frame ? { frame: p.frame } : {}) });
  }
  // The memory each piece imports: shared, with the limits the page sizes its memory by.
  expect(memoryImport(pieces[0]!.bytes, "core", "memory")).toMatchObject({ shared: true });
  expect(memoryImport(pieces[0]!.bytes, "core", "none")).toBe(null);
  const lines: string[] = [];
  const page = await startLinked({ pieces, ffiModule: linked.ffiModule!, memory: linked.memory!, allocator: linked.allocator!, siteSlots: SITE_SLOTS, log: (l) => lines.push(l) });
  const printed: string[] = [];
  const spy = vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { printed.push(a.join(" ")); });
  try { await page.run(); } finally { spy.mockRestore(); }
  expect(page.pieces.map((p) => [p.name, p.error])).toEqual([["ledger", undefined], ["board", undefined]]);
  expect(lines).toEqual([]);
  // board's main posted 2 (ledger_add, which told board back through board_seen) and lent ledger its bytes to check:
  // their checksum is the one JavaScript computes, so the span crossed the allocator's memory intact.
  let h = 7;
  for (const b of [3, 1, 4, 1, 5, 9, 2, 6]) h = (h * 31 + b) >>> 0;
  expect(printed).toEqual(["ledger 0 units 0", `board 2 ${h} sample:8 1`]);
  const ledger = page.pieces[0]!.exports as { ledger_total(): number };
  expect(ledger.ledger_total()).toBe(2);
  // Thirty frames post one more amount, and ledger asked the core for the time, which nothing supplied.
  for (let t = 1; t <= 30; t++) page.frame(t);
  expect(ledger.ledger_total()).toBe(3);
  expect(page.stubbed).toEqual({ "core.core_ticks": 2 });
  // The counters: every piece's table, one after another.
  const dump = page.dump();
  expect(dump.sites).toBe(pieces[0]!.sites + pieces[1]!.sites);
  expect(dump.data).toHaveLength(dump.sites * SITE_SLOTS);
  expect(dump.cls).toHaveLength(dump.sites * 2);
  expect(page.coverage()).toBeGreaterThan(4);
  // ledger's label(value, unit) saw a number and a text.
  const ledgerSites = JSON.parse(readFileSync(join(dir, "record/ledger/app.wasm.profile-sites.json"), "utf8")).sites as ProfileSiteInfo[];
  const unit = ledgerSites.findIndex((s) => s.kind === "param" && s.param === "unit");
  expect(dump.data[unit * SITE_SLOTS]).toBeGreaterThan(0);
  expect(dump.data[unit * SITE_SLOTS + 1 + 4]).toBe(dump.data[unit * SITE_SLOTS]); // all "string"
}, 240000);

const edit = (file: string, start: number, text: string): MigrationEdit => ({ rule: "r", level: "exact", file, start, end: start + 3, text, line: 1, summary: text });
const plan = (kept: MigrationEdit[], dropped: MigrationEdit[] = []) => ({ kept, dropped: dropped.map((e) => ({ edit: e, reason: "a type error" })), baseline: 1, checks: 2, catchesAnnotated: true });

test("the pieces' plans are one: an edit a piece that checked it dropped is dropped, overlaps give way, counts add up", () => {
  const shared = edit("/app/shared.ts", 10, "number"), onlyA = edit("/app/a.ts", 4, "string"), refused = edit("/app/shared.ts", 40, "boolean"), clash = edit("/app/shared.ts", 11, "string");
  const merged = mergePlans([plan([shared, onlyA, refused]), plan([shared, clash], [refused])]);
  expect(merged.kept).toEqual([onlyA, shared]);
  expect(merged.dropped.map((d) => [d.edit.text, d.reason])).toEqual([["boolean", "a type error"], ["string", "another piece's edit takes its place"]]);
  expect([merged.baseline, merged.checks, merged.catchesAnnotated]).toEqual([2, 4, true]);
  expect(mergePlans([plan([shared]), { ...plan([shared]), catchesAnnotated: false }]).catchesAnnotated).toBe(false);
});

test("a copy is kept where every piece wrote it alike; the pieces' reasons name the piece", () => {
  const copy = (text: string) => ({ as: "/app/m.ts", base: "", text, functions: 1, kept: [], dropped: [], left: [], rewrites: [], classes: [] }) as never;
  const alike = mergeCopies([{ copies: new Map([["/app/m.js", copy("x")]]), leftOut: [] }, { copies: new Map([["/app/m.js", copy("x")]]), leftOut: [] }], ["a", "b"], "/app");
  expect([...alike.copies.keys()]).toEqual(["/app/m.js"]);
  const unlike = mergeCopies([{ copies: new Map([["/app/m.js", copy("x")]]), leftOut: [] }, { copies: new Map(), leftOut: [{ file: "m.js", why: "it fails the check" }] }], ["a", "b"], "/app");
  expect(unlike.copies.size).toBe(0);
  expect(unlike.leftOut).toEqual([{ file: "m.js", why: "b: it fails the check" }]);
});

test("edits lower a linked app when its pieces' dynamic sites drop together and no piece gains a site or a refusal", () => {
  const m = (dynamicSites: number, refusals = 0) => ({ ok: true, refusals, dynamicSites });
  expect(lowersPieces([m(10), m(10)], [m(4), m(10)])).toBe(true);
  expect(lowersPieces([m(10), m(10)], [m(2), m(11)])).toBe(false);
  expect(lowersPieces([m(10), m(10)], [m(4), m(9, 1)])).toBe(false);
  expect(lowersPieces([m(10), m(10)], [m(10), m(10)])).toBe(false);
});

test("the migration assistant checks and measures each piece as it builds, and writes one overlay", async () => {
  const out = join(dir, "assist");
  mkdirSync(out, { recursive: true });
  const pieces = linked.pieces.map((p) => ({ name: p.name, entry: p.entry, compile: { ...pieceCompileOptions(linked, p, join(dir, "assist-link"), compileOptions), partial: true } }));
  const texts = new Map(pieces.map((p) => [p.entry, readFileSync(p.entry, "utf8")]));
  const lines: string[] = [];
  const { report, written } = await assist({
    entry: pieces[0]!.entry, root: fixture, out, options: { migrate: "assume", apply: "overlay" }, compile: compileOptions, sites: [], texts,
    profiles: [{ scope: "program", sites: [], unreached: [] }], exploration: {} as never, steps: [], ms: { record: 0, explore: 0 }, errors: [], log: (l) => lines.push(l), t0: Date.now(), pieces,
  });
  // Each piece's untyped helper typed from its callers, in its own program.
  expect(report.edits.kept.map((e) => `${e.file}:${e.text}`)).toEqual([
    "board/main.ts:parameter 'entry' of 'describe' is typed '{ name: string; size: number; }' from its 2 calls",
    "ledger/main.ts:parameter 'value' of 'label' is typed 'number' from its 1 call",
    "ledger/main.ts:parameter 'unit' of 'label' is typed 'string' from its 1 call",
  ]);
  expect(report.withheld).toBeUndefined();
  const pieceMeasures = report.measure!.pieces!;
  expect(pieceMeasures.map((p) => p.name)).toEqual(["ledger", "board"]);
  for (const p of pieceMeasures) { expect(p.after.dynamicSites).toBeLessThan(p.before.dynamicSites); expect(p.after.refusals).toBe(p.before.refusals); }
  expect(report.measure!.before.dynamicSites).toBe(pieceMeasures.reduce((a, p) => a + p.before.dynamicSites, 0));
  // One overlay: both pieces' typed files.
  expect(written).toEqual(expect.arrayContaining([join(out, "src/ledger/main.ts"), join(out, "src/board/main.ts")]));
  expect(readFileSync(join(out, "src/ledger/main.ts"), "utf8")).toContain("function label(value: number, unit: string) {");
  expect(readFileSync(join(out, "src/board/main.ts"), "utf8")).toContain("function describe(entry: { name: string; size: number; }) {");
}, 240000);

test("a scope keeps the assistant inside it: only its files are edited, judged by its dynamic sites, none more outside", async () => {
  const out = join(dir, "assist-scope");
  mkdirSync(out, { recursive: true });
  const pieces = linked.pieces.map((p) => ({ name: p.name, entry: p.entry, compile: { ...pieceCompileOptions(linked, p, join(dir, "assist-scope-link"), compileOptions), partial: true } }));
  const texts = new Map(pieces.map((p) => [p.entry, readFileSync(p.entry, "utf8")]));
  const { report, written } = await assist({
    entry: pieces[0]!.entry, root: fixture, out, options: { migrate: "assume", apply: "overlay" }, compile: compileOptions, sites: [], texts,
    profiles: [{ scope: "program", sites: [], unreached: [] }], exploration: {} as never, steps: [], ms: { record: 0, explore: 0 }, errors: [], log: () => {}, t0: Date.now(), pieces,
    scope: { include: ["ledger/"] },
  });
  expect(report.edits.kept.map((e) => e.file)).toEqual(["ledger/main.ts", "ledger/main.ts"]);
  expect(report.scope).toMatchObject({ include: ["ledger/"], exclude: [] });
  expect(report.scope!.after).toBeLessThan(report.scope!.before);
  expect(report.scope!.outsideAfter).toBe(report.scope!.outsideBefore);
  expect(written.filter((f) => f.includes("/src/"))).toEqual([join(out, "src/ledger/main.ts")]);
}, 240000);
