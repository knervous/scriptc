#!/usr/bin/env node
// Builds the scriptw demo site into dist/: the homepage, and one page per example with two builds of the same program.
//
//   node npm/wasmgc/site/build.mjs [--only react,vue] [--before] [--no-project-gen] [--options '<json>'] [--dist <dir>]
//
// Each example is bundled once by esbuild (its framework included, production settings). The JS build is that bundle
// minified. The WebAssembly build is made in two steps, as the scriptw package documents for any app:
//
//   1. scriptw project-gen with the migration assistant (migrate assume, apply overlay): a recording build of the program
//      runs in headless Chrome, explored until no new code is reached; the types it saw at each untyped site become
//      typed copies of the modules (each edit kept only where the program still type-checks). Output in
//      .build/profiles/<id>/ (report.html, assistant.json); a run whose inputs are unchanged does nothing.
//   2. The release build with that directory as its profile (`scriptw build --profile`): this repository's compiler, the
//      one the scriptw package ships, no runtime fences, wasm-opt -O2.
//
// The program compiled is the bundle, or for a typed example its own TypeScript with `npmStatic` packages compiled in.
// --before also builds the plain release build (no project-gen) into examples/<id>/before/, which the page offers as a
// third build to compare (?mode=before). --no-project-gen makes the plain build the page's WebAssembly build.
// --options merges compile options. --dist writes the site elsewhere. The page loads the compiler's browser host, the
// module `scriptw/host` exports, bundled into one file.
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const argv = process.argv.slice(2);
const dist = argv.includes("--dist") ? path.resolve(argv[argv.indexOf("--dist") + 1]) : path.join(here, "dist");
// project-gen is the default; --profile, its old opt-in, is accepted and changes nothing.
const projectGenOn = !argv.includes("--no-project-gen");
const before = argv.includes("--before");
const extraOptions = argv.includes("--options") ? JSON.parse(argv[argv.indexOf("--options") + 1]) : {};
const work = path.join(here, ".build");
const require = createRequire(path.join(here, "package.json"));
const esbuild = require("esbuild");
const babel = require("@babel/core");
const compilerEntry = path.join(repo, "packages/compiler/dist/index.js");
if (!fs.existsSync(compilerEntry)) throw new Error("no compiler build: run `pnpm install && pnpm -r build` at the repository root");
const { compile } = await import(compilerEntry);
const scriptwVersion = JSON.parse(fs.readFileSync(path.join(here, "../package.json"), "utf8")).version;
const versionOf = (pkg) => JSON.parse(fs.readFileSync(path.join(here, "node_modules", pkg, "package.json"), "utf8")).version;

/** The examples, in the order the site lists them. `packages` are what the bundle carries besides the example. With
 * `typed`, the WebAssembly build compiles the example's own TypeScript (its types kept) with `npmStatic` packages compiled
 * in from npm, instead of compiling the bundle (Math.sin, cos and tan are the page's own, the compiler's browser default). */
