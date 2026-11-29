// Builds kernels/mat4.ts to WasmGC (the package's release options) and runs it under Node beside the JavaScript lane
// (node kernels/mat4.ts), then as a native binary (release) when the LLVM helper and runtime pack are built
// (AGENTS.md); --no-native skips that lane.
//
//   node benchmarks/3d/kernels/run.mjs [--no-native]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const out = path.join(here, "../out/kernels");
fs.mkdirSync(out, { recursive: true });
const { compile } = await import(path.join(root, "packages/compiler/dist/index.js"));
const lanes = [["release", {}]];
const rab = ["24", "25"].includes(process.versions.node.split(".")[0]) ? ["--experimental-wasm-rab-integration"] : [];
const js = spawnSync(process.execPath, [path.join(here, "mat4.ts")], { encoding: "utf8" });
console.log(`js\n${js.stdout}`);
for (const [name, extra] of lanes) {
  const wasm = path.join(out, `mat4-${name}.wasm`);
  const r = await compile(path.join(here, "mat4.ts"), { outDir: out, outPath: wasm, outputKind: "wasmgc", release: true, browser: true, dynModel: "native",
    conditions: ["wasmgc"], capabilities: "auto", ...extra });
  if (!r.ok) { for (const d of r.diagnostics.slice(0, 10)) console.error(d.code, d.message); process.exit(1); }
  const run = spawnSync(process.execPath, [...rab, "--input-type=module", "-e", `
    import fs from "node:fs";
    const { instantiateWasmGc } = await import(${JSON.stringify(path.join(root, "packages/compiler/dist/backend/wasmgc/host.js"))});
    const p = await instantiateWasmGc(new Uint8Array(fs.readFileSync(${JSON.stringify(wasm)})));
    await p.main();`], { encoding: "utf8" });
  console.log(`wasm ${name}\n${run.stdout}${run.stderr}`);
}
if (!process.argv.includes("--no-native")) {
  const exe = path.join(out, "mat4-native");
  const built = spawnSync(process.execPath, [path.join(root, "packages/cli/dist/main.js"), "build", path.join(here, "mat4.ts"), "--optimization", "release", "-o", exe], { encoding: "utf8" });
  if (built.status !== 0) { console.error(built.stdout + built.stderr); process.exit(1); }
  const run = spawnSync(exe, [], { encoding: "utf8" });
  console.log(`native release (${fs.statSync(exe).size} bytes)\n${run.stdout}${run.stderr}`);
}
