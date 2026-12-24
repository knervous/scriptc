// Builds split-checker.wasm, the split checker scriptw ships, from this directory's source, and records what it was built from.
//
//   node vendor/wasmshake/checker/build.mjs           needs Odin on PATH (../UPSTREAM.md); writes the module and its record
//   node vendor/wasmshake/checker/build.mjs --check   without Odin: the module has its recorded checksum and the sources are
//                                                     those it was built from. With Odin on PATH: also builds it again and
//                                                     compares every byte.
//
// The bytes depend on the sources, Odin's version and the LLVM it was built with, not on the directory or the time.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const here = import.meta.dirname, wasm = path.join(here, "split-checker.wasm"), recordFile = path.join(here, "split-checker.json");
// Eight MB of stack, below the data, so that running out of it traps instead of writing over the data.
const FLAGS = ["-target:freestanding_wasm32", "-no-entry-point", "-o:size", "-vet", "-source-code-locations:none", "-extra-linker-flags:-z stack-size=8388608 --stack-first --strip-all"];
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sources = () => {
  const src = path.join(here, "../src/wasm"), files = fs.readdirSync(src).filter((f) => f.endsWith(".odin")).sort().map((f) => path.join(src, f));
  return sha256([path.join(here, "checker.odin"), ...files].map((f) => `${path.basename(f)} ${sha256(fs.readFileSync(f))}\n`).join(""));
};
const odin = () => { const r = spawnSync("odin", ["version"], { encoding: "utf8" }); return r.status === 0 ? r.stdout.trim().replace(/^odin version /, "") : null; };
const build = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "split-checker-")), out = path.join(dir, "split-checker.wasm");
  try {
    const r = spawnSync("odin", ["build", here, ...FLAGS, `-out:${out}`], { encoding: "utf8" });
    if (r.status !== 0) { console.error(`split-checker: the build failed\n${r.stdout ?? ""}${r.stderr ?? ""}`); process.exit(1); }
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

if (process.argv.includes("--check")) {
  const record = JSON.parse(fs.readFileSync(recordFile, "utf8")), problems = [], version = odin();
  if (sha256(fs.readFileSync(wasm)) !== record.sha256) problems.push("split-checker.wasm does not have the recorded checksum");
  if (sources() !== record.sources) problems.push("the sources changed since split-checker.wasm was built: run node vendor/wasmshake/checker/build.mjs");
  if (version === record.odin && sha256(build()) !== record.sha256) problems.push(`${version} builds other bytes from these sources`);
  for (const p of problems) console.error(`split-checker: ${p}`);
  if (problems.length) process.exit(1);
  console.log(`split-checker: current${version === record.odin ? ", and built again to the same bytes" : version === null ? " (Odin is not on PATH: not built again)" : ` (built with ${record.odin}, this is ${version}: not built again)`}`);
} else {
  const version = odin();
  if (version === null) { console.error("split-checker: Odin is not on PATH (vendor/wasmshake/UPSTREAM.md says how to get it)"); process.exit(1); }
  const bytes = build();
  fs.writeFileSync(wasm, bytes);
  fs.writeFileSync(recordFile, JSON.stringify({ sha256: sha256(bytes), bytes: bytes.length, sources: sources(), odin: version, flags: FLAGS }, null, 2) + "\n");
  console.log(`split-checker: ${bytes.length} bytes, sha256 ${sha256(bytes)}`);
}