export const EXAMPLES = [
  { id: "vanilla", title: "Plain DOM", group: "ui", entry: "vanilla/main.ts", packages: [],
    blurb: "No framework: the browser's own DOM calls, straight from TypeScript. The baseline the others are measured against." },
  { id: "lui", title: "LUI", group: "ui", entry: "lui/main.tsx", packages: ["@scriptw/lui"], typed: {},
    blurb: "scriptw's own UI library: a model, messages, a pure update and a view, written to compile well." },
  { id: "solid", title: "Solid", group: "ui", entry: "solid/main.tsx", packages: ["solid-js"],
    blurb: "Signals and fine-grained updates. JSX goes through Solid's own compiler before scriptw sees it." },
  { id: "preact", title: "Preact", group: "ui", entry: "preact/main.ts", packages: ["preact"],
    blurb: "React's component model in a small virtual DOM: components and hooks, unchanged." },
  { id: "react", title: "React", group: "ui", entry: "react/main.ts", packages: ["react", "react-dom"],
    blurb: "React 19 with hooks and memoised rows, React and React DOM compiled in with the app." },
  { id: "vue", title: "Vue", group: "ui", entry: "vue/main.ts", packages: ["vue"],
    blurb: "Vue 3's reactivity and virtual DOM through a render function, the runtime compiled in with the app." },
  { id: "lite", title: "Babylon Lite + LUI", group: "3d", entry: "lite/main.tsx", packages: ["@babylonjs/lite", "@scriptw/lui"],
    typed: { npmStatic: ["@babylonjs/lite"] },
    blurb: "A WebGPU scene with a LUI control panel over it: thousands of cubes whose heights are recomputed every frame, an orbit camera, and live numbers." },
  { id: "cubes-simd", title: "Babylon Lite Cube Field (SIMD)", group: "3d", entry: "cubes-simd/main.tsx", packages: ["@babylonjs/lite", "@scriptw/lui"],
    typed: { npmStatic: ["@babylonjs/lite"] },
    blurb: "Up to 40,000 spinning cubes whose matrices are recomposed every frame: 120,000 4×4 products in batches, which the WebAssembly build runs in four f32 SIMD lanes." },
  { id: "three", title: "three.js Accretion Disk (SIMD)", group: "3d", entry: "three/main.tsx", packages: ["three", "@scriptw/lui"],
    // The page needs WebGPU, as every 3D example here does: the WebGL fallback, which project-gen lists among the
    // classes that never ran, is left out of the module (an intrinsics manifest's leaveOut).
    typed: { npmStatic: ["three"], intrinsics: "three/webgpu-only.intrinsics.json" },
    blurb: "Up to 100,000 metal shards orbiting a glowing core in three.js's WebGPU renderer, lit by an environment map built in code. Every shard's matrix is recomposed each frame: 200,000 4×4 products in SIMD batches." },
  // The scene is drawn by ThreeNative's engine module in both builds (examples/threenative, link.mjs). The JS build runs
  // js.ts on the engine's own JavaScript facade; the WebAssembly build links the compiled scene with the engine module.
  { id: "threenative", title: "ThreeNative Engine Swarm", group: "3d", entry: "threenative/main.ts", js: "threenative/js.ts", packages: ["threenative"],
    linked: "threenative", sources: ["threenative/js.ts", "threenative/page.ts", "threenative/host.c"],
    credit: `Rendered by the ThreeNative engine (<a href="https://github.com/ThreeNativeHQ/threenative-engine" target="_blank" rel="noopener">github.com/ThreeNativeHQ/threenative-engine</a>, MIT): its C++ renderer compiled to WebAssembly, drawing through WebGPU. Both builds load the same engine module from the <code>threenative</code> package, unchanged.`,
    blurb: "Up to 5,000 meshes circling a torus knot, drawn by ThreeNative's engine module in both builds. In JS the scene calls the engine through ThreeNative's own JavaScript facade; in WASM scriptw compiles the same scene against classes generated from ThreeNative's catalog and links it with the engine module: its calls into the engine go wasm to wasm, and positions and rotations are written straight into the engine's memory, as the facade writes them." },
];

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;

/** JSX for Solid goes through babel-preset-solid, as a Solid app's own build runs it. */
const solidJsx = {
  name: "solid-jsx",
  setup(build) {
    // Solid's JSX compiles through its own Babel preset; every other .tsx (LUI's) through esbuild's automatic runtime.
    build.onLoad({ filter: /examples[\\/]solid[\\/].*\.tsx$/ }, async (a) => {
      const source = await fs.promises.readFile(a.path, "utf8");
      const out = await babel.transformAsync(source, {
        filename: a.path, babelrc: false, configFile: false,
        presets: [[require.resolve("babel-preset-solid"), { generate: "dom" }], [require.resolve("@babel/preset-typescript"), {}]],
      });
      return { contents: out.code, loader: "js" };
    });
  },
};

/** The ThreeNative example's JS build: `three`, `three/webgpu` and `three/tsl` are the engine's facade, which the page
 * loads from the threenative package's engine folder (copied to /vendor/threenative/engine/ beside the pages). */
const THREENATIVE_ENGINE = "/vendor/threenative/engine";
const threeNativeFacade = {
  name: "threenative-facade",
  setup(build) {
    build.onResolve({ filter: /^three(\/webgpu|\/tsl)?$/ }, (a) => ({ path: `${THREENATIVE_ENGINE}/${a.path.replace("/", "-")}.mjs`, external: true }));
  },
};

