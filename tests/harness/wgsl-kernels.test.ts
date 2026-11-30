// The kernel lane (docs/intrinsics.md, "kernel"): the fixtures in tests/wgsl-kernels run as their JavaScript bodies
// under Node, compiled to WasmGC with every kernel on the CPU (no kernel host), and compiled with their WGSL sidecars
// on WebGPU in headless Chromium, both running on the GPU and verifying each run against the CPU reference.
// - exact kernels: the GPU lane prints Node's bytes and every verified element is equal;
// - relaxed kernels: every verified element is within the kernel's tolerance;
// - refused kernels: each is in the manifest with its SC3020 reason, and every lane prints Node's bytes;
// - resident bindings (resident.ts): kernels chained on device buffers print Node's bytes on every lane, poisoned
//   too (so nothing read a stale CPU copy), with one upload per change and one readback per read();
// - the resident contract (resident-stale.ts): a CPU run over device-only bytes throws, a direct read is stale;
// - rendering from a resident (resident-render.ts, a browser build): frames drawn from the device buffer, or through
//   copyTo into a buffer the renderer owns, hash as the CPU lane's frames do, on the kernel host's own device and on
//   the program's (useKernelDevice).
// The Chromium lanes need Playwright, a built packages/compiler/dist and an adapter (a CPU Vulkan one will do).
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const repo = join(import.meta.dirname, "../..");
const fixtures = join(repo, "tests/wgsl-kernels");
const dist = join(repo, "packages/compiler/dist");
const hostJs = join(dist, "backend/wasmgc/host.js");
const playwright = (() => { try { createRequire(import.meta.url).resolve("playwright"); return true; } catch { return false; } })();
const chromiumLane = playwright && existsSync(hostJs) && existsSync(join(dist, "backend/wgsl/kernel-host.js"));

interface Report { kernel: string; lane: string; reason?: string; maxUlps?: number; overTolerance?: number; intMismatches?: number; compared?: number; special?: { nan: number; inf: number; subnormal: number }; bytesIn?: number; bytesOut?: number; resident?: string[] }
interface ResidentReport { label: string; state: string; uploads: number; readbacks: number; copies: number }
interface Built { dir: string; stem: string; node: string; manifest: { kernels: { name: string; precision: string }[]; auto?: { name: string; precision: string }[]; refused: { name: string; code: string; reason: string }[] }; refusedCodes: string[] }

const built = new Map<string, Built>();
/** Compiles a fixture (a browser build when `browser`: its page modules exist only there, so no Node run). */
async function build(stem: string, browser = false): Promise<Built> {
  const known = built.get(stem);
  if (known) return known;
  const file = join(fixtures, `${stem}.ts`);
  const node = browser ? { status: 0, stdout: "", stderr: "" } : spawnSync(process.execPath, [file], { encoding: "utf8", timeout: 120_000 });
  expect(node.status, node.stderr).toBe(0);
  const dir = mkdtempSync(join(tmpdir(), `wgsl-kernels-${stem}-`));
  const r = await compile(file, { outputKind: "wasmgc", outDir: dir, outPath: join(dir, `${stem}.wasm`), release: true, ...(browser ? { browser: true, dynModel: "native" as const } : {}) });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  const kernels = r.artifact.kind === "wasmgc" ? r.artifact.kernels : undefined;
  expect(kernels).toBeDefined();
  const b: Built = { dir, stem, node: node.stdout, manifest: JSON.parse(readFileSync(join(dir, `${stem}.kernels.json`), "utf8")), refusedCodes: kernels!.refused.map((x) => x.code) };
  built.set(stem, b);
  return b;
}

interface UploadSiteReport { function: string | null; verdict: string; reason?: string; kernel?: string; precision?: string }
/** Compiles an upload-kernel fixture as a browser build: the program beside a node_modules holding upload-lib, with
 * the package compiled in and its upload loops lowered (uploadKernels "lower"). `node`: also run it under Node. */
/** `lowering`: "recipe" lowers the library's upload with the source-level upload kernels (uploadKernels "lower"), "ir"
 * with the IR lowering (experimentalKernelDiscovery "lower") and no intrinsics manifest. */
