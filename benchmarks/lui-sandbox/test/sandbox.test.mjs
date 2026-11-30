// The sandbox's lanes and builds agree: every lane in every build draws every workload to the same DOM digest after the
// same steps, leaves nothing behind when it unmounts, and reports no error or warning. The harness's numbers mean
// nothing without this. Compiled modules are built first when missing or stale (bench/build-wasm.mjs).
//   npm --prefix benchmarks/lui-sandbox test
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { after, before, test } from "node:test";
import { bundle, pkg } from "../bench/build.mjs";
import { COMPILED_BUILDS, compilerDist, ensureCompiled, wasmOut } from "../bench/build-wasm.mjs";

// Playwright as the environment provides it, as the repository's other browser tests take it.
const { chromium } = createRequire(import.meta.url)("playwright");
const LANES = ["lui", "react", "react-hosts-lui", "lui-idle-island", "lui-active-island"];
const COMPILED_LANES = ["lui"];
const CONFIGS = [
  ...LANES.map((lane) => ({ lane, build: "js" })),
  ...COMPILED_BUILDS.flatMap((build) => COMPILED_LANES.map((lane) => ({ lane, build }))),
];
const WORKLOADS = ["hotbar", "chat", "panels"];
let browser;
let script;
const html = fs.readFileSync(path.join(pkg, "index.html"), "utf8");

before(async () => {
  await ensureCompiled(COMPILED_BUILDS);
  script = await bundle(false);
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
});

const served = (dir, rest) => {
  const f = path.resolve(dir, decodeURIComponent(rest));
  return f.startsWith(dir + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
};

async function run({ lane, build }, workload) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`); });
  await page.route("http://localhost:3801/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/sandbox.js") return route.fulfill({ contentType: "text/javascript", body: script });
    const file = url.pathname.startsWith("/wasm/") ? served(wasmOut, url.pathname.slice("/wasm/".length))
      : url.pathname.startsWith("/c/") ? served(compilerDist, url.pathname.slice("/c/".length)) : undefined;
    if (file === null) return route.fulfill({ status: 404, body: "" });
    if (file) return route.fulfill({ contentType: file.endsWith(".wasm") ? "application/wasm" : "text/javascript", body: fs.readFileSync(file) });
    return route.fulfill({ contentType: "text/html", body: html });
  });
  try {
    await page.goto(`http://localhost:3801/?build=${build}#harness`);
    const mounted = await page.evaluate(([l, w]) => window.sandbox.mount(l, w), [lane, workload]);
    assert.equal(mounted.build, build, "the page ran another build");
    const { digest } = await page.evaluate(() => window.sandbox.steps({ warmup: 20, steps: 40, frames: 2 }));
    const left = await page.evaluate(() => window.sandbox.unmount());
    return { digest, left, errors };
  } finally {
    await page.close();
  }
}

for (const workload of WORKLOADS) {
  test(`${workload}: every lane in every build draws the same DOM, cleans up and reports nothing`, async () => {
    const results = {};
    for (const config of CONFIGS) results[`${config.lane} (${config.build})`] = await run(config, workload);
    for (const [name, r] of Object.entries(results)) {
      assert.deepEqual(r.errors, [], `${name} reported errors`);
      assert.deepEqual(r.left, { elements: 0, luiPrograms: 0, reactIslands: 0 }, `${name} left something behind`);
    }
    const digests = Object.fromEntries(Object.entries(results).map(([name, r]) => [name, r.digest]));
    assert.equal(new Set(Object.values(digests)).size, 1, `digests differ: ${JSON.stringify(digests)}`);
  });
}
