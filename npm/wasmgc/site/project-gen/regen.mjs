#!/usr/bin/env node
// Reruns the project-gen walkthrough's commands for real and writes what they printed and produced, condensed, into
// walkthrough.json, which the site's build renders (src/walkthrough.mjs). The site build does not run these: it needs
// Chrome. Rerun after a change to legacy/ or to the compiler, and commit the JSON.
//
//   node npm/wasmgc/site/project-gen/regen.mjs
//
// The commands, each in a scratch copy of legacy/ (the program the page shows), through this repository's CLI
// (npm/wasmgc/bin/cli.mjs, as `npx scriptw` runs it):
//   1. scriptw project-gen main.js --native-any --migrate assume --apply overlay --report write
//   2. scriptw migrate main.js --browser --native-any --level assume --measure      (the rules alone, without a run)
//   3. scriptw build main.js --browser --release --native-any                       (as written)
//      scriptw build main.js --browser --release --native-any --profile .scriptw/gen (the typed copies)
//   4. scriptw run on both modules, against `node main.js`
// and TypeScript's own check, the repository's typescript (tsc --strict), on the program before and after (after: the
// copies project-gen kept in place of their modules; a module whose copy it withheld is shown and checked as written).
//
// Staleness: the JSON records the scriptw version and a hash of legacy/ (no commit id: the page is public, the commits
// are not); build.mjs warns when either no longer matches.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import http from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { changedLineCount } from "../src/line-diff.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../../..");
const legacy = path.join(here, "legacy");
const cli = path.join(repo, "npm/wasmgc/bin/cli.mjs");
const scriptwVersion = JSON.parse(fs.readFileSync(path.join(repo, "npm/wasmgc/package.json"), "utf8")).version;

