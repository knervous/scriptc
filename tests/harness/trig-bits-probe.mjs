// Compiled Math.sin / Math.cos / Math.tan bits against the running Node's and a Chromium page's. The inputs are a seeded
// sweep of [-1e3, 1e3], the scene benchmarks' half angles (i * 0.005), and edge values (±0, a subnormal, ±Infinity,
// NaN, multiples of π/2 and their neighbours). The probe prints each engine's identity, then per function, for each pair
// (compiled–Node, compiled–page, Node–page), how many inputs differ, the largest difference in ulps and the first inputs
// that differ.
//
// A probe, not a gate fixture: the reference bits depend on the engine and its version, per function. Node 24's V8 uses
// fdlibm, which is the compiled kernel's; Node 26.7 and Chromium 158 answer some arguments differently.
//
//   node tests/harness/trig-bits-probe.mjs [--n 200000] [--examples 3]     (Playwright through NODE_PATH)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i < 0 ? dflt : args[i + 1]; };
const n = Number(opt("n", "200000")), examples = Number(opt("examples", "3"));

// The inputs, as one function body every engine runs the same way (an xorshift32 sweep, the half angles, the edges).
const INPUTS = `
  const out = [];
  let s = 0x9e3779b9 | 0;
  for (let i = 0; i < N; i++) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    out.push(((s >>> 0) / 4294967296 * 2 - 1) * 1000);
  }
  for (let i = 0; i < 20000; i++) out.push(i * 0.01 * 0.5);
  const bits = new Float64Array(1), words = new Uint32Array(bits.buffer);
  const next = (x, d) => { bits[0] = x; const lo = words[0], hi = words[1]; if (d > 0) { words[0] = (lo + 1) >>> 0; if (words[0] === 0) words[1] = hi + 1; } else { words[0] = (lo - 1) >>> 0; if (lo === 0) words[1] = hi - 1; } return bits[0]; };
  for (let k = -64; k <= 64; k++) { const x = k * Math.PI / 2; out.push(x, next(x, 1), next(x, -1)); }
  out.push(0, -0, 5e-324, -5e-324, Infinity, -Infinity, NaN, 1e300, -1e300);
`;
const hexOf = `const bitsH = new Float64Array(1), wordsH = new Uint32Array(bitsH.buffer);
  const hex = (x) => { bitsH[0] = x; return wordsH[1].toString(16).padStart(8, "0") + wordsH[0].toString(16).padStart(8, "0"); };`;
const sweep = (fns) => new Function("N", `${INPUTS}\n${hexOf}\nreturn out.map((x) => [hex(x), ${fns.map((f) => `hex(Math.${f}(x))`).join(", ")}].join(" ")).join("\\n");`);
const FNS = ["sin", "cos", "tan"];

// Compiled: the same body as a TypeScript program printing one line per input.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trig-bits-"));
try {
  const program = `const N = ${n};\n${INPUTS.replace("const out = [];", "const out: number[] = [];").replace("const next = (x, d) =>", "const next = (x: number, d: number): number =>")}
${hexOf.replace("const hex = (x) =>", "const hex = (x: number): string =>")}
const lines: string[] = [];
for (const x of out) lines.push([hex(x), ${FNS.map((f) => `hex(Math.${f}(x))`).join(", ")}].join(" "));
console.log(lines.join("\\n"));
`;
  fs.writeFileSync(path.join(dir, "trig.ts"), program);
  const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
  const r = await compile(path.join(dir, "trig.ts"), { outputKind: "wasmgc", outDir: dir, outPath: path.join(dir, "trig.wasm"), browser: true, dynModel: "native", release: true });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
  const run = spawnSync(process.execPath, [path.join(repo, "tests/wasmgc-browser/run-wasm.mjs"), path.join(dir, "trig.wasm")], { encoding: "utf8", maxBuffer: 1 << 30 });
  if (run.status !== 0) throw new Error(`the compiled program failed: ${run.stderr.slice(0, 400)}`);
  const compiled = run.stdout.trim().split("\n");
  const node = sweep(FNS)(n).split("\n");
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu"] });
  let page, ua;
  try {
    const p = await browser.newPage();
    ua = await p.evaluate(() => navigator.userAgent);
    page = (await p.evaluate(([body, count]) => new Function("N", body)(count), [`${INPUTS}\n${hexOf}\nreturn out.map((x) => [hex(x), ${FNS.map((f) => `hex(Math.${f}(x))`).join(", ")}].join(" ")).join("\\n");`, n])).split("\n");
  } finally { await Promise.race([browser.close(), new Promise((res) => setTimeout(res, 5000))]); }
  console.log(`inputs ${compiled.length} (${n} swept, 20000 half angles, edges)`);
  console.log(`node ${process.version} (V8 ${process.versions.v8}); page ${ua}`);
  if (compiled.length !== node.length || node.length !== page.length) throw new Error(`line counts differ: compiled ${compiled.length}, node ${node.length}, page ${page.length}`);
  const word = (h) => BigInt("0x" + h);
  const ulps = (a, b) => { const x = word(a), y = word(b); const signed = (v) => (v >> 63n ? -(v & 0x7fffffffffffffffn) : v); const d = signed(x) - signed(y); return d < 0n ? -d : d; };
  for (const [fi, f] of FNS.entries()) {
    for (const [label, A, B] of [["compiled-node", compiled, node], ["compiled-page", compiled, page], ["node-page", node, page]]) {
      let count = 0, max = 0n, nanPayloads = 0;
      const first = [];
      for (let i = 0; i < A.length; i++) {
        const a = A[i].split(" "), b = B[i].split(" ");
        if (a[0] !== b[0]) throw new Error(`input ${i} differs between engines: ${a[0]} ${b[0]}`);
        if (a[fi + 1] === b[fi + 1]) continue;
        // Two NaNs with different bits (the sign or payload an engine leaves): the same value to JavaScript.
        const isNaNBits = (h) => (word(h) & 0x7ff0000000000000n) === 0x7ff0000000000000n && (word(h) & 0xfffffffffffffn) !== 0n;
        if (isNaNBits(a[fi + 1]) && isNaNBits(b[fi + 1])) { nanPayloads++; continue; }
        count++;
        const u = ulps(a[fi + 1], b[fi + 1]);
        if (u > max) max = u;
        if (first.length < examples) first.push(`x=${a[0]}: ${a[fi + 1]} vs ${b[fi + 1]}`);
      }
      console.log(`${f} ${label}: ${count} differ (${(100 * count / A.length).toFixed(3)}%), max ${max} ulp${nanPayloads ? `, ${nanPayloads} NaN with other bits` : ""}${first.length ? "; " + first.join("; ") : ""}`);
    }
  }
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
process.exit(0);
