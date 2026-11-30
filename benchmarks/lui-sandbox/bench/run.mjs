// The benchmark harness: every workload drawn by every lane in every build, in headless Chromium with production React.
//
// Per lane and build, per trial, in a fresh page: mount (timed; a compiled build's module is loaded first, untimed), warm
// up, then timed steps. Each step records its synchronous commit, the commit plus forced style and layout, DOM mutations,
// and LUI and React renders. Then frame-paced steps (step to the next frame's task), the workload's DOM digest, and
// unmount: what is left behind (elements, LUI programs, React islands) and the JS heap retained after a forced GC. The
// order of the runs rotates per trial. Every lane in every build must reach the same digest per workload, or the run
// fails. Bundle bytes are each JavaScript lane built on its own (minified, gzip), and each compiled module's bytes.
//
//   node benchmarks/lui-sandbox/bench/run.mjs                        5 trials, 400 steps, 60 frames
//   node benchmarks/lui-sandbox/bench/run.mjs --quick                2 trials, 100 steps, 20 frames
//   node benchmarks/lui-sandbox/bench/run.mjs --builds js,wasm,wasm-stream --lanes lui,react --workloads hotbar --trials 8
// --builds defaults to all three; a compiled build runs the lanes it has a module for (lui). Compiled modules are built
// first when missing or stale (bench/build-wasm.mjs). Results: a table per workload on stdout, the full record in
// results/bench-<time>.json. Playwright is the environment's, as the repository's other browser benchmarks take it.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { bundle, esbuild, options, pkg, repo, workspacePackages } from "./build.mjs";
import { COMPILED_BUILDS, compilerDist, ensureCompiled, modulePath, wasmOut } from "./build-wasm.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? fallback : process.argv[at + 1];
};
const quick = process.argv.includes("--quick");
const trials = Number(arg("trials", quick ? 2 : 5));
const measure = { warmup: Number(arg("warmup", quick ? 50 : 100)), steps: Number(arg("steps", quick ? 100 : 400)), frames: Number(arg("frames", quick ? 20 : 60)) };
// Mount cycles after the measured one: the first few grow the heap as caches warm (JIT, React's internals), so a leak is
// the growth that remains over the last three.
const cycles = Number(arg("cycles", quick ? 4 : 7));
const cycleMeasure = { warmup: 10, steps: 50, frames: 0 };
const ALL_LANES = ["lui", "react", "react-hosts-lui", "lui-idle-island", "lui-active-island"];
const ALL_BUILDS = ["js", ...COMPILED_BUILDS];
/** The lanes a compiled build has a module for (src/lane.ts, COMPILED_LANES). */
const COMPILED_LANES = ["lui"];
const lanes = arg("lanes", ALL_LANES.join(",")).split(",");
const builds = arg("builds", ALL_BUILDS.join(",")).split(",");
const workloads = arg("workloads", "hotbar,chat,panels").split(",");
for (const l of lanes) if (!ALL_LANES.includes(l)) throw new Error(`bench: no lane ${l} (${ALL_LANES.join(", ")})`);
for (const b of builds) if (!ALL_BUILDS.includes(b)) throw new Error(`bench: no build ${b} (${ALL_BUILDS.join(", ")})`);
/** What runs: each requested lane in each requested build that has it. */
const configs = builds.flatMap((build) => lanes.filter((lane) => build === "js" || COMPILED_LANES.includes(lane)).map((lane) => ({ lane, build })));
if (configs.length === 0) throw new Error(`bench: none of the lanes ${lanes.join(", ")} is in the builds ${builds.join(", ")}`);
const label = ({ lane, build }) => `${lane} (${build})`;

// ---- bytes per lane and build ------------------------------------------------------------------------------------

const LANE_MODULES = {
  lui: "export { luiLane } from './lanes/lui.ts';",
  react: "export { reactLane } from './lanes/react.tsx';",
  "react-hosts-lui": "export { reactHostsLuiLane } from './lanes/react-hosts-lui.tsx';",
  "lui-idle-island": "export { idleIslandLane } from './lanes/islands.tsx';",
  "lui-active-island": "export { activeIslandLane } from './lanes/islands.tsx';",
};
const sizes = (code) => ({ min: code.length, gzip: zlib.gzipSync(code).length });
const compiled = builds.filter((b) => b !== "js");
await ensureCompiled(compiled);
const bytes = {};
for (const c of configs) {
  if (c.build === "js") {
    const r = await esbuild.build({ ...options({ stdin: LANE_MODULES[c.lane] }), write: false });
    bytes[label(c)] = sizes(r.outputFiles[0].contents);
  } else {
    bytes[label(c)] = sizes(fs.readFileSync(modulePath(c.build)));
  }
}
/** The page JavaScript a compiled build needs beside its module (not in its bundle column): the compiler's host, and for
 *  wasm-stream the DOM bridge, each bundled and minified on its own. */
