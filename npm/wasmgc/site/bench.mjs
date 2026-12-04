#!/usr/bin/env node
// The demo site's per-operation benchmark: each UI example's toolbar (its [data-op] buttons), in JavaScript and in
// WebAssembly, timed by the page itself (click to the next painted frame: the shell's ops, read through
// scriptwSite.snapshot()). Rounds alternate the modes, so a busy machine slows both alike; the machine's load average is
// recorded with the results.
//
//   node npm/wasmgc/site/bench.mjs [--base http://localhost:4810] [--examples react,preact] [--modes js,wasm]
//                                  [--rounds 5] [--out results.json] [--label name]
//
// Several builds (a profiled one served from another port) compare with --base given once per build:
//   --base js+wasm=http://localhost:4810 --base wasm=profiled@http://localhost:4811
// Playwright comes from the project (playwright or playwright-core) or SCRIPTW_PLAYWRIGHT; it drives the installed Chrome.
import fs from "node:fs";
import os from "node:os";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const all = (name) => args.flatMap((a, i) => (a === `--${name}` ? [args[i + 1]] : []));
const examples = opt("examples", "vanilla,solid,preact,react,vue,lui").split(",");
const rounds = Number(opt("rounds", "5"));
const SEQUENCE = ["create", "update", "swap", "clear", "create-many", "clear", "create", "append", "update", "clear"];

// Lanes: [label, mode, base]. `--base <url>` is every mode at that origin; `--base <modes>=<label>@<url>` names a lane.
const lanes = [];
for (const spec of all("base").length ? all("base") : ["http://localhost:4810"]) {
  const m = /^([\w+,-]+)=(?:([\w.-]+)@)?(.+)$/.exec(spec);
  const modes = m ? m[1].split(/[+,]/) : opt("modes", "js,wasm").split(",");
  const base = m ? m[3] : spec;
  for (const mode of modes) lanes.push({ label: m?.[2] ? `${mode}:${m[2]}` : mode, mode, base });
}

async function chromium() {
  for (const spec of [process.env.SCRIPTW_PLAYWRIGHT, "playwright-core", "playwright"].filter(Boolean)) {
    try { const mod = await import(spec); return mod.chromium ?? mod.default.chromium; } catch {}
  }
  throw new Error("bench.mjs drives Chrome through Playwright: install playwright-core, or set SCRIPTW_PLAYWRIGHT to its module path");
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
const browser = await (await chromium()).launch({ headless: true, channel: process.env.SCRIPTW_BROWSER_CHANNEL ?? "chrome" });
const results = {};
try {
  for (const id of examples) {
    results[id] = {};
    for (let r = 0; r < rounds; r++) {
      for (const lane of r % 2 ? [...lanes].reverse() : lanes) {
        const page = await browser.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(`${lane.base}/examples/${id}/?mode=${lane.mode}`, { waitUntil: "load" });
        await page.waitForFunction(() => { const s = globalThis.scriptwSite?.snapshot(); return s && (s.load || s.failed); }, null, { timeout: 60000 });
        const failed = await page.evaluate(() => globalThis.scriptwSite.snapshot().failed);
        if (failed) { console.error(`${id} ${lane.label}: ${failed}`); await page.close(); continue; }
        try {
          for (const op of SEQUENCE) {
            const before = await page.evaluate(() => JSON.stringify(globalThis.scriptwSite.snapshot().ops));
            // The toolbar names an operation by data-op, or by data-id inside .ops (LUI's closed attribute set).
            await page.click(`[data-op="${op}"], .ops [data-id="${op}"]`, { timeout: 10000 });
            await page.waitForFunction((b) => JSON.stringify(globalThis.scriptwSite.snapshot().ops) !== b, before, { timeout: 60000 });
          }
        } catch (e) { console.error(`${id} ${lane.label}: ${String(e.message).split("\n")[0]}`); await page.close(); continue; }
        const ops = await page.evaluate(() => globalThis.scriptwSite.snapshot().ops);
        const lane_ = (results[id][lane.label] ??= {});
        for (const [name, list] of Object.entries(ops)) (lane_[name] ??= []).push(...list);
        if (errors.length) console.error(`${id} ${lane.label}: ${errors[0]}`);
        await page.close();
      }
    }
  }
} finally { await browser.close(); }

const load = os.loadavg().map((x) => x.toFixed(2)).join(" ");
const labels = lanes.map((l) => l.label);
for (const [id, byLane] of Object.entries(results)) {
  const names = [...new Set(Object.values(byLane).flatMap((o) => Object.keys(o)))];
  console.log(`\n${id}  (median ms, click to painted frame; ratio to ${labels[0]})`);
  console.log(`  ${"operation".padEnd(24)}${labels.map((l) => l.padStart(16)).join("")}`);
  for (const name of names) {
    const meds = labels.map((l) => median(byLane[l]?.[name] ?? []));
    console.log(`  ${name.padEnd(24)}${meds.map((v, i) => `${v.toFixed(1)}${i ? ` (${(v / meds[0]).toFixed(2)}x)` : ""}`.padStart(16)).join("")}`);
  }
}
console.log(`\nload average ${load}`);
if (opt("out")) fs.writeFileSync(opt("out"), JSON.stringify({ label: opt("label") ?? null, at: new Date().toISOString(), load: os.loadavg(), rounds, lanes, results }, null, 1) + "\n");
