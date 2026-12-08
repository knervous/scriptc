// WebAssembly on the native host (the `wasm` service: native/host/crates/scriptc-host-core/src/wasm.rs) end to end:
// main.ts, a native page program, loads fixture.wasm, importer.wasm and shared.wasm (assembled here from their .wat with the
// compiler's binaryen) and prints one line per check; its lines must equal main.expected. The modules are precompiled
// beside the executable (scriptw-wasm/<sha256>.cwasm) by scriptc-wasm-aot, as the Electron generator does, and the
// host pack's wasm set runs them without a compiler. plain.ts, which never names WebAssembly, must link a set without
// wasmtime; it is also linked with the wasm set (--host wasm) to show what wasmtime adds.
//
// usage: node tests/native-wasm/run.mjs [--pack=<dir>] [--keep]   (after pnpm build in packages/compiler)
//   The host pack: --pack, else SCRIPTW_HOST_PACK; it needs the full and wasm sets
//   (node native/host/scripts/build-host-pack.mjs --out <dir> --sets full,offline,wasm). The precompiler:
//   SCRIPTW_WASM_AOT, else the pack's bin/scriptc-wasm-aot (a pack with the electron set), else
//   native/host/target/release/scriptc-wasm-aot (node native/host/scripts/build-electron-host.mjs).
//   The LLVM and runtime packs as for any native build. Exits 1 on a mismatch.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const pack = arg("pack") ?? process.env.SCRIPTW_HOST_PACK;
if (!pack || !fs.existsSync(path.join(pack, "host-pack.json"))) {
  console.error("native-wasm: no host pack (--pack=<dir> or SCRIPTW_HOST_PACK; build-host-pack.mjs --sets full,offline,wasm)");
  process.exit(2);
}
const sets = JSON.parse(fs.readFileSync(path.join(pack, "host-pack.json"), "utf8")).sets ?? {};
for (const need of ["full", "wasm"]) if (sets[need] === undefined) { console.error(`native-wasm: the host pack has no ${need} set`); process.exit(2); }
const exe = process.platform === "win32" ? ".exe" : "";
// The precompiler: SCRIPTW_WASM_AOT, else the pack's own (a pack with the Electron set carries it), else a checkout's.
const packed = JSON.parse(fs.readFileSync(path.join(pack, "host-pack.json"), "utf8")).electron?.precompiler?.path;
const aot = process.env.SCRIPTW_WASM_AOT ?? (packed !== undefined ? path.join(pack, packed) : path.join(repo, "native/host/target/release", `scriptc-wasm-aot${exe}`));
if (!fs.existsSync(aot)) { console.error(`native-wasm: no precompiler at ${aot}`); process.exit(2); }
process.env.SCRIPTW_HOST_PACK = path.resolve(pack);

const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
const binaryenPath = createRequire(path.join(repo, "packages/compiler/package.json")).resolve("binaryen");
const { default: binaryen } = await import(pathToFileURL(binaryenPath).href);

const work = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-native-wasm-"));
let failed = false;
const fail = (message) => { console.error(`native-wasm: FAIL ${message}`); failed = true; };

