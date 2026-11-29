// Runs loops.ts under Node (js) and compiled to WasmGC (release) under Node, with the module size, and checks that
// both print the same results.  node benchmarks/typed-loops/run.mjs [compiler root]
// A compiler root other than this checkout (a worktree of an earlier commit) gives the "before" lane.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] ?? path.join(here, "../.."));
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const entry = path.join(here, "loops.ts");
const js = spawnSync(process.execPath, [entry], { encoding: "utf8" });
const { compile } = await import(path.join(root, "packages/compiler/dist/index.js"));
const wasm = path.join(out, "loops.wasm");
const r = await compile(entry, { outDir: out, outPath: wasm, outputKind: "wasmgc", release: true });
if (!r.ok) { for (const d of r.diagnostics.slice(0, 10)) console.error(d.code, d.message); process.exit(1); }
const rab = ["24", "25"].includes(process.versions.node.split(".")[0]) ? ["--experimental-wasm-rab-integration"] : [];
const run = spawnSync(process.execPath, [...rab, "--input-type=module", "-e", `
  import fs from "node:fs";
  const { instantiateWasmGc } = await import(${JSON.stringify(path.join(root, "packages/compiler/dist/backend/wasmgc/host.js"))});
  const p = await instantiateWasmGc(new Uint8Array(fs.readFileSync(${JSON.stringify(wasm)})));
  await p.main();`], { encoding: "utf8" });
console.log(`js\n${js.stderr}`);
console.log(`wasmgc (${fs.statSync(wasm).size} bytes, compiler ${root})\n${run.stderr}`);
console.log(js.stdout === run.stdout ? "results identical" : `RESULTS DIFFER\n${js.stdout}\n---\n${run.stdout}`);
