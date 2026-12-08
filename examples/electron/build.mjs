// Builds the example's two modules, one artifact for every process of the app. The options are what
//   scriptw build <kernel> --target wasmgc --release --capabilities threads=shared --targets electron>=44
// passes to the compiler. electron>=44 is the Chrome target of Electron 44's Chromium (152), which covers its main
// and utility processes too (their Node runs on that Chromium's V8), so no compat variant is planned. The kernels are
// the intrinsics benchmarks' threaded programs: the blur (renderer) and the CRC-32 split of the hash (utility).
// Needs the workspace built (pnpm -r build).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");
const { compile } = await import(pathToFileURL(path.join(repo, "packages/compiler/dist/index.js")).href);
const outDir = path.join(here, "dist");
fs.mkdirSync(outDir, { recursive: true });
for (const [name, entry] of [["blur", "benchmarks/intrinsics/blur/shared.ts"], ["hash", "benchmarks/intrinsics/hash/shared.ts"]]) {
  const outPath = path.join(outDir, `${name}.wasm`);
  const r = await compile(path.join(repo, entry), { outputKind: "wasmgc", outDir, outPath, release: true, capabilities: "threads=shared", targets: "electron>=44" });
  if (!r.ok) { console.error(`${name}: ${r.diagnostics.map((d) => `${d.code} ${d.message}`).join("; ")}`); process.exitCode = 1; continue; }
  const variants = r.artifact.variants?.length ?? 1;
  console.log(`${name}.wasm ${fs.statSync(outPath).size} B, ${r.artifact.capabilities.key}, ${variants === 1 ? "one variant" : `${variants} variants`}`);
  const explain = r.artifact.explainCapabilities;
  if (explain) console.log([].concat(explain).map((l) => `  ${l}`).join("\n"));
}
