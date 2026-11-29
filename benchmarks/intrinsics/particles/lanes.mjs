// The particles app's kernel lanes: kernel.ts, the same work with the per-frame update as a kernel (scriptw/kernel).
// - `js kernel`: node kernel.ts (the body as plain JavaScript; it must print main.ts's lines);
// - `wasmgc kernel (cpu lane)`: kernel.ts compiled to WasmGC with no kernel host (the CPU lane; it must match);
// - the GPU lanes, reported separately (`separate`), never in the main table: the same build with its WGSL sidecars in
//   headless Chromium on WebGPU. `gpu` runs every frame on the GPU (results copied back each frame); `gpu verify`
//   also runs the CPU reference each frame and records the f32 error the relaxed class allows. The GPU lane's
//   checksums differ from the CPU's by construction (precision "relaxed": f32 arithmetic, WGSL's rounding).
// In a container without a GPU the adapter is a CPU Vulkan implementation (SwiftShader): its times are not GPU
// timings, and the receipt names the adapter.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export default async function ({ repo, dir }) {
  const lanes = {};
  const file = path.join(dir, "kernel.ts");
  const js = spawnSync(process.execPath, [file], { encoding: "utf8" });
  lanes["js kernel"] = js.status === 0 ? { stdout: js.stdout } : { error: js.stderr.slice(0, 300) };
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "particles-kernel-"));
  const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
  const outPath = path.join(work, "kernel.wasm");
  const t = performance.now();
  const r = await compile(file, { outputKind: "wasmgc", outDir: work, outPath, release: true });
  if (!r.ok) return { ...lanes, "wasmgc kernel (cpu lane)": { error: r.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ").slice(0, 400) } };
  const compileMs = performance.now() - t;
  const hostJs = pathToFileURL(path.join(repo, "packages/compiler/dist/backend/wasmgc/host.js")).href;
  const runner = path.join(work, "run.mjs");
  fs.writeFileSync(runner, `import { instantiateWasmGc } from ${JSON.stringify(hostJs)};
import { readFileSync } from "node:fs"; import { format } from "node:util";
const m = await instantiateWasmGc(readFileSync(process.argv[2]), { log: (...v) => process.stdout.write(format(...v) + "\\n"), error: (...v) => process.stderr.write(format(...v) + "\\n") });
await m.main();
`);
  const cpu = spawnSync(process.execPath, ["--experimental-wasm-rab-integration", runner, outPath], { encoding: "utf8", maxBuffer: 1 << 26 });
  const bytes = fs.statSync(outPath).size;
  const sidecars = { wgsl: fs.statSync(path.join(work, "kernel.kernels.wgsl")).size, json: fs.statSync(path.join(work, "kernel.kernels.json")).size };
  lanes["wasmgc kernel (cpu lane)"] = cpu.status === 0 ? { stdout: cpu.stdout, bytes, compileMs, note: "the kernel compiled as the CPU lane (no kernel host)" } : { error: cpu.stderr.slice(0, 300) };
  let playwright = true;
  try { createRequire(path.join(repo, "tests/wgsl-kernels/chromium.mjs")).resolve("playwright"); } catch { playwright = false; }
  if (!playwright) { lanes["gpu"] = { separate: true, error: "playwright is not resolvable" }; return lanes; }
  const { runInChromium } = await import(pathToFileURL(path.join(repo, "tests/wgsl-kernels/chromium.mjs")).href);
  const manifest = JSON.parse(fs.readFileSync(path.join(work, "kernel.kernels.json"), "utf8"));
  const k = manifest.kernels[0];
  for (const verify of [false, true]) {
    const g = await runInChromium({ dir: work, stem: "kernel", dist: path.join(repo, "packages/compiler/dist"), kernels: "gpu", verify });
    const name = verify ? "gpu verify" : "gpu";
    if (g.error) { lanes[name] = { separate: true, error: g.error.slice(0, 400) }; continue; }
    const runs = g.reports.filter((x) => x.lane === (verify ? "verify" : "gpu"));
    const max = (key) => Math.max(0, ...runs.map((x) => x[key] ?? 0));
    lanes[name] = {
      separate: true, stdout: g.stdout, bytes, sidecars,
      gpu: {
        precision: k.precision, tolerance: k.tolerance, runs: runs.length, cpuRuns: g.reports.filter((x) => x.lane === "cpu").length,
        gpuMsTotal: Number(runs.reduce((s, x) => s + (x.gpuMs ?? 0), 0).toFixed(1)), bytesPerRun: runs[0] ? runs[0].bytesIn + runs[0].bytesOut : 0,
        ...(verify ? { maxUlps: max("maxUlps"), maxAbs: max("maxAbs"), overTolerance: runs.reduce((s, x) => s + (x.overTolerance ?? 0), 0), compared: runs.reduce((s, x) => s + (x.compared ?? 0), 0) } : {}),
        adapter: g.adapter, chromium: g.chromium,
      },
      note: verify ? "each frame runs on the GPU and as the CPU reference; the CPU's results are kept, so the lines match" : "each frame runs on the GPU only; f32 results differ from the CPU's within the relaxed class",
    };
  }
  fs.rmSync(work, { recursive: true, force: true });
  return lanes;
}