async function buildUpload(stem: string, node: boolean, lowering: "recipe" | "ir" = "recipe"): Promise<Built & { sites: UploadSiteReport[]; discovery?: { loops: { function: string; lowered?: string; notLowered?: string; verdict: string }[] } }> {
  const dir = mkdtempSync(join(tmpdir(), `wgsl-kernels-${stem}-`));
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(join(fixtures, "upload-lib"), join(dir, "node_modules", "upload-lib"), "dir");
  const file = join(dir, `${stem}.ts`);
  copyFileSync(join(fixtures, `${stem}.ts`), file);
  copyFileSync(join(fixtures, "upload.d.ts"), join(dir, "upload.d.ts"));
  const ran = node ? spawnSync(process.execPath, [file], { encoding: "utf8", timeout: 120_000 }) : { status: 0, stdout: "", stderr: "" };
  expect(ran.status, ran.stderr).toBe(0);
  const r = await compile(file, { outputKind: "wasmgc", outDir: dir, outPath: join(dir, `${stem}.wasm`), release: true, npmStatic: ["upload-lib"],
    ...(lowering === "recipe" ? { intrinsics: { uploadKernels: [{ package: "upload-lib", mode: "lower" as const }] } } : { experimentalKernelDiscovery: "lower" as const }),
    browser: true, dynModel: "native" });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  if (r.artifact.kind !== "wasmgc") throw new Error("not a WasmGC artifact");
  const discoveryFile = join(dir, `${stem}.kernel-discovery.json`);
  return { dir, stem, node: ran.stdout, manifest: JSON.parse(readFileSync(join(dir, `${stem}.kernels.json`), "utf8")), refusedCodes: r.artifact.kernels?.refused.map((x) => x.code) ?? [],
    sites: (r.artifact.uploadKernels?.sites ?? []) as UploadSiteReport[], ...(existsSync(discoveryFile) ? { discovery: JSON.parse(readFileSync(discoveryFile, "utf8")) } : {}) };
}

function runCpuLane(b: Built): { stdout: string; stderr: string; status: number | null } {
  const runner = join(b.dir, "run.mjs");
  writeFileSync(runner, `import { instantiateWasmGc } from ${JSON.stringify(pathToFileURL(hostJs).href)};
import { readFileSync } from "node:fs"; import { format } from "node:util";
const m = await instantiateWasmGc(readFileSync(process.argv[2]), { log: (...v) => process.stdout.write(format(...v) + "\\n"), error: (...v) => process.stderr.write(format(...v) + "\\n") });
await m.main();
`);
  const r = spawnSync(process.execPath, ["--experimental-wasm-rab-integration", runner, join(b.dir, `${b.stem}.wasm`)], { encoding: "utf8", timeout: 120_000 });
  return { stdout: r.stdout, stderr: r.stderr, status: r.status };
}

interface ChromiumRun { stdout: string; console: string; reports: Report[]; totals: { runs: Record<"cpu" | "gpu" | "verify", number> }; residents: ResidentReport[]; errors: string[]; unavailable: [string, string][]; error?: string; adapter: unknown }
async function chromium(b: Built, verify: boolean, more: { kernels?: string; poison?: boolean; extra?: string; device?: string; tuning?: object; reportLimit?: number; replay?: number; query?: string } = {}): Promise<ChromiumRun> {
  const { runInChromium } = await import(pathToFileURL(join(fixtures, "chromium.mjs")).href);
  return runInChromium({ dir: b.dir, stem: b.stem, dist, kernels: "gpu", verify, ...more });
}