const bundleOptions = (example, minify) => ({
  entryPoints: [path.join(here, "examples", example.js ?? example.entry)], bundle: true, format: "esm", platform: "browser", target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' }, conditions: ["browser", "wasmgc"], plugins: [solidJsx, ...(example.linked === "threenative" ? [threeNativeFacade] : [])], jsx: "automatic",
  // A bundle with no imports or exports would read as a classic script; the example is a module.
  footer: { js: "export {};" }, minify, legalComments: minify ? "none" : "inline", logLevel: "error", absWorkingDir: here,
});

/** The compile options the example's program is built with, by project-gen's recording build and the release build. */
const programOptions = (example) => ({
  conditions: ["wasmgc"], experimentalTsNativeAny: true, interfaceClassArms: true, experimentalPageBuffersStayPage: true,
  ...(example.typed?.npmStatic?.length ? { npmStatic: example.typed.npmStatic } : {}),
  ...(example.typed?.intrinsics ? { intrinsics: path.join(here, "examples", example.typed.intrinsics) } : {}),
});

/** scriptw project-gen with the migration assistant over an example's program: explored in headless Chrome, its observed
 * types written as typed copies (an overlay the release build reads). Types come from installed packages only (no
 * network). Answers the directory and what the run measured. */
async function projectGenOf(example, entry) {
  const { runProjectGen } = await import(compilerEntry);
  const out = path.join(work, "profiles", example.id);
  const t0 = performance.now();
  const result = await runProjectGen({ entry, out, deps: "separate", types: "installed", migrate: "assume", apply: "overlay", report: "write",
    compile: programOptions(example) }, { log: (l) => console.log(`  ${example.id}: ${l}`) });
  const read = (name) => { const file = path.join(out, name); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null; };
  const assistant = read("assistant.json"), report = read("report.json");
  const measure = assistant?.measure;
  const exploration = report?.exploration;
  // What the run applied: typed edits (a migration rule's, or a type in a TypeScript copy of a JavaScript module) and the
  // modules they are in. The program's own dynamic sites are those with a place in its source; the generated code's
  // (dispatchers for untyped reads) are counted apart.
  const copies = (assistant?.copies ?? []).filter((c) => !c.withheld);
  const edits = (assistant?.edits?.kept?.length ?? 0) + copies.reduce((n, c) => n + c.kept.length, 0);
  const modules = new Set([...(assistant?.edits?.kept ?? []).map((e) => e.file), ...copies.map((c) => c.file)]).size;
  return {
    out,
    upToDate: !!result.upToDate,
    seconds: result.upToDate ? null : (performance.now() - t0) / 1000,
    dynamicSites: measure ? { before: measure.before.dynamicSites, after: measure.after.dynamicSites } : null,
    generatedSites: measure?.before?.generatedSites ?? null,
    edits, modules,
    withheld: assistant?.withheld ? { planned: assistant.withheld.edits + assistant.withheld.copies, measured: assistant.withheld.measured.dynamicSites } : null,
    functions: exploration ? { reached: exploration.reached, total: exploration.functions } : null,
    exploreMs: report?.ms?.explore ?? null,
  };
}

