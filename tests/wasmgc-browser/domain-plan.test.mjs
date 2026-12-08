// The domain gate's planning (domain-plan.mjs): which cases share a program, and how a program's output is cut by case.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CASE_MARK, DOMAIN_NAMES, MARK_END, THREW, applySplits, caseMarkPath, domainInput, domainOf, domainOptions, isSyncSource, optionsKeyOf, pinFor, planDomains, soloReason, splitFrames, syncCase, writeDomainEntry } from "./domain-plan.mjs";
import { laneSettings } from "./gate-check.mjs";

const engine = laneSettings({ dyn: "engine" }), native = laneSettings({ dyn: "native" });
const passes = { outcome: "exit:0", stdout: "x\n" };
const alone = (src, extra = {}, L = engine) => soloReason(L, "case", src, { oracle: passes, ...extra });

test("a plain case may share a domain", () => {
  assert.equal(alone("console.log(1);\n"), null);
});

test("directives and whole-program facts keep a case alone, with the reason", () => {
  const cases = [
    ["// @refuse: TS1 nope\n", /refusal/],
    ["// @known-defect(engine): a run signature\n", /known defect/],
    ["// @profile: legacy\n", /profile/],
    ["// @world: dom-only\n", /own world/],
    ["// @hits: f>0\n", /@hits/],
    ['// @options: {"npmStatic": "auto"}\n', /own compile world/],
    ['// @options: {"wasmLink": {"exports": ["run"]}}\n', /own compile world/],
    ["process.exitCode = 3;\n", /process outcome/],
    ["Array.prototype.last = function () {};\n", /prototype/],
    ["globalThis.answer = 42;\n", /global/],
    ["console.log(import.meta.url);\n", /import\.meta/],
    ["declare global { var x: number }\n", /globals or modules/],
  ];
  for (const [src, why] of cases) assert.match(alone(src) ?? "shares a domain", why, src);
});

test("a known defect of another lane does not keep the case alone in this one", () => {
  assert.equal(alone("// @known-defect(native): a run signature\n"), null);
  assert.match(alone("// @known-defect(native): a run signature\n", {}, native), /known defect/);
});

test("a case that exits non-zero alone, or that has no oracle, stays alone", () => {
  assert.match(soloReason(engine, "c", "x;\n", { oracle: { outcome: "exit:1" } }), /exits exit:1/);
  assert.match(soloReason(engine, "c", "x;\n", { oracle: null }), /no Node oracle/);
});

test("a case importing an intrinsic library stays alone (the math library switches the whole program)", () => {
  assert.match(alone("console.log(1);\n", { libraries: ["math"] }), /intrinsic library \(math\)/);
});

test("a helper's global effect keeps the importing case alone", () => {
  assert.match(alone('import "./h.ts";\n', { helpers: "globalThis.flag = 1;\n" }), /global/);
});

test("a pin applies to its lanes only, and * to all", () => {
  assert.equal(pinFor({ lanes: ["native"], why: "w" }, engine), null);
  assert.equal(pinFor({ lanes: ["*"], why: "w" }, engine), "w");
  const production = laneSettings({ production: true }), nativeAny = laneSettings({ dyn: "native", nativeAny: true });
  assert.equal(pinFor({ lanes: ["production"], why: "p" }, production), "p", "a production pin holds in the production lane");
  assert.equal(pinFor({ lanes: ["production"], why: "p" }, nativeAny), null, "and not in the native-any lane");
  assert.equal(pinFor({ lanes: ["native-any"], why: "a" }, production), "a", "a native-any pin holds in the production lane (the same dyn model)");
  assert.match(alone("console.log(1);\n", { pinned: "found merged" }), /domain-alone\.json\): found merged/);
});

test("every fixture lands in a domain by name, then content, else misc", () => {
  assert.equal(domainOf("closure-anything", ""), "closures");
  assert.equal(domainOf("zz-new-thing", "type T = { a: number };\n"), "records");
  assert.equal(domainOf("zz-new-thing", "console.log(1);\n"), "misc");
  for (const d of ["closures", "records", "misc"]) assert.ok(DOMAIN_NAMES.includes(d));
});