describe("kernel lane: JavaScript, WasmGC CPU lane", () => {
  for (const stem of ["exact", "relaxed", "refused", "resident", "resident-stale", "billboard-rebase"]) {
    test(`${stem}: the compiled CPU lane prints Node's bytes`, async () => {
      const b = await build(stem);
      expect(runCpuLane(b)).toEqual({ stdout: b.node, stderr: "", status: 0 });
    }, 300_000);
  }

  test("the manifest lists the accepted kernels with their precision class", async () => {
    expect((await build("exact")).manifest.kernels.map((k) => [k.name, k.precision])).toEqual([["mix_exact", "exact"], ["stencil_exact", "exact"], ["box_exact", "exact"], ["rem_exact", "exact"], ["named_exact", "exact"]]);
    expect((await build("relaxed")).manifest.kernels.map((k) => [k.name, k.precision])).toEqual([["spring_relaxed", "relaxed"], ["cells_relaxed", "relaxed"], ["recip_relaxed", "relaxed"]]);
  }, 300_000);

  test("refused bodies stay on the CPU with the named diagnostic", async () => {
    const b = await build("refused");
    expect(b.manifest.kernels).toEqual([]);
    expect(b.refusedCodes.every((c) => c === "SC3020")).toBe(true);
    expect(Object.fromEntries(b.manifest.refused.map((r) => [r.name, r.reason]))).toEqual({
      shifted_write: "a write to 'dst' at another index than i (invocations must write disjoint slots)",
      float_in_exact: 'f32 arithmetic needs precision: "relaxed" (an exact kernel is integer and bit work)',
      f64_binding: "'src' is a Float64Array; WGSL has no f64, 8-, 16- or 64-bit storage (use a 32-bit typed array)",
      captures_let: "the body captures 'scale' from outside the kernel (pass it as a binding)",
      calls_helper: "the call 'helper' is not in the WGSL subset",
      reads_written: "the kernel writes 'dst' and reads it at another index than i (another invocation may be writing it)",
      // JavaScript's INT_MIN % -1 is -0 (0 when stored); WGSL defines it otherwise.
      rem_minus_one: "integer % by anything but a non-zero constant other than -1",
    });
  }, 300_000);
});