/** One release build of the example's program into `scratch`: answers the module's bytes and the build's line. */
async function releaseBuild(example, program, scratch, profile, linkOptions = {}) {
  fs.mkdirSync(scratch, { recursive: true });
  const result = await compile(program, {
    outputKind: "wasmgc", outDir: path.join(scratch, "gen"), outPath: path.join(scratch, "app.wasm"),
    browser: true, dynModel: "native", capabilities: "auto", release: true, optimization: "release",
    ...programOptions(example),
    ...(profile ? { profile } : {}),
    ...linkOptions,
    ...extraOptions,
  });
  if (!result.ok) {
    for (const d of result.diagnostics ?? []) console.error(`  ${example.id}: ${String(d.message).replace(/ \[SC\d+ at [^\]]*\]/, "").slice(0, 400)}${d.loc?.file ? ` (${path.relative(here, d.loc.file)} at ${d.loc.start})` : ""}`);
    throw new Error(`${example.id}: the release build refused (above)`);
  }
  // A profile's typed copies count only while their sources are unchanged: a stale one would be silently ignored.
  const stale = result.overlay?.stale ?? [];
  if (stale.length) throw new Error(`${example.id}: project-gen's copies are stale (${stale.slice(0, 3).join(", ")}): rerun project-gen`);
  // The run's guards (member and field sites) count only for the text it compiled: most of them left out is a silent no-op.
  const seen = result.observed;
  if (seen && seen.left > seen.used) console.warn(`  ${example.id}: warning: ${seen.left} of the run's ${seen.used + seen.left} sites were left out (${[...seen.staleFiles, ...seen.missingFiles].slice(0, 3).join(", ")}): rerun project-gen`);
  else if (seen) console.log(`  ${example.id}: ${seen.used} of the run's sites guard the build${seen.left ? `, ${seen.left} left out` : ""}`);
  // Every module ships as a release build optimized by wasm-opt -O2: the compiler's own receipt must say so.
  const optimizer = JSON.parse(fs.readFileSync(path.join(scratch, "app.wasm.manifest.json"), "utf8")).optimizer;
  const ran = optimizer?.runs?.some((run) => run.args?.includes("-O2"));
  if (optimizer?.level !== 2 || !ran) throw new Error(`${example.id}: the module was not optimized with wasm-opt -O2 (${JSON.stringify(optimizer)?.slice(0, 200)})`);
  const build = `release · wasm-opt -O2 (binaryen ${/binaryen-version_(\d+)/.exec(optimizer.tool?.native ?? "")?.[1] ?? "?"})`;
  return { wasm: fs.readFileSync(path.join(scratch, "app.wasm")), build, read: result.overlay?.used?.length ?? 0 };
}