const loaderBytes = {};
if (compiled.length) {
  const own = async (contents, resolveDir) => sizes((await esbuild.build({ stdin: { contents, resolveDir, loader: "js" }, bundle: true, format: "esm",
    platform: "browser", target: "es2022", minify: true, write: false, logLevel: "error", plugins: [workspacePackages] })).outputFiles[0].contents);
  loaderBytes.host = await own("export * from './backend/wasmgc/host.js';", compilerDist);
  if (compiled.includes("wasm-stream")) loaderBytes.bridge = await own("export { createDomHost } from '@scriptw/lui/dom-host';", pkg);
}

// ---- the runs ----------------------------------------------------------------------------------------------------

const script = await bundle(false);
const html = fs.readFileSync(path.join(pkg, "index.html"), "utf8");
/** A file under `dir`, or null for one that leaves it or is missing. */
const served = (dir, rest) => {
  const f = path.resolve(dir, decodeURIComponent(rest));
  return f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
};
const browser = await chromium.launch({ headless: true, args: ["--js-flags=--expose-gc"] });
const browserVersion = `Chromium ${browser.version()}`;
console.error(`browser: ${browserVersion}`);
const runs = [];
const heapNow = async (cdp) => {
  await cdp.send("HeapProfiler.collectGarbage");
  return (await cdp.send("Runtime.getHeapUsage")).usedSize;
};
try {
  for (let t = 0; t < trials; t++) {
    for (const workload of workloads) {
      const order = configs.map((_, i) => configs[(i + t) % configs.length]);
      for (const { lane, build } of order) {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(String(e)));
        page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
        await page.route("http://localhost:3801/**", (route) => {
          const url = new URL(route.request().url());
          // Cross-origin isolated (COOP + COEP), so performance.now() resolves to 5 µs rather than 100 µs.
          const headers = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" };
          if (url.pathname === "/sandbox.js") return route.fulfill({ contentType: "text/javascript", body: script, headers });
          // The compiled modules, and the host of the compiler that built them.
          const file = url.pathname.startsWith("/wasm/") ? served(wasmOut, url.pathname.slice("/wasm/".length))
            : url.pathname.startsWith("/c/") ? served(compilerDist, url.pathname.slice("/c/".length)) : undefined;
          if (file === null) return route.fulfill({ status: 404, body: "", headers });
          if (file) return route.fulfill({ contentType: file.endsWith(".wasm") ? "application/wasm" : "text/javascript", body: fs.readFileSync(file), headers });
          return route.fulfill({ contentType: "text/html", body: html, headers });
        });
        await page.goto(`http://localhost:3801/?build=${build}#harness`);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("HeapProfiler.enable");
        const isolated = await page.evaluate(() => crossOriginIsolated);
        // A compiled build's module is instantiated before the heap baseline (its own size is not the lane's growth),
        // and before the timed mount, which then runs the module's code cold as a JavaScript lane's first mount does.
        await page.evaluate((l) => window.sandbox.load(l), lane);
        const heapBefore = await heapNow(cdp);
        const mounted = await page.evaluate(([l, w]) => window.sandbox.mount(l, w), [lane, workload]);
        if (mounted.build !== build) throw new Error(`bench: the page built ${mounted.build}, not ${build}`);
        const stepped = await page.evaluate((o) => window.sandbox.steps(o), measure);
        const heapMounted = await heapNow(cdp);
        const left = await page.evaluate(() => window.sandbox.unmount());
        const after = [await heapNow(cdp)];
        for (let c = 1; c < cycles; c++) {
          await page.evaluate(([l, w]) => window.sandbox.mount(l, w), [lane, workload]);
          await page.evaluate((o) => window.sandbox.steps(o), cycleMeasure);
          await page.evaluate(() => window.sandbox.unmount());
          after.push(await heapNow(cdp));
        }
        const tail = Math.min(3, after.length - 1);
        const perCycle = tail > 0 ? (after[after.length - 1] - after[after.length - 1 - tail]) / tail / 1024 : 0;
        runs.push({ trial: t, workload, lane, build, isolated, mountMs: mounted.mountMs, ...stepped, left,
          heapKB: { mounted: (heapMounted - heapBefore) / 1024, perCycle, afterEachCycle: after.map((v) => Math.round(v / 1024)) }, errors });
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}

// ---- report --------------------------------------------------------------------------------------------------------

const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
};
const pick = (rs, f) => median(rs.map(f));
const fmt = (n, d = 3) => (Number.isFinite(n) ? n.toFixed(d) : "—");
let failed = false;
const summary = {};
for (const workload of workloads) {
  const digests = new Set(runs.filter((r) => r.workload === workload).map((r) => r.digest));
  const agree = digests.size === 1;
  if (!agree) failed = true;
  summary[workload] = { digestsAgree: agree, digests: [...digests], rows: [] };
  console.log(`\n### ${workload}${agree ? "" : `  (DIGESTS DISAGREE: ${[...digests].join(", ")})`}\n`);
  console.log("| Lane | Build | step µs (mean / median / p95) | step+layout µs (median / p95) | to next frame ms (median / p95) | mount ms | mutations/step | LUI renders/step | React renders/step | heap KB mounted / steady growth per cycle | left after unmount | bundle KB (min / gzip) |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const config of configs) {
    const { lane, build } = config;
    const rs = runs.filter((r) => r.workload === workload && r.lane === lane && r.build === build);
    if (rs.length === 0) continue;
    const row = {
      lane, build,
      digests: [...new Set(rs.map((r) => r.digest))],
      stepMs: { mean: pick(rs, (r) => r.syncMs.mean), median: pick(rs, (r) => r.syncMs.median), p95: pick(rs, (r) => r.syncMs.p95) },
      layoutMs: { median: pick(rs, (r) => r.layoutMs.median), p95: pick(rs, (r) => r.layoutMs.p95) },
      frameMs: { median: pick(rs, (r) => r.frameMs.median), p95: pick(rs, (r) => r.frameMs.p95) },
      mountMs: pick(rs, (r) => r.mountMs),
      perStep: rs[0].perStep,
      heapKB: { mounted: pick(rs, (r) => r.heapKB.mounted), perCycle: pick(rs, (r) => r.heapKB.perCycle) },
      isolated: rs.every((r) => r.isolated),
      left: rs[rs.length - 1].left,
      bytes: bytes[label(config)],
      errors: rs.flatMap((r) => r.errors),
    };
    const leftOver = rs.some((r) => r.left.elements !== 0 || r.left.luiPrograms !== 0 || r.left.reactIslands !== 0);
    if (row.errors.length || leftOver) failed = true;
    summary[workload].rows.push(row);
    const leftText = `${row.left.elements} el, ${row.left.luiPrograms} LUI, ${row.left.reactIslands} islands`;
    const us = (ms) => fmt(ms * 1000, 0);
    console.log(`| ${lane} | ${build} | ${us(row.stepMs.mean)} / ${us(row.stepMs.median)} / ${us(row.stepMs.p95)} | ${us(row.layoutMs.median)} / ${us(row.layoutMs.p95)} | ${fmt(row.frameMs.median, 2)} / ${fmt(row.frameMs.p95, 2)} | ${fmt(row.mountMs, 2)} | ${fmt(row.perStep.mutations, 1)} | ${fmt(row.perStep.luiRenders, 1)} | ${fmt(row.perStep.reactRenders, 1)} | ${fmt(row.heapKB.mounted, 0)} / ${fmt(row.heapKB.perCycle, 0)} | ${leftText} | ${fmt(row.bytes.min / 1024, 1)} / ${fmt(row.bytes.gzip / 1024, 1)} |`);
    if (!row.isolated) console.log(`\n${label(config)}: the page was not cross-origin isolated (100 µs timer resolution)`);
    if (row.errors.length) console.log(`\n${label(config)} errors: ${row.errors.slice(0, 3).join(" | ")}`);
  }
}
if (compiled.length) {
  const kb = (s) => `${fmt(s.min / 1024, 1)} / ${fmt(s.gzip / 1024, 1)} KB`;
  console.log(`\nA compiled build's bundle column is its module (raw / gzip). Beside it the page loads the compiler's host (${kb(loaderBytes.host)} minified / gzip)${loaderBytes.bridge ? ` and, for wasm-stream, the DOM bridge (${kb(loaderBytes.bridge)})` : ""}.`);
}

const git = (...a) => {
  try {
    return execFileSync("git", a, { cwd: repo, encoding: "utf8" }).trim();
  } catch {
    return null;
  }
};
const record = {
  recordedAt: new Date().toISOString(),
  head: git("rev-parse", "HEAD"),
  dirtySources: git("status", "--short", "--", "packages/lui/src", "packages/lui-react/src", "benchmarks/lui-sandbox/src") || null,
  machine: { cpu: os.cpus()[0]?.model, cores: os.cpus().length, load: os.loadavg(), node: process.version },
  browser: browserVersion,
  react: JSON.parse(fs.readFileSync(path.join(pkg, "node_modules/react/package.json"), "utf8")).version,
  compiler: { dist: path.relative(repo, compilerDist), builtAt: fs.statSync(path.join(compilerDist, "index.js")).mtime.toISOString() },
  options: { trials, ...measure, cycles, lanes, builds, workloads },
  bytes,
  loaderBytes,
  summary,
  runs,
};
fs.mkdirSync(path.join(pkg, "results"), { recursive: true });
const out = path.join(pkg, "results", `bench-${record.recordedAt.replace(/[:.]/g, "-")}.json`);
fs.writeFileSync(out, JSON.stringify(record, null, 2) + "\n");
console.log(`\nload average ${os.loadavg().map((n) => n.toFixed(1)).join(" ")} · full record: ${path.relative(process.cwd(), out)}`);
process.exit(failed ? 1 : 0);