test("domains split into stable buckets: adding a case moves no other", () => {
  const mk = (n) => ({ name: n, file: `/f/${n}.ts`, src: "", optionsKey: "{}" });
  const names = Array.from({ length: 100 }, (_, i) => `closure-${i}`);
  const before = planDomains(engine, names.map(mk), { maxSize: 48 });
  const after = planDomains(engine, [...names, "closure-new"].map(mk), { maxSize: 48 });
  assert.equal(before.length, 3);
  const where = (ds) => new Map(ds.flatMap((d) => d.cases.map((c) => [c, d.id])));
  const b = where(before), a = where(after);
  for (const n of names) assert.equal(a.get(n), b.get(n), n);
  assert.ok(before.every((d) => d.cases.length <= 48));
});

test("cases with different extra options never share a domain", () => {
  const ds = planDomains(engine, [
    { name: "closure-a", file: "/f/closure-a.ts", src: "", optionsKey: "{}" },
    { name: "closure-b", file: "/f/closure-b.ts", src: "", optionsKey: '{"fastMath":false}' },
  ], { maxSize: 48 });
  assert.equal(ds.length, 2);
  assert.notEqual(ds[0].id, ds[1].id);
});

test("npmStatic package lists share a domain, which compiles their union with the options they share", () => {
  const c = (name, options) => ({ name, file: `/f/${name}.ts`, src: `// @options: ${JSON.stringify(options)}\n`, optionsKey: optionsKeyOf(`// @options: ${JSON.stringify(options)}\n`) });
  assert.equal(alone('// @options: {"npmStatic": ["pkg"]}\n'), null);
  const ds = planDomains(engine, [c("npm-a", { npmStatic: ["b-pkg"] }), c("npm-b", { npmStatic: ["a-pkg", "b-pkg"] }), c("npm-c", {}), c("npm-d", { npmStatic: ["c-pkg"], fastMath: false })], { maxSize: 48 });
  const of = (n) => ds.find((d) => d.cases.includes(n));
  assert.equal(of("npm-a"), of("npm-b"));
  assert.deepEqual(of("npm-a").extraOptions, { npmStatic: ["a-pkg", "b-pkg"] });
  assert.notEqual(of("npm-c"), of("npm-a"));
  assert.deepEqual(of("npm-c").extraOptions, {});
  assert.deepEqual(of("npm-d").extraOptions, { npmStatic: ["c-pkg"], fastMath: false });
  assert.deepEqual(domainOptions(['// @options: {"npmStatic": "auto"}\n']), { npmStatic: "auto" });
});

test("a case is synchronous when no source of its import closure can leave work for later", () => {
  for (const src of ["console.log(1);\n", "const xs = [1, 2].map((x) => x * 2);\nconsole.log(xs);\n", "class A { get n() { return 1; } }\n"]) assert.ok(isSyncSource(src), src);
  for (const src of ["async function f() {}\n", "await 0;\n", "const p: Promise<number> = q;\n", "x.then((v) => v);\n", "await import('./a.ts');\n", "queueMicrotask(f);\n", "setTimeout(f, 0);\n", "el.addEventListener('click', f);\n", "new MessageChannel();\n", "new FinalizationRegistry(f);\n"]) assert.ok(!isSyncSource(src), src);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "domain-plan-"));
  try {
    const write = (n, text) => { fs.writeFileSync(path.join(dir, n), text); return path.join(dir, n); };
    write("helper-sync.ts", "export const one = 1;\n");
    write("helper-async.ts", "export const later = () => Promise.resolve(1);\n");
    assert.ok(syncCase(write("a.ts", 'import { one } from "./helper-sync.ts";\nconsole.log(one);\n')));
    assert.ok(!syncCase(write("b.ts", 'import { later } from "./helper-async.ts";\nconsole.log(typeof later);\n')), "a helper's promise makes the case asynchronous");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a case that leaves work for later without an async function stays alone (an awaiting entry adds the async runtime)", () => {
  for (const src of ["queueMicrotask(() => console.log(1));\n", "setTimeout(() => console.log(1), 0);\n", "Promise.resolve(1).then(console.log);\n", "// await is not used here\nsetTimeout(f, 0);\n"]) assert.match(alone(src) ?? "shares a domain", /without an async function/, src);
  for (const src of ["await Promise.resolve(1);\nconsole.log(1);\n", "async function f() { setTimeout(g, 0); }\nf();\n", "console.log(1);\n"]) assert.equal(alone(src), null, src);
  assert.match(alone("console.log(1);\n", { helpers: "export const later = () => queueMicrotask(f);\n" }) ?? "shares a domain", /without an async function/, "a helper's job queue counts");
});

