// The `lui` lane compiled to WasmGC by this repository's compiler (browser, native dyn), for the page's `?build=` switch
// and the harness's `--builds`:
//   wasm         LUI's default DOM module (`#dom` -> src/dom.ts): every DOM operation is a host call
//   wasm-stream  LUI's `dom-stream` DOM module: DOM operations are written into the module's memory and the page replays
//                them once per commit, through the bridge from `@scriptw/lui/dom-host`
//
//   node benchmarks/lui-sandbox/bench/build-wasm.mjs [--builds wasm,wasm-stream] [--dev]
//
// The lane (src/lanes/lui.ts), its views, its workloads and LUI (packages/lui/src) compile as they are; only a small
// generated entry is added. Each module exports mount(rootId, workload) (1 when mounted), step(), unmount(), and
// programs() and renders() (the module's live LUI programs and their renders so far, for the harness). Out:
// results/.wasm/<build>/lui.wasm. The compiler is packages/compiler/dist as built (this script never rebuilds it), and
// the page loads that dist's backend/wasmgc/host.js, so a module and its host always match.
//
// The harness and the test call ensureCompiled(), which rebuilds a module only when it is missing or older than one of
// its inputs (the lane's sources, LUI's sources, the compiler's dist, this script).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { pkg, repo } from "./build.mjs";

export const compilerDist = path.join(repo, "packages/compiler/dist");
export const wasmOut = path.join(pkg, "results/.wasm");
export const COMPILED_BUILDS = ["wasm", "wasm-stream"];
const LANE = "lui";

const lui = path.join(repo, "packages/lui/src");
/** The `#dom` module each build compiles LUI with. */
const DOM_MODULE = { wasm: "dom.ts", "wasm-stream": "dom-stream.ts" };
/** The compile options: the browser options the repository's other DOM benchmarks build with. */
const options = (dev) => ({
  outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, interfaceClassArms: true,
  experimentalDynI31: true, experimentalDynInlineSlots: 6, optimization: dev ? "dev" : undefined,
  wasmLink: { exports: ["mount", "step", "unmount", "programs", "renders"] },
});

export const modulePath = (build) => path.join(wasmOut, build, `${LANE}.wasm`);

const rel = (from, to) => {
  const r = path.relative(from, to).split(path.sep).join("/");
  return r.startsWith(".") ? r : `./${r}`;
};

/** The generated entry: the lane behind five exports the page calls. */
const entrySource = (stage) => `import { livePrograms } from "@scriptw/lui";
import { luiLane } from "${rel(stage, path.join(pkg, "src/lanes/lui.ts"))}";
import type { Lane } from "${rel(stage, path.join(pkg, "src/lane.ts"))}";
import type { WorkloadName } from "${rel(stage, path.join(pkg, "src/workloads.ts"))}";

let lane: Lane | null = null;

/** Mounts the lane for \`workload\` into the element with id \`rootId\`; 1 when mounted, 0 when there is no such element. */
export function mount(rootId: string, workload: string): number {
  unmount();
  const root = document.getElementById(rootId);
  if (root === null) return 0;
  const made = luiLane(workload as WorkloadName);
  lane = made;
  made.mount(root);
  return 1;
}

/** One step of the workload, committed: the DOM is current when it returns. */
export function step(): void {
  if (lane !== null) lane.step();
}

export function unmount(): void {
  if (lane !== null) lane.unmount();
  lane = null;
}

/** The module's live LUI programs. */
export function programs(): number {
  return livePrograms().length;
}

/** The renders of the module's live LUI programs so far. */
export function renders(): number {
  let n = 0;
  for (const p of livePrograms()) n += p.renders;
  return n;
}
`;

/** The newest modification time among a module's inputs. */
function newestInput() {
  let newest = 0;
  const visit = (p) => {
    const s = fs.statSync(p);
    if (s.isDirectory()) for (const f of fs.readdirSync(p)) visit(path.join(p, f));
    else newest = Math.max(newest, s.mtimeMs);
  };
  for (const f of ["src/lane.ts", "src/workloads.ts", "src/lanes/lui.ts", "src/lanes/lui-views.ts", "bench/build-wasm.mjs"]) visit(path.join(pkg, f));
  visit(lui);
  visit(path.join(compilerDist, "index.js"));
  visit(path.join(compilerDist, "backend/wasmgc/host.js"));
  return newest;
}

/** Compiles one build; returns its size and time, or throws with the compiler's diagnostics. */
export async function compileBuild(build, { dev = false } = {}) {
  if (!DOM_MODULE[build]) throw new Error(`build-wasm: no build ${build} (${COMPILED_BUILDS.join(", ")})`);
  const stage = path.join(wasmOut, "stage", `${LANE}.${build}`);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  fs.writeFileSync(path.join(stage, "entry.ts"), entrySource(stage));
  fs.writeFileSync(path.join(stage, "tsconfig.json"), JSON.stringify({ compilerOptions: {
    target: "es2022", module: "esnext", moduleResolution: "bundler", strict: true, allowImportingTsExtensions: true,
    noEmit: true, lib: ["es2022", "dom", "dom.iterable"], skipLibCheck: true, types: [],
    paths: { "@scriptw/lui": [`${rel(stage, lui)}/index.ts`], "#dom": [`${rel(stage, lui)}/${DOM_MODULE[build]}`] },
  } }, null, 1));
  const { compile } = await import(pathToFileURL(path.join(compilerDist, "index.js")).href);
  const out = modulePath(build);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const t0 = performance.now();
  const r = await compile(path.join(stage, "entry.ts"), { ...options(dev), outDir: path.dirname(out), outPath: out });
  if (!r.ok) {
    fs.rmSync(out, { force: true });
    const lines = r.diagnostics.map((d) => `  ${d.code ?? ""} ${d.message} ${d.loc ? `${d.loc.file}:${d.loc.line}:${d.loc.col}` : ""}`);
    throw new Error(`${LANE}.${build}: ${r.diagnostics.length} diagnostics\n${lines.slice(0, 20).join("\n")}`);
  }
  return { file: out, bytes: fs.statSync(out).size, seconds: (performance.now() - t0) / 1000 };
}

/** Builds each of `builds` that is missing or older than its inputs; logs what it built. */
export async function ensureCompiled(builds, log = (line) => console.error(line)) {
  const newest = newestInput();
  for (const build of builds) {
    const out = modulePath(build);
    if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= newest) continue;
    log(`compiling ${LANE}.${build} (bench/build-wasm.mjs)`);
    const { bytes, seconds } = await compileBuild(build);
    log(`${LANE}.wasm (${build}): ${(bytes / 1024).toFixed(1)} KB in ${seconds.toFixed(1)} s`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const at = process.argv.indexOf("--builds");
  const builds = at === -1 ? COMPILED_BUILDS : process.argv[at + 1].split(",");
  const dev = process.argv.includes("--dev");
  let failed = false;
  for (const build of builds) {
    try {
      const { file, bytes, seconds } = await compileBuild(build, { dev });
      console.log(`${path.relative(process.cwd(), file)}: ${(bytes / 1024).toFixed(1)} KB in ${seconds.toFixed(1)} s`);
    } catch (e) {
      failed = true;
      console.error(String(e instanceof Error ? e.message : e));
    }
  }
  process.exit(failed ? 1 : 0);
}