/** The program's files, in the order the page shows them, and the hash the page's staleness check compares. */
export const MODULES = ["main.js", "orders.js", "catalogue.js", "events.js", "registry.js", "util.js"];
export function inputsHash(dir = legacy) {
  const h = createHash("sha256");
  for (const f of [...MODULES, "package.json"]) h.update(`${f}\0${fs.readFileSync(path.join(dir, f), "utf8")}\0`);
  return h.digest("hex").slice(0, 16);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await regen();

/** The program's run, timed in the installed Chrome, headless, served with the site's headers (cross-origin isolated, so
 * the page's timer is precise): its top level from its first statement to its last, for the JavaScript bundle (esbuild,
 * minified, as the site bundles an example) and for each module (`main()`, after it is compiled and instantiated, which
 * is timed apart). A fresh page each run; rounds alternate the three, so a busy machine slows each alike. */
async function timeInChrome(desk, work, plainWasm, typedWasm, rounds = 9) {
  const site = path.resolve(here, "..");
  const require = createRequire(path.join(site, "package.json"));
  const esbuild = require("esbuild");
  const root = path.join(work, "bench");
  fs.mkdirSync(root, { recursive: true });
  esbuild.buildSync({ entryPoints: [path.join(desk, "main.js")], bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, logLevel: "error",
    banner: { js: "globalThis.__runStart = performance.now();" }, footer: { js: "globalThis.__runEnd = performance.now();" }, outfile: path.join(root, "desk.js") });
  esbuild.buildSync({ entryPoints: [path.join(repo, "packages/compiler/dist/backend/wasmgc/host.js")], bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, logLevel: "error", outfile: path.join(root, "host.js") });
  fs.copyFileSync(plainWasm, path.join(root, "plain.wasm"));
  fs.copyFileSync(typedWasm, path.join(root, "typed.wasm"));
  const page = `<!doctype html><meta charset="utf-8"><script type="module">
const v = new URLSearchParams(location.search).get("v");
globalThis.__done = (async () => {
  if (v === "js") { await import("./desk.js?" + Math.random()); return { run: __runEnd - __runStart }; }
  const { instantiateWasmGc } = await import("./host.js");
  const bytes = new Uint8Array(await (await fetch("./" + v + ".wasm")).arrayBuffer());
  const t0 = performance.now(), mod = await instantiateWasmGc(bytes, {}), t1 = performance.now();
  await mod.main();
  return { run: performance.now() - t1, instantiate: t1 - t0 };
})();
</script>`;
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".wasm": "application/wasm" };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, "http://x").pathname).slice(1) || "index.html";
    const file = path.join(root, name);
    const headers = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cache-Control": "no-store" };
    if (name === "index.html") { res.writeHead(200, { ...headers, "Content-Type": TYPES[".html"] }).end(page); return; }
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404, headers).end(); return; }
    res.writeHead(200, { ...headers, "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const { ChromePage } = await import(path.join(repo, "packages/compiler/dist/profile/chrome.js"));
  const chrome = await ChromePage.launch({});
  const runs = { js: [], plain: [], typed: [] }, instantiate = { plain: [], typed: [] };
  try {
    for (let r = 0; r < rounds; r++) for (const v of ["js", "plain", "typed"]) {
      await chrome.goto(`http://127.0.0.1:${server.address().port}/?v=${v}`);
      const t = await chrome.evaluate("globalThis.__done", 120000);
      runs[v].push(t.run);
      if (t.instantiate !== undefined) instantiate[v].push(t.instantiate);
    }
  } finally { await chrome.close(); server.close(); }
  const stats = (xs) => { const s = [...xs].sort((a, b) => a - b); return { min: +s[0].toFixed(2), median: +s[s.length >> 1].toFixed(2) }; };
  return { rounds, browser: chrome.browser.version ?? "unknown", load: os.loadavg().map((x) => +x.toFixed(2)),
    run: { js: stats(runs.js), plain: stats(runs.plain), typed: stats(runs.typed) },
    instantiate: { plain: stats(instantiate.plain), typed: stats(instantiate.typed) } };
}

async function regen() {
  const tsc = createRequire(path.join(repo, "package.json")).resolve("typescript/bin/tsc");
  const tscVersion = JSON.parse(fs.readFileSync(path.join(path.dirname(tsc), "../package.json"), "utf8")).version;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-walkthrough-"));
  const desk = path.join(work, "desk");
  fs.cpSync(legacy, desk, { recursive: true, filter: (f) => !f.includes(`${path.sep}.scriptw`) });
  /** A path the commands print, as the reader would see it from the program's directory. */
  const real = fs.realpathSync(desk);
  const local = (text) => [real, desk].reduce((t, d) => t.split(d + path.sep).join("").split(d).join("."), text).replace(/(?:\.\.\/)+\S*?scriptw-walkthrough-[^/]+\/desk\//g, "");
  const run = (args, cwd = desk) => {
    const t0 = performance.now();
    const r = spawnSync(process.execPath, args, { cwd, encoding: "utf8", env: { ...process.env, CI: "1" }, maxBuffer: 64 << 20 });
    return { status: r.status, out: local(`${r.stdout ?? ""}${r.stderr ?? ""}`), ms: Math.round(performance.now() - t0) };
  };
  const scriptw = (...args) => {
    const r = run([cli, ...args]);
    if (r.status !== 0 && args[0] !== "run") throw new Error(`scriptw ${args.join(" ")} failed (${r.status}):\n${r.out}`);
    return r;
  };
  const lines = (text, keep) => text.split("\n").map((l) => l.trimEnd()).filter((l) => l && keep.test(l));
  console.log(`walkthrough: running in ${work}`);

  // 1. project-gen: the run, and the migration assistant over what it saw.
  const pg = scriptw("project-gen", "main.js", "--native-any", "--migrate", "assume", "--apply", "overlay", "--report", "write");
  const gen = path.join(desk, ".scriptw/gen");
  const report = JSON.parse(fs.readFileSync(path.join(gen, "report.json"), "utf8"));
  const assistant = JSON.parse(fs.readFileSync(path.join(gen, "assistant.json"), "utf8"));
  const profile = JSON.parse(fs.readFileSync(path.join(gen, "profile.json"), "utf8"));

  // 2. migrate: the rules alone, over the JavaScript as written.
  const mg = scriptw("migrate", "main.js", "--browser", "--native-any", "--level", "assume", "--measure");

  // 3. The builds: as written, and with the typed copies.
  const plainOut = path.join(work, "plain/app.wasm"), typedOut = path.join(work, "typed/app.wasm");
  const plain = scriptw("build", "main.js", "--browser", "--release", "--native-any", "-o", plainOut);
  const typed = scriptw("build", "main.js", "--browser", "--release", "--native-any", "--profile", ".scriptw/gen", "-o", typedOut);
  const size = (f) => { const b = fs.readFileSync(f); return { bytes: b.length, gz: zlib.gzipSync(b, { level: 9 }).length }; };

  // 4. Both modules run, against Node running the JavaScript.
  const node = run(["main.js"]);
  const runPlain = scriptw("run", plainOut), runTyped = scriptw("run", typedOut);

  // 5. Timed in headless Chrome: the JavaScript (the program bundled as the site bundles an example) and both modules.
  const timing = await timeInChrome(desk, work, plainOut, typedOut);

  // The copies the assistant kept, which it wrote to .scriptw/gen/src. One it withheld (its edits did not lower the
  // program's dynamic sites: docs/profile-pipeline.md, "Migration assistant", step 8) was not written, and its module is
  // built as written: the report's reason is the whole set's when every copy was withheld, else that the copies of the
  // modules that lowered their own sites were kept and this one's did not.
  const keptCopies = assistant.copies.filter((c) => !c.withheld);
  const withheldWhy = assistant.withheld?.reason ??
    `project-gen kept the copies of the ${keptCopies.length} of ${assistant.copies.length} modules that lowered their own dynamic sites, and this module's copy did not`;
  const withheld = assistant.copies.filter((c) => c.withheld).map((c) => ({ file: c.file, why: withheldWhy }));

  // TypeScript's own verdict, strict: the JavaScript (checkJs), and the program as the typed build reads it, the kept
  // copies in place of their modules (a module whose copy was withheld stays as written, checked as JavaScript).
  const flags = ["--noEmit", "--strict", "--target", "es2022", "--module", "esnext", "--moduleResolution", "bundler", "--lib", "es2022,dom"];
  const check = (args, cwd) => {
    const r = run([tsc, ...flags, ...args], cwd);
    const errors = [...r.out.matchAll(/^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/gm)].map((m) => ({ file: path.basename(m[1]), line: Number(m[2]), code: m[3], message: m[4] }));
    const byCode = {};
    for (const e of errors) byCode[e.code] = (byCode[e.code] ?? 0) + 1;
    return { total: errors.length, byCode, byFile: Object.fromEntries(MODULES.map((f) => [f, errors.filter((e) => e.file.replace(/\.ts$/, ".js") === f).length])), examples: Object.fromEntries(Object.keys(byCode).map((c) => [c, errors.find((e) => e.code === c).message])) };
  };
  const tscBefore = check(["--allowJs", "--checkJs", "main.js"], desk);
  const typedDesk = path.join(work, "typed-desk");
  fs.cpSync(desk, typedDesk, { recursive: true, filter: (f) => !f.includes(`${path.sep}.scriptw`) });
  for (const c of keptCopies) {
    fs.copyFileSync(path.join(gen, "src", c.as), path.join(typedDesk, c.as));
    fs.rmSync(path.join(typedDesk, c.file));
  }
  const asWritten = MODULES.filter((f) => !keptCopies.some((c) => c.file === f));
  const typedEntry = keptCopies.find((c) => c.file === "main.js")?.as ?? "main.js";
  const tscAfter = check([...(asWritten.length ? ["--allowJs", "--checkJs"] : []), typedEntry], typedDesk);

  // The files, before and after.
  const copies = new Map(keptCopies.map((c) => [c.file, c]));
  const leftOut = new Map([...assistant.copiesLeftOut, ...withheld].map((c) => [c.file, c.why]));
  const files = MODULES.map((name) => {
    const before = fs.readFileSync(path.join(legacy, name), "utf8");
    const c = copies.get(name);
    if (!c) return { name, before, after: before, as: name, status: withheld.some((w) => w.file === name) ? "withheld" : "unchanged", why: leftOut.get(name) ?? "the run typed nothing in it" };
    const after = fs.readFileSync(path.join(gen, "src", path.basename(c.as)), "utf8");
    const rules = {};
    for (const k of c.kept) rules[k.rule] = (rules[k.rule] ?? 0) + 1;
    for (const r of c.rewrites ?? []) rules[r.rule] = (rules[r.rule] ?? 0) + 1;
    return { name, as: path.basename(c.as), status: "copied", before, after, kept: c.kept.length, dropped: c.dropped.length, rules,
      classes: (c.classes ?? []).map((k) => ({ name: k.name, base: k.base ?? null, methods: k.methods.length, fields: k.fields.length })),
      changedLines: changedLineCount(before, after) };
  });

  // What the run saw at the parameters: per function, each parameter's kinds.
  const KIND = { int32: "number", number: "number", string: "string", boolean: "boolean", undefined: "undefined", null: "null", object: "object", array: "array", function: "function", instance: "Error", emptyList: "array", numbers: "number[]" };
  const label = (s) => {
    const text = fs.readFileSync(path.join(legacy, s.file), "utf8");
    const m = /([\w$]+)\.prototype\.([\w$]+)\s*=\s*$/.exec(text.slice(Math.max(0, s.start - 120), s.start));
    return m ? `${m[1]}.${m[2]}` : s.fn === "<anonymous>" ? null : s.fn;
  };
  const params = new Map();
  for (const s of profile.sites) {
    if (s.kind !== "param" || !s.param || s.param.startsWith("%")) continue;
    const fn = label(s);
    if (!fn) continue;
    const key = `${s.file}|${fn}|${s.start}`;
    // An object the run saw made by one class (or one of two) is shown as that class.
    const kinds = [...new Set((s.type ? [s.type] : s.kinds).flatMap((k) => (k === "object" || k === "instance") && s.classes ? s.classes.map((c) => c.name) : [KIND[k] ?? k]))];
    params.set(key, [...(params.get(key) ?? []), { index: s.index, name: s.param, kinds }]);
  }
  // One row per function (two functions of one name, two rows).
  const observed = [...params].map(([key, ps]) => { const [file, fn] = key.split("|"); return { file, fn, params: ps.sort((a, b) => a.index - b.index).map(({ name, kinds }) => ({ name, kinds })) }; });
  // (Member sites, the receivers a build's guards read, are not where a type is written.)
  const decided = profile.sites.filter((s) => s.kind !== "member");
  const counts = { sites: decided.length, typed: decided.filter((s) => s.type).length, polymorphic: decided.filter((s) => s.kinds).length, classSites: decided.filter((s) => s.classes).length };

  const data = {
    schema: "scriptw-walkthrough/1",
    scriptw: scriptwVersion,
    inputs: inputsHash(),
    generated: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
    node: process.version,
    browser: report.exploration.browser,
    files,
    observed,
    steps: [
      { id: "project-gen", command: "npx scriptw project-gen main.js --native-any --migrate assume --apply overlay --report write", ms: pg.ms,
        lines: lines(pg.out, /^(project-gen|explore):/).filter((l) => !/^project-gen: 0 typed edits kept, 0 dropped/.test(l)).map((l) => l.replace(/^explore: \/.*\/([^/]+?) \((.*)\)$/, "explore: $1 ($2)").replace(/; wrote .*$/, "")) },
      { id: "migrate", command: "npx scriptw migrate main.js --browser --native-any --level assume --measure", ms: mg.ms,
        lines: lines(mg.out, /^(\S+\.js:\d+\s+\[|.*edits? kept|compiler:)/).map((l) => l.replace(/\s+/g, " ")) },
      { id: "build", command: "npx scriptw build main.js --browser --release --native-any", ms: plain.ms, lines: lines(plain.out, /^scriptw:/).map((l) => l.replace(/wrote \S+/, "wrote app.wasm")) },
      { id: "build-profile", command: "npx scriptw build main.js --browser --release --native-any --profile .scriptw/gen", ms: typed.ms, lines: lines(typed.out, /^scriptw:/).map((l) => l.replace(/wrote \S+/, "wrote app.wasm")) },
    ],
    run: { report: { sitesRecorded: report.exploration.sites, functions: report.exploration.functions, reached: report.exploration.reached, stopped: report.exploration.stopped, ms: report.ms }, ...counts },
    migrate: {
      copies: keptCopies.length, leftOut: assistant.copiesLeftOut, withheld, kept: keptCopies.reduce((a, c) => a + c.kept.length, 0),
      classes: keptCopies.reduce((a, c) => a + (c.classes?.length ?? 0), 0), assumptions: assistant.edits.assumptions,
      dynamicSites: { before: assistant.measure.before.dynamicSites, after: assistant.measure.after.dynamicSites },
      rules: { edits: (mg.out.match(/^\S+\.js:\d+\s+\[/gm) ?? []).length, dynamicSites: /dynamic sites (\d+) -> (\d+)/.exec(mg.out)?.slice(1).map(Number) ?? null },
    },
    tsc: { version: tscVersion, before: tscBefore, after: tscAfter },
    timing,
    build: { js: size(path.join(work, "bench", "desk.js")), plain: size(plainOut), typed: size(typedOut),
      sameOutput: { plain: runPlain.out === node.out, typed: runTyped.out === node.out }, output: node.out.trimEnd().split("\n") },
  };
  const outFile = path.join(here, "walkthrough.json");
  fs.writeFileSync(outFile, JSON.stringify(data, null, 1) + "\n");
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`walkthrough: ${path.relative(process.cwd(), outFile)}: ${counts.typed}/${counts.sites} sites one kind, ${data.migrate.copies} copies${withheld.length ? ` (${withheld.length} withheld)` : ""}, tsc ${tscBefore.total} -> ${tscAfter.total}, ` +
    `wasm ${data.build.plain.gz} -> ${data.build.typed.gz} bytes gz, same output ${data.build.sameOutput.plain && data.build.sameOutput.typed}`);
}