describe.skipIf(!chromiumLane)("kernel lane: WGSL on WebGPU in headless Chromium", () => {
  let gpu = true;
  beforeAll(async () => {
    const r = await chromium(await build("exact"), false);
    gpu = !r.error && r.unavailable.length === 0;
    if (!gpu) console.warn(`kernel lane: no usable WebGPU adapter (${r.error ?? JSON.stringify(r.unavailable)}); the Chromium checks are skipped`);
  }, 300_000);

  test("exact kernels: the GPU lane prints Node's bytes, and verified runs match bit for bit", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await build("exact");
    const run = await chromium(b, false);
    expect(run.error).toBeUndefined();
    expect(run.stdout).toBe(b.node);
    expect(run.reports.filter((r) => r.lane === "gpu").map((r) => r.kernel)).toEqual(["mix_exact", "stencil_exact", "box_exact", "rem_exact", "named_exact"]);
    // The run reading past its input stayed on the CPU, with the loader's reason.
    expect(run.reports.filter((r) => r.lane === "cpu").map((r) => [r.kernel, r.reason])).toEqual([["stencil_exact", "a read of 'src' reaches element 50004 of 50004"]]);
    const verify = await chromium(b, true);
    expect(verify.stdout).toBe(b.node);
    const verified = verify.reports.filter((r) => r.lane === "verify");
    expect(verified).toHaveLength(5);
    for (const r of verified) expect([r.kernel, r.intMismatches, r.overTolerance, r.maxUlps, r.compared! > 0]).toEqual([r.kernel, 0, 0, 0, true]);
  }, 600_000);

  test("relaxed kernels: every verified element is within the declared tolerance", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await build("relaxed");
    const verify = await chromium(b, true);
    expect(verify.error).toBeUndefined();
    // A verified run leaves the CPU reference's results in place, so it prints Node's bytes.
    expect(verify.stdout).toBe(b.node);
    const verified = verify.reports.filter((r) => r.lane === "verify");
    expect(verified).toHaveLength(26);
    // NaN, infinities and subnormals are unspecified in the relaxed class: counted apart (`special`), never as error.
    for (const r of verified) expect([r.kernel, r.overTolerance, r.intMismatches]).toEqual([r.kernel, 0, 0]);
    const recip = verified.find((r) => r.kernel === "recip_relaxed")!;
    expect(recip.compared).toBe(64);
    expect(Object.keys(recip.special!).sort()).toEqual(["inf", "nan", "subnormal"]);
    const run = await chromium(b, false);
    expect(run.error).toBeUndefined();
    expect(run.reports.filter((r) => r.lane === "gpu")).toHaveLength(26);
  }, 600_000);

  test("refused kernels: every lane prints Node's bytes", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await build("refused");
    const run = await chromium(b, false);
    expect(run.error).toBeUndefined();
    expect(run.stdout).toBe(b.node);
    expect(run.reports).toEqual([]);
  }, 600_000);

  test("resident bindings: chained kernels print Node's bytes on the GPU, poisoned and verified, with no readback per run", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await build("resident");
    for (const [verify, poison] of [[false, false], [false, true], [true, false]] as const) {
      const run = await chromium(b, verify, { poison });
      expect([verify, poison, run.error, run.errors]).toEqual([verify, poison, undefined, []]);
      expect(run.stdout).toBe(b.node);
      const lane = verify ? "verify" : "gpu";
      const onGpu = run.reports.filter((r) => r.lane === lane);
      expect(onGpu.map((r) => r.kernel)).toEqual([...Array.from({ length: 6 }, () => ["chain_forward", "chain_back"]).flat(), "chain_forward", "chain_back", "chain_fold", "chain_forward"]);
      // The chained runs read nothing back on the GPU lane; fold reads back its plain output only.
      // After release(), b is a plain binding again and comes back as phase 1 does.
      if (!verify) expect(onGpu.map((r) => r.bytesOut)).toEqual([...Array.from({ length: 14 }, () => 0), 160000, 160000]);
      if (verify) for (const r of onGpu) expect([r.kernel, r.intMismatches, r.overTolerance]).toEqual([r.kernel, 0, 0]);
      // a: the first upload, write(), and the upload after the CPU's gather; b: the first, and after the gather.
      // Readbacks: each read() of a resident the device alone held (none when verifying: the CPU copy stays current).
      expect(run.residents.map((r) => [r.label, r.state, r.uploads, r.readbacks])).toEqual(verify
        ? [["a", "released", 3, 0], ["b", "released", 2, 0]]
        : [["a", "released", 3, 2], ["b", "released", 2, 2]]);
    }
  }, 600_000);

  test("the loader's measurement knobs keep the bytes: mapped staging uploads, a bind group per run, timestamps", async (ctx) => {
    if (!gpu) ctx.skip();
    const tuning = { upload: "mapped", bindGroups: "per-run", timestamps: true };
    for (const stem of ["exact", "resident"]) {
      const b = await build(stem);
      for (const verify of [false, true]) {
        const run = await chromium(b, verify, { tuning });
        expect([stem, verify, run.error, run.stdout]).toEqual([stem, verify, undefined, b.node]);
        if (verify) for (const r of run.reports.filter((x) => x.lane === "verify")) expect([r.kernel, r.intMismatches]).toEqual([r.kernel, 0]);
      }
    }
  }, 600_000);

  test("the resident contract: a CPU run over device-only bytes throws, and a direct read without read() is stale", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await build("resident-stale");
    expect(b.node).toBe("stale run none\ndirect read 387420399\nafter read 387420399\n");
    expect((await chromium(b, false, { kernels: "cpu" })).stdout).toBe(b.node);
    expect((await chromium(b, true)).stdout).toBe(b.node);
    const run = await chromium(b, false);
    expect(run.stdout).toBe("stale run refused\ndirect read 0\nafter read 387420399\n");
    expect(run.reports.find((r) => r.lane === "cpu")?.reason).toBe("'b' (binding 'b') holds its current values on the device only");
    expect((await chromium(b, false, { poison: true })).stdout).toBe("stale run refused\ndirect read 4294967295\nafter read 387420399\n");
  }, 600_000);

  test("rendering from a resident: frames from the device buffer and from copyTo hash as the CPU lane's", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await build("resident-render", true);
    const cpu = await chromium(b, false, { kernels: "cpu", extra: "render-host.mjs" });
    expect(cpu.error).toBeUndefined();
    expect(cpu.console.split("\n").filter((l) => l.startsWith("frame"))).toHaveLength(6);
    for (const more of [{}, { poison: true }, { poison: true, device: "program" }, { verify: true }]) {
      const { verify = false, ...rest } = more as { verify?: boolean; poison?: boolean; device?: string };
      const run = await chromium(b, verify, { ...rest, extra: "render-host.mjs" });
      expect([more, run.error, run.errors, run.console]).toEqual([more, undefined, [], cpu.console]);
      const lane = verify ? "verify" : "gpu";
      expect(run.reports.map((r) => r.lane)).toEqual(Array.from({ length: 10 }, () => lane));
      // One upload, two device copies into the renderer's buffer, and one readback: the final read().
      expect(run.residents.map((r) => [r.label, r.uploads, r.copies, r.readbacks])).toEqual([["points", 1, 2, verify ? 0 : 1]]);
      if (!verify) expect(run.reports.every((r) => r.bytesOut === 0)).toBe(true);
    }
    // A bounded report list keeps the latest runs; the totals count every run.
    const bounded = await chromium(b, false, { extra: "render-host.mjs", reportLimit: 4 });
    expect([bounded.error, bounded.console, bounded.reports.length, bounded.totals.runs]).toEqual([undefined, cpu.console, 4, { cpu: 0, gpu: 10, verify: 0 }]);
  }, 600_000);

  test("upload kernels: the lowered library prints Node's upload hashes, and stays on its loop with a device the kernel host does not run on", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await buildUpload("upload-cloud-cpu", true);
    const lowered = b.sites.filter((x) => x.verdict === "lowered");
    expect(lowered.map((x) => [x.function, x.precision])).toEqual([["uploadCloud", "relaxed"]]);
    expect(b.manifest.kernels.map((k) => k.name)).toEqual([lowered[0]!.kernel]);
    expect(b.node).toMatch(/^uploads \d+ version \d+ hash \d+\n$/);
    for (const kernels of ["cpu", "gpu"]) {
      // A recording device, not the kernel host's: the hand-over is refused and every frame runs the library's loop.
      const run = await chromium(b, false, { kernels });
      expect([kernels, run.error, run.errors, run.console]).toEqual([kernels, undefined, [], b.node]);
      expect(run.reports.filter((r) => r.lane !== "cpu")).toEqual([]);
    }
  }, 600_000);

  test("upload kernels: a lowered library upload on the GPU, its inputs uploaded per version, its output copied on the device", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await buildUpload("upload-cloud-gpu", false);
    const kernel = b.sites.find((x) => x.verdict === "lowered")!.kernel!;
    const cpu = await chromium(b, false, { kernels: "cpu", extra: "upload-host.mjs" });
    expect([cpu.error, cpu.errors]).toEqual([undefined, []]);
    expect(cpu.console).toBe("records 3000 version 3003\npositions within 2 ulps true\nother floats exact true\n");
    for (const more of [{}, { device: "program" }, { verify: true }]) {
      const { verify = false, ...rest } = more as { verify?: boolean; device?: string };
      const run = await chromium(b, verify, { ...rest, extra: "upload-host.mjs" });
      expect([more, run.error, run.errors, run.console]).toEqual([more, undefined, [], cpu.console]);
      const lane = verify ? "verify" : "gpu";
      const runs = run.reports.filter((r) => r.kernel === kernel);
      // The first frame hands the library's device to the kernel lane and runs the library's loop. The program then
      // waits for the kernels to be ready (settle), so each of the other 11 frames is one GPU run, on any lane.
      expect([more, runs.length]).toEqual([more, 11]);
      expect(runs.every((r) => r.lane === lane && (verify || r.bytesOut === 0))).toBe(true);
      const out = run.residents.find((r) => r.label === `${kernel} output`)!;
      // Each GPU frame is one run and one device copy into the program's buffer; nothing is read back.
      expect([out.copies, out.readbacks]).toEqual([runs.length, 0]);
      // The inputs go up when the cloud's version changed since the last GPU frame: at most once per version seen.
      for (const r of run.residents.filter((x) => x !== out)) expect([r.label, r.readbacks, r.uploads <= 4 && r.uploads >= 1]).toEqual([r.label, 0, true]);
      if (verify) for (const r of runs) expect([r.overTolerance, r.special]).toEqual([0, { nan: 0, inf: 0, subnormal: 0 }]);
    }
  }, 600_000);

  test("upload kernels under kernels \"auto\": a relaxed kernel is not switched by the measured choice", async (ctx) => {
    if (!gpu) ctx.skip();
    // upload-cloud-gpu's kernel is relaxed (the re-base in f32). Under "measured", the default, it takes the GPU on every
    // ready run, as under "gpu": its results do not depend on the path a measurement would choose.
    const b = await buildUpload("upload-cloud-gpu", false);
    const kernel = b.sites.find((x) => x.verdict === "lowered")!.kernel!;
    expect((b.manifest.auto ?? []).concat(b.manifest.kernels).find((k) => k.name === kernel)?.precision).toBe("relaxed");
    const cpu = await chromium(b, false, { kernels: "cpu", extra: "upload-host.mjs" });
    const run = await chromium(b, false, { kernels: "auto", device: "program", extra: "upload-host.mjs" });
    expect([run.error, run.errors, run.console]).toEqual([undefined, [], cpu.console]);
    const runs = run.reports.filter((r) => r.kernel === kernel);
    expect(runs.length).toBe(11);
    expect(runs.map((r) => r.lane)).toEqual(Array(11).fill("gpu"));
  }, 600_000);

  test("upload kernels under autoChoice \"measured-relaxed\": the measured choice times both paths and keeps the bytes right", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await buildUpload("upload-cloud-gpu", false);
    const kernel = b.sites.find((x) => x.verdict === "lowered")!.kernel!;
    const cpu = await chromium(b, false, { kernels: "cpu", extra: "upload-host.mjs" });
    const run = await chromium(b, false, { kernels: "auto", device: "program", extra: "upload-host.mjs", query: "&autoChoice=measured-relaxed" });
    expect([run.error, run.errors, run.console]).toEqual([undefined, [], cpu.console]);
    const runs = run.reports.filter((r) => r.kernel === kernel);
    // The first frame (the device handed over, the kernel not ready) times the loop and reports nothing, as in the
    // "gpu" test. The first ready run makes the kernel's buffers and is not counted; the second times the kernel; then
    // each of the other runs takes whichever path costs less, a CPU run saying so.
    expect(runs.length).toBe(11);
    expect([runs[0]!.lane, runs[1]!.lane]).toEqual(["gpu", "gpu"]);
    for (const r of runs.filter((x) => x.lane === "cpu")) expect(r.reason).toMatch(/^(no device yet|the kernel is not ready on the device yet|measured: the loop takes less script time here)$/);
  }, 600_000);

  test("auto kernels: the IR lowering of the library's upload, with no recipe, leaves the recipe's bytes in the buffer", async (ctx) => {
    if (!gpu) ctx.skip();
    const recipe = await buildUpload("upload-cloud-bytes", false, "recipe");
    const ir = await buildUpload("upload-cloud-bytes", false, "ir");
    // The IR lowering found the site by itself: the loop is accepted under its guards, lowered, and in the manifest.
    const site = ir.discovery!.loops.find((l) => l.function === "uploadCloud" && l.lowered)!;
    expect(site).toBeDefined();
    expect((ir.manifest as { auto?: { name: string }[] }).auto?.map((k) => k.name)).toEqual([site.lowered]);
    // The library's version guard and its bumps prove the inputs change only with `cloud.version`.
    expect((ir.manifest as { auto?: { version: unknown }[] }).auto![0]!.version).toEqual({ object: "cloud", key: "version", inputs: ["src", "col"] });
    const cpu = await chromium(ir, false, { kernels: "cpu", extra: "upload-host.mjs" });
    expect([cpu.error, cpu.errors]).toEqual([undefined, []]);
    const [positions, others] = cpu.console.split("\n");
    expect([positions, others]).toEqual(["positions within 2 ulps true", "other floats exact true"]);
    const viaRecipe = await chromium(recipe, false, { device: "program", extra: "upload-host.mjs" });
    const viaIr = await chromium(ir, false, { device: "program", extra: "upload-host.mjs" });
    for (const run of [viaRecipe, viaIr]) expect([run.error, run.errors, run.console.split("\n").slice(0, 2)]).toEqual([undefined, [], [positions, others]]);
    // The two lowerings compute the re-base alike ((hi − hi) + (lo − lo) in f32): the same bytes.
    expect(viaIr.console).toBe(viaRecipe.console);
    const irRuns = viaIr.reports.filter((r) => r.kernel === site.lowered);
    // Both lowerings ran their frames after the first on the GPU, so the bytes compared are the GPU's.
    expect([irRuns.filter((r) => r.lane === "gpu").length, viaIr.unavailable]).toEqual([11, []]);
    const recipeKernel = recipe.sites.find((x) => x.verdict === "lowered")!.kernel!;
    expect(viaRecipe.reports.filter((r) => r.kernel === recipeKernel && r.lane === "gpu").length).toBe(11);
    // Residency: a frame whose version the inputs already hold uploads nothing (the cloud moves every third frame).
    const residentRuns = irRuns.filter((r) => r.lane === "gpu" && (r as { resident?: string[] }).resident?.length === 2);
    expect(residentRuns.length).toBeGreaterThan(0);
    expect(residentRuns.every((r) => r.bytesIn === 0)).toBe(true);
    // On this fixture's points the f32 pairs give the library's own f64 re-base rounded to f32 exactly: the CPU lane's
    // bytes too (the billboard scene's verify runs find up to 4 ulps there, within the relaxed tolerance).
    expect(viaIr.console).toBe(cpu.console);
    // Verified: every GPU run against the loop's own output.
    const verified = await chromium(ir, true, { device: "program", extra: "upload-host.mjs" });
    expect([verified.error, verified.errors]).toEqual([undefined, []]);
    const checks = verified.reports.filter((r) => r.kernel === site.lowered && r.lane === "verify" && r.compared);
    expect(checks.length).toBeGreaterThan(0);
    for (const r of checks) expect([r.overTolerance, r.special]).toEqual([0, { nan: 0, inf: 0, subnormal: 0 }]);
  }, 600_000);

  test("the shadow lane: typed loops the CPU reads, run on the GPU beside the CPU and compared exactly or within their bounds", async (ctx) => {
    if (!gpu) ctx.skip();
    const file = join(fixtures, "shadow-loops.ts");
    const node = spawnSync(process.execPath, [file], { encoding: "utf8", timeout: 120_000 });
    expect(node.status, node.stderr).toBe(0);
    const dir = mkdtempSync(join(tmpdir(), "wgsl-kernels-shadow-"));
    const r = await compile(file, { outputKind: "wasmgc", outDir: dir, outPath: join(dir, "shadow-loops.wasm"), release: true, browser: true, dynModel: "native", experimentalKernelDiscovery: "shadow" });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
    const manifest = JSON.parse(readFileSync(join(dir, "shadow-loops.kernels.json"), "utf8")) as { auto: { name: string; mode: string; function: string; precision: string }[] };
    const shadows = manifest.auto.filter((k) => k.mode === "shadow");
    // Every loop of the program's functions has a shadow kernel.
    expect(["scale", "step", "count", "extent", "total", "wrapped", "bits", "rows", "table"].every((f) => shadows.some((k) => k.function === f))).toBe(true);
    const run = await chromium({ dir, stem: "shadow-loops", node: node.stdout, manifest, refusedCodes: [] } as unknown as Built, false, { replay: 2 });
    expect([run.error, run.errors, run.unavailable]).toEqual([undefined, [], []]);
    // Each kernel's last run replayed twice after the program (the bench's round trip): a time per replay, and its
    // results read back.
    const replay = (run as unknown as { replay: { kernel: string; ms: number[]; submitMs: number[]; bytesOut: number }[] }).replay;
    expect(shadows.map((k) => replay.find((x) => x.kernel === k.name)).map((x) => [x?.ms.length, x?.submitMs.length, (x?.bytesOut ?? 0) > 0, (x?.ms ?? []).every((m, i) => m >= x!.submitMs[i]!)]))
      .toEqual(shadows.map(() => [2, 2, true, true]));
    // The program's own results are the CPU's.
    expect(run.console).toBe(node.stdout);
    for (const k of shadows) {
      const runs = run.reports.filter((x) => x.kernel === k.name && (x as { shadow?: boolean }).shadow) as (Report & { folds?: { name: string; ok: boolean }[]; overTolerance?: number; intMismatches?: number })[];
      expect([k.function, runs.length > 0]).toEqual([k.function, true]);
      for (const x of runs) {
        expect([k.function, x.overTolerance ?? 0, (x.folds ?? []).filter((f) => !f.ok)]).toEqual([k.function, 0, []]);
        if (k.precision === "exact") expect([k.function, x.intMismatches ?? 0]).toEqual([k.function, 0]);
      }
    }
  }, 600_000);

  test("inner loops their literal range cannot bound are refused under shadow and lower; a well-formed one keeps its shadow", async (ctx) => {
    if (!gpu) ctx.skip();
    const file = join(fixtures, "shadow-inner.ts");
    const node = spawnSync(process.execPath, [file], { encoding: "utf8", timeout: 120_000 });
    expect(node.status, node.stderr).toBe(0);
    // Each function's loops: the outer loop, then its inner loop taken by itself.
    const refused: Record<string, string[]> = {
      halfBound: ["an inner loop that is bounded at the non-integer 2.5 ('k')", "the induction variable 'k' is bounded at the non-integer 2.5"],
      halfStart: ["an inner loop that starts at the non-integer 0.5 ('k')", "the induction variable 'k' starts at the non-integer 0.5"],
      skipping: ["the body writes the inner loop's induction variable 'k'", "the body writes the induction variable 'k'"],
    };
    for (const mode of ["shadow", "lower"] as const) {
      const dir = mkdtempSync(join(tmpdir(), `wgsl-kernels-inner-${mode}-`));
      const r = await compile(file, { outputKind: "wasmgc", outDir: dir, outPath: join(dir, "shadow-inner.wasm"), release: true, browser: true, dynModel: "native", experimentalKernelDiscovery: mode });
      if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
      const report = JSON.parse(readFileSync(join(dir, "shadow-inner.kernel-discovery.json"), "utf8")) as { loops: { function: string; verdict: string; reason?: string }[] };
      for (const [fn, reasons] of Object.entries(refused)) {
        const loops = report.loops.filter((x) => x.function === fn);
        expect([mode, fn, loops.map((l) => [l.verdict, l.reason])]).toEqual([mode, fn, reasons.map((r) => ["refuse", r])]);
      }
      expect([mode, report.loops.filter((x) => x.function === "rows").map((l) => l.verdict)]).toEqual([mode, ["accept", "accept"]]);
      if (mode !== "shadow") continue;
      const manifest = JSON.parse(readFileSync(join(dir, "shadow-inner.kernels.json"), "utf8")) as { auto: { name: string; mode: string; function: string; precision: string }[] };
      // No kernel for the refused loops; rows keeps its shadow (the program's top-level fill loop has one too).
      const shadowed = manifest.auto.filter((k) => k.mode === "shadow").map((k) => k.function);
      expect([shadowed.includes("rows"), shadowed.filter((f) => f in refused)]).toEqual([true, []]);
      const run = await chromium({ dir, stem: "shadow-inner", node: node.stdout, manifest, refusedCodes: [] } as unknown as Built, false);
      expect([run.error, run.errors, run.unavailable]).toEqual([undefined, [], []]);
      expect(run.console).toBe(node.stdout);
      const rowsKernel = manifest.auto.find((k) => k.mode === "shadow" && k.function === "rows")!.name;
      const rows = run.reports.filter((x) => x.kernel === rowsKernel && (x as { shadow?: boolean }).shadow) as (Report & { overTolerance?: number; intMismatches?: number })[];
      expect(rows.length).toBeGreaterThan(0);
      for (const x of rows) expect([x.overTolerance ?? 0, x.intMismatches ?? 0]).toEqual([0, 0]);
    }
  }, 600_000);

  test("the billboard recipe's re-base: within 1 ulp of the library's result but where anchor and origin cancel, nanometres there", async (ctx) => {
    if (!gpu) ctx.skip();
    const b = await build("billboard-rebase");
    const bounds = (out: string) => {
      const m = /re-based (\d+) max ulp ([\d.]+) over 1 ulp (\d+) largest of those, nm ([\d.]+)\ncopies exact (true|false)/.exec(out);
      expect(m, out).not.toBeNull();
      return { compared: Number(m![1]), overOne: Number(m![3]), nm: Number(m![4]), copies: m![5] };
    };
    // The CPU reference (the kernel's body in f64) and the GPU (f32): 750,000 values each.
    for (const r of [bounds(b.node), bounds((await chromium(b, false)).stdout)]) {
      expect(r.compared).toBe(750000);
      expect(r.copies).toBe("true");
      expect(r.overOne).toBeLessThanOrEqual(100);
      expect(r.nm).toBeLessThan(50);
    }
  }, 600_000);
});