test("synchronous cases share synchronous domains only, whose entry imports each case after its marker", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "domain-plan-"));
  try {
    const c = (name, sync) => ({ name, file: path.join(dir, `${name}.ts`), src: "", optionsKey: "{}", sync });
    const ds = planDomains(engine, [c("closure-a", true), c("closure-b", true), c("closure-c", false), c("closure-d", false)], { maxSize: 48 });
    assert.equal(ds.length, 2);
    const sync = ds.find((d) => d.sync), other = ds.find((d) => !d.sync);
    assert.deepEqual(sync.cases, ["closure-a", "closure-b"]);
    assert.match(sync.id, /-s-1of1$/);
    assert.deepEqual(other.cases, ["closure-c", "closure-d"]);
    const entry = fs.readFileSync(writeDomainEntry(sync), "utf8");
    assert.doesNotMatch(entry, /await|import\(|__gateSettle/, "the entry adds nothing asynchronous to the program");
    assert.deepEqual([...entry.matchAll(/^import "\.\/(.+)";$/gm)].map((m) => m[1]), [path.basename(caseMarkPath(dir, "closure-a")), "closure-a.ts", path.basename(caseMarkPath(dir, "closure-b")), "closure-b.ts"]);
    assert.equal(fs.readFileSync(caseMarkPath(dir, "closure-a"), "utf8").split("\n").find((l) => l.startsWith("console.log")), `console.log(${JSON.stringify(`${CASE_MARK}closure-a${MARK_END}`)});`);
    assert.match(fs.readFileSync(writeDomainEntry(other), "utf8"), /await import\("\.\/closure-c\.ts"\)/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a run's output is cut into one frame per case, a throw marked inside its frame", () => {
  const out = `before\n${CASE_MARK}a${MARK_END}\n1\n2\n${CASE_MARK}b${MARK_END}\n${THREW}\n${CASE_MARK}c${MARK_END}\n`;
  const { before, frames, order } = splitFrames(out);
  assert.equal(before, "before\n");
  assert.deepEqual(order, ["a", "b", "c"]);
  assert.equal(frames.get("a"), "1\n2\n");
  assert.equal(frames.get("b"), `${THREW}\n`);
  assert.equal(frames.get("c"), "");
});

test("a frame keeps line and paragraph separators (U+2028, U+2029) as printed", () => {
  const { frames } = splitFrames(`${CASE_MARK}a${MARK_END}\nx y z\n`);
  assert.equal(frames.get("a"), "x y z\n");
});

test("an earlier run's split is reused only for the same cases and sources; cases in no part share one more part", () => {
  const hashOf = (n) => `h-${n}`;
  const d = { id: "engine-x-1of1", cases: ["a", "b", "c", "d", "e"], sync: true };
  const splits = { [d.id]: { input: domainInput(d, hashOf), parts: [["a", "b"], ["c"]] } };
  const r = applySplits([d], splits, hashOf);
  assert.equal(r.reused, 1);
  assert.deepEqual(r.domains.map((x) => x.cases), [["a", "b"], ["d", "e"]]);
  assert.ok(r.domains.every((x) => x.root === d.id && x.id.startsWith(`${d.id}-p`) && x.sync));
  assert.deepEqual(r.alone.map((x) => x.name), ["c"]);
  // A changed source, or another set of cases, plans the domain whole.
  assert.deepEqual(applySplits([d], splits, (n) => (n === "b" ? "changed" : hashOf(n))).domains.map((x) => x.cases), [d.cases]);
  assert.deepEqual(applySplits([{ ...d, cases: ["a", "b", "c", "d"] }], splits, hashOf).domains.map((x) => x.root), [d.id]);
  assert.deepEqual(applySplits([d], {}, hashOf), { domains: [{ ...d, root: d.id }], alone: [], reused: 0 });
});