/** Compiles a page program to <dir>/<name> and returns the binary and the host set the compiler chose. */
async function build(src, dir, name, extra = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const said = [];
  const write = process.stderr.write.bind(process.stderr);
  process.stderr.write = (chunk, ...rest) => { said.push(String(chunk)); return write(chunk, ...rest); };
  const t = performance.now();
  let r;
  try {
    r = await compile(src, { outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", outDir: dir, outPath: path.join(dir, name), explainHost: true, ...extra });
  } finally {
    process.stderr.write = write;
  }
  if (!r.ok) throw new Error(`${name} did not compile:\n${r.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n")}`);
  const set = /^host set ([^\s:(]+)/m.exec(said.join(""))?.[1] ?? null;
  const binary = r.binaryPath ?? path.join(dir, name);
  console.log(`native-wasm: ${name} compiled in ${((performance.now() - t) / 1000).toFixed(1)} s, host set ${set}, ${fs.statSync(binary).size} B`);
  return { binary, set };
}

function wasmtimeSymbols(binary) {
  const r = spawnSync("nm", [binary], { encoding: "utf8", maxBuffer: 1 << 30 });
  return (r.stdout ?? "").split("\n").filter((l) => /wasmtime/.test(l)).length;
}

function strippedSize(binary) {
  const copy = `${binary}.stripped`;
  fs.copyFileSync(binary, copy);
  execFileSync("strip", [copy]);
  return fs.statSync(copy).size;
}

try {
  // The modules, from their text, into the app's document root (public/ beside the executable).
  const app = path.join(work, "app");
  fs.mkdirSync(path.join(app, "public"), { recursive: true });
  const features = binaryen.Features.MVP | binaryen.Features.MutableGlobals | binaryen.Features.ReferenceTypes | binaryen.Features.BulkMemory | binaryen.Features.SignExt | binaryen.Features.NontrappingFPToInt | binaryen.Features.Multivalue | binaryen.Features.Atomics;
  const modules = [];
  for (const name of ["fixture", "importer", "shared"]) {
    const m = binaryen.parseText(fs.readFileSync(path.join(here, `${name}.wat`), "utf8"));
    m.setFeatures(features);
    if (!m.validate()) throw new Error(`${name}.wat does not validate`);
    const file = path.join(app, "public", `${name}.wasm`);
    fs.writeFileSync(file, m.emitBinary());
    m.dispose();
    modules.push(file);
  }

  const main = await build(path.join(here, "main.ts"), app, "main");
  if (main.set !== "wasm") fail(`main.ts linked the ${main.set} set, not wasm`);

  // Precompiled beside the executable, as the Electron generator does.
  const t = performance.now();
  const lines = execFileSync(aot, ["--out", path.join(app, "scriptw-wasm"), ...modules], { encoding: "utf8" }).trim().split("\n");
  for (const line of lines) {
    const m = JSON.parse(line);
    console.log(`native-wasm: precompiled ${path.basename(m.file)} (${m.bytes} B) into ${path.basename(m.artifact)} (${m.artifactBytes} B, ${m.ms} ms)`);
  }
  console.log(`native-wasm: precompiler ran in ${(performance.now() - t).toFixed(0)} ms`);

  // Run from elsewhere: the document root and the precompiled modules are found beside the executable.
  const run = spawnSync(main.binary, [], { cwd: os.tmpdir(), encoding: "utf8", timeout: 120_000 });
  const out = (run.stdout ?? "").split("\n").filter((l) => l !== "");
  for (const l of out.filter((l) => l.startsWith("@@TIME "))) console.log(`native-wasm: ${l.slice(7)}`);
  const got = out.filter((l) => !l.startsWith("@@TIME "));
  const want = fs.readFileSync(path.join(here, "main.expected"), "utf8").split("\n").filter((l) => l !== "");
  if (run.status !== 0) fail(`main exited ${run.status ?? run.signal}: ${(run.stderr ?? "").trim().slice(-2000)}`);
  else if ((run.stderr ?? "").trim() !== "") fail(`main wrote to stderr: ${run.stderr.trim().slice(-2000)}`);
  for (let i = 0; i < Math.max(got.length, want.length); i++) {
    if (got[i] !== want[i]) fail(`line ${i + 1}: got ${JSON.stringify(got[i])}, want ${JSON.stringify(want[i])}`);
  }
  if (!failed) console.log(`native-wasm: main printed its ${want.length} expected lines`);

  // A program that never names WebAssembly links a set without wasmtime.
  const plainSrc = path.join(here, "plain.ts");
  const plain = await build(plainSrc, path.join(work, "plain"), "plain");
  if (plain.set === "wasm") fail("plain.ts linked the wasm set");
  const plainRun = spawnSync(plain.binary, [], { cwd: os.tmpdir(), encoding: "utf8", timeout: 60_000 });
  if (plainRun.stdout.trim() !== "plain 10 words, score 58282") fail(`plain printed ${JSON.stringify(plainRun.stdout)} ${plainRun.stderr}`);
  const plainSymbols = wasmtimeSymbols(plain.binary);
  if (plainSymbols !== 0) fail(`plain links ${plainSymbols} wasmtime symbols`);
  // The same program on the full set and on the wasm set: what the wasm service costs a program that links it.
  const full = await build(plainSrc, path.join(work, "plain-full"), "plain-full", { host: "full" });
  const withWasm = await build(plainSrc, path.join(work, "plain-wasm"), "plain-wasm", { host: "wasm" });
  const sFull = strippedSize(full.binary), sWasm = strippedSize(withWasm.binary), sPlain = strippedSize(plain.binary), sMain = strippedSize(main.binary);
  if (wasmtimeSymbols(full.binary) !== 0) fail("the full set links wasmtime");
  console.log(`native-wasm: stripped sizes: plain (${plain.set} set) ${sPlain} B; plain on the full set ${sFull} B; plain on the wasm set ${sWasm} B (+${sWasm - sFull} B); main (wasm set) ${sMain} B`);
} catch (e) {
  fail(e?.stack ?? String(e));
} finally {
  if (process.argv.includes("--keep")) console.log(`native-wasm: kept ${work}`);
  else fs.rmSync(work, { recursive: true, force: true });
}
console.log(failed ? "native-wasm: FAILED" : "native-wasm: ok");
process.exit(failed ? 1 : 0);