async function buildExample(example) {
  const out = path.join(dist, "examples", example.id);
  const scratch = path.join(work, example.id);
  fs.rmSync(out, { recursive: true, force: true });
  fs.rmSync(scratch, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(scratch, { recursive: true });
  const bundle = path.join(scratch, "bundle.js");
  await esbuild.build({ ...bundleOptions(example, false), outfile: bundle });
  await esbuild.build({ ...bundleOptions(example, true), outfile: path.join(out, "app.js") });
  const typed = example.typed;
  // A linked example compiles the entry its link steps write, against an engine module the page loads (link.mjs). Its
  // scene is typed TypeScript already, and project-gen's recording build cannot load the engine: no project-gen.
  const linked = example.linked === "threenative" ? await linkThreeNative(example, scratch, out) : null;
  const program = linked ? linked.program : typed ? path.join(here, "examples", example.entry) : bundle;
  const t0 = performance.now();
  const projectGen = projectGenOn && !linked ? await projectGenOf(example, program) : null;
  const t1 = performance.now();
  const main = await releaseBuild(example, program, path.join(scratch, "release"), projectGen?.out, linked?.options);
  const t2 = performance.now();
  // The module ships gzipped (the page unpacks it with DecompressionStream), so its download is the gzip size on any host.
  const wasmGz = zlib.gzipSync(main.wasm, { level: 9 });
  fs.writeFileSync(path.join(out, "app.wasm.gz"), wasmGz);
  const js = fs.readFileSync(path.join(out, "app.js"));
  const sizes = { js: js.length, jsGz: zlib.gzipSync(js, { level: 9 }).length, wasm: main.wasm.length, wasmGz: wasmGz.length };
  // The plain release build, for the page's third build: what the module is without project-gen.
  // When project-gen changed nothing the module compiles to the same bytes: the page says so instead of offering a copy.
  let unchanged = false;
  if (before && projectGen) {
    const plain = await releaseBuild(example, program, path.join(scratch, "before"), null);
    unchanged = plain.wasm.equals(main.wasm);
    if (!unchanged) {
      const plainGz = zlib.gzipSync(plain.wasm, { level: 9 });
      fs.mkdirSync(path.join(out, "before"), { recursive: true });
      fs.writeFileSync(path.join(out, "before", "app.wasm.gz"), plainGz);
      sizes.before = { wasm: plain.wasm.length, wasmGz: plainGz.length };
    }
  }
  const k = (n) => `${(n / 1024).toFixed(0).padStart(5)} KB`;
  const secs = (a, b) => `${((b - a) / 1000).toFixed(1)} s`;
  console.log(`${example.id.padEnd(10)} js ${k(sizes.js)} (gz ${k(sizes.jsGz)})   wasm ${k(sizes.wasm)} (gz ${k(sizes.wasmGz)})${sizes.before ? `   before ${k(sizes.before.wasm)} (gz ${k(sizes.before.wasmGz)})` : unchanged ? "   before: the same bytes" : ""}   ${main.build}`
    + `   (${projectGen ? `project-gen ${projectGen.upToDate ? "up to date" : secs(t0, t1)}, ${main.read} typed copies read, ` : ""}build ${secs(t1, t2)})`);
  if (projectGen?.dynamicSites) console.log(`${"".padEnd(10)} the program's dynamic sites ${projectGen.dynamicSites.before} as written, ${projectGen.dynamicSites.after} with project-gen's edits (${projectGen.edits} applied${projectGen.withheld ? `; none applied: they gave ${projectGen.withheld.measured}` : ""}); ${projectGen.generatedSites ?? "?"} more in generated code`);
  const { out: _dir, upToDate: _fresh, seconds: _s, ...measured } = projectGen ?? {};
  return { ...example, typed: !!(typed || linked), sizes, build: main.build, projectGen: projectGen ? { ...measured, copiesRead: main.read, ...(unchanged ? { unchanged } : {}) } : null,
    ...(linked ? { engine: linked.engine } : {}),
    versions: Object.fromEntries(example.packages.map((p) => [p, versionOf(p)])) };
}

/** The ThreeNative example's link steps (examples/threenative/link.mjs), and what its page loads besides the module:
 * the engine folder of the threenative package (/vendor/threenative/engine/, the JS build's facade and the engine
 * module both builds run), shim.wasm, and the page code that links them (engine-host.js, from page.ts). */
async function linkThreeNative(example, scratch, out) {
  const { prepare, engineFiles } = await import(path.join(here, "examples/threenative/link.mjs"));
  const engineDir = path.join(here, "node_modules/threenative/dist/engine");
  const files = engineFiles(engineDir);
  const linked = prepare({ site: here, repo, scratch: path.join(scratch, "link") });
  fs.cpSync(engineDir, path.join(dist, THREENATIVE_ENGINE), { recursive: true });
  fs.writeFileSync(path.join(out, "shim.wasm"), linked.shim);
  await esbuild.build({ entryPoints: [path.join(here, "examples/threenative/page.ts")], bundle: true, format: "esm", platform: "browser", target: "es2022",
    minify: true, logLevel: "error", outfile: path.join(out, "engine-host.js") });
  const base = `/examples/${example.id}`;
  return { ...linked, engine: { host: `${base}/engine-host.js`, shim: `${base}/shim.wasm`, glue: `${THREENATIVE_ENGINE}/${files.glue}`, wasm: `${THREENATIVE_ENGINE}/${files.wasm}`, exports: files.exports } };
}

fs.mkdirSync(dist, { recursive: true });
if (projectGenOn) fs.mkdirSync(path.join(work, "profiles"), { recursive: true });
const manifestPath = path.join(work, "manifest.json");
const previous = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};
const built = {};
for (const example of EXAMPLES) {
  // An example this run does not build keeps its last build's sizes and versions; its title, blurb and the rest come
  // from the list above, so renaming one needs no rebuild.
  if (only && !only.includes(example.id)) { if (previous[example.id]) built[example.id] = { ...previous[example.id], ...example, typed: previous[example.id].typed }; continue; }
  built[example.id] = await buildExample(example);
}
fs.mkdirSync(work, { recursive: true });
fs.writeFileSync(manifestPath, JSON.stringify(built, null, 1));

// The compiler's browser host (what `scriptw/host` exports) as one module.
await esbuild.build({
  entryPoints: [path.join(repo, "packages/compiler/dist/backend/wasmgc/host.js")], bundle: true, format: "esm",
  platform: "browser", target: "es2022", minify: true, logLevel: "error", outfile: path.join(dist, "host.js"),
});
await esbuild.build({
  entryPoints: [path.join(here, "src/shell.ts")], bundle: true, format: "esm", platform: "browser", target: "es2022",
  minify: true, logLevel: "error", outfile: path.join(dist, "shell.js"),
});
fs.copyFileSync(path.join(here, "src/site.css"), path.join(dist, "site.css"));
fs.copyFileSync(path.join(here, "src/favicon.svg"), path.join(dist, "favicon.svg"));
fs.copyFileSync(path.join(here, "src/_headers"), path.join(dist, "_headers"));

const { renderHome, renderExample, PROMO, promoIconName } = await import(path.join(here, "src/pages.mjs"));
if (PROMO?.icon) fs.copyFileSync(new URL(PROMO.icon, PROMO.dir), path.join(dist, promoIconName(PROMO)));
const { highlightTs } = await import(path.join(here, "src/highlight.mjs"));
/** An example's source for its page: the entry, then the files it imports by relative path (one level), each named as
 * a reader would find it (`examples/...`, or `scriptw/<name>` for the library's own modules), highlighted. */
const sourcesOf = (example) => {
  const entry = path.join(here, "examples", example.entry);
  const files = [entry];
  for (const match of fs.readFileSync(entry, "utf8").matchAll(/from "(\.{1,2}\/[^"]+\.tsx?)"/g)) files.push(path.resolve(path.dirname(entry), match[1]));
  for (const more of example.sources ?? []) files.push(path.join(here, "examples", more));
  return files.map((file) => {
    const intrinsic = /packages\/intrinsics\/([\w-]+)\.ts$/.exec(file);
    const name = intrinsic ? `scriptw/${intrinsic[1]}` : path.relative(here, file);
    return { name, html: highlightTs(fs.readFileSync(file, "utf8").replace(/\s+$/, "")) };
  });
};
const list = EXAMPLES.map((e) => built[e.id]).filter(Boolean);
const site = { scriptwVersion, examples: list };
fs.writeFileSync(path.join(dist, "index.html"), renderHome(site));
// (A page for an example this run did not build still gets written: in another --dist, its directory may not exist yet.)
for (const example of list) { fs.mkdirSync(path.join(dist, "examples", example.id), { recursive: true }); fs.writeFileSync(path.join(dist, "examples", example.id, "index.html"), renderExample(site, example, sourcesOf(example))); }
fs.writeFileSync(path.join(dist, "404.html"), renderHome(site));
// The project-gen walkthrough (src/walkthrough.mjs), from what project-gen/regen.mjs recorded running the tools.
{
  const { renderWalkthrough } = await import(path.join(here, "src/walkthrough.mjs"));
  const { inputsHash } = await import(path.join(here, "project-gen/regen.mjs"));
  const walkthrough = JSON.parse(fs.readFileSync(path.join(here, "project-gen/walkthrough.json"), "utf8"));
  if (walkthrough.scriptw !== scriptwVersion || walkthrough.inputs !== inputsHash())
    console.warn(`walkthrough: project-gen/walkthrough.json is stale (scriptw ${walkthrough.scriptw}, this is ${scriptwVersion}; inputs ${walkthrough.inputs === inputsHash() ? "unchanged" : "changed"}): rerun node project-gen/regen.mjs`);
  fs.mkdirSync(path.join(dist, "project-gen"), { recursive: true });
  fs.writeFileSync(path.join(dist, "project-gen/index.html"), renderWalkthrough(site, walkthrough));
  fs.copyFileSync(path.join(here, "src/walkthrough.css"), path.join(dist, "walkthrough.css"));
  await esbuild.build({ entryPoints: [path.join(here, "src/walkthrough-page.ts")], bundle: true, format: "esm", platform: "browser", target: "es2022",
    minify: true, logLevel: "error", outfile: path.join(dist, "walkthrough.js") });
}
// The Electron page (src/electron.mjs), from what electron/measure.mjs measured (electron/todometer.json).
if (fs.existsSync(path.join(here, "electron/todometer.json"))) {
  const { renderElectron } = await import(path.join(here, "src/electron.mjs"));
  const record = JSON.parse(fs.readFileSync(path.join(here, "electron/todometer.json"), "utf8"));
  if (record.native.scriptw !== scriptwVersion)
    console.warn(`electron: electron/todometer.json was measured with scriptw ${record.native.scriptw}, this is ${scriptwVersion}: rerun node electron/measure.mjs`);
  fs.mkdirSync(path.join(dist, "electron"), { recursive: true });
  fs.writeFileSync(path.join(dist, "electron/index.html"), renderElectron(site, record));
  fs.copyFileSync(path.join(here, "src/electron.css"), path.join(dist, "electron.css"));
  for (const shot of Object.values(record.shots ?? {})) fs.copyFileSync(path.join(here, "electron", shot), path.join(dist, "electron", shot));
}
console.log(`site: ${list.length} examples in ${path.relative(process.cwd(), dist)}`);
