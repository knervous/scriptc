#!/usr/bin/env node
// Builds the scriptw demo site into dist/: the homepage, and one page per example with two builds of the same bundle.
//
//   node npm/wasmgc/site/build.mjs [--only react,vue] [--profile] [--options '<json>'] [--dist <dir>]
//
// Variants for comparing builds (bench.mjs): --profile runs scriptw project-gen on each example first (its bundle,
// explored in Chrome to saturation; output in .build/profiles/<id>/, unchanged runs skip) and builds with it.
// --options merges compile options. --dist writes the site elsewhere.
//
// Each example is bundled once by esbuild (its framework included, production settings). The JS build is that bundle
// minified; the WebAssembly build is the same bundle compiled by this repository's compiler, the one the scriptw package
// ships, as a release build (no runtime fences, wasm-opt -O2). The page loads the compiler's browser host, the module
// `scriptw/host` exports, bundled into one file.
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const argv = process.argv.slice(2);
const dist = argv.includes("--dist") ? path.resolve(argv[argv.indexOf("--dist") + 1]) : path.join(here, "dist");
const profiled = argv.includes("--profile");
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

const bundleOptions = (example, minify) => ({
  entryPoints: [path.join(here, "examples", example.entry)], bundle: true, format: "esm", platform: "browser", target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' }, conditions: ["browser", "wasmgc"], plugins: [solidJsx], jsx: "automatic",
  // A bundle with no imports or exports would read as a classic script; the example is a module.
  footer: { js: "export {};" }, minify, legalComments: minify ? "none" : "inline", logLevel: "error", absWorkingDir: here,
});

/** project-gen over an example (the program the WebAssembly build compiles), with the build's own options. */
async function profileOf(example, entry) {
  const { runProjectGen } = await import(compilerEntry);
  const out = path.join(work, "profiles", example.id);
  await runProjectGen({ entry, out, deps: "separate", compile: { conditions: ["wasmgc"], experimentalTsNativeAny: true, interfaceClassArms: true,
    experimentalPageBuffersStayPage: true, ...(example.typed?.npmStatic?.length ? { npmStatic: example.typed.npmStatic } : {}) } }, { log: (l) => console.log(`  ${example.id}: ${l}`) });
  return out;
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
  const t0 = performance.now();
  const typed = example.typed;
  const result = await compile(typed ? path.join(here, "examples", example.entry) : bundle, {
    outputKind: "wasmgc", outDir: path.join(scratch, "gen"), outPath: path.join(scratch, "app.wasm"),
    browser: true, dynModel: "native", conditions: ["wasmgc"], capabilities: "auto",
    experimentalTsNativeAny: true, interfaceClassArms: true, experimentalPageBuffersStayPage: true, release: true, optimization: "release",
    ...(typed?.npmStatic?.length ? { npmStatic: typed.npmStatic } : {}),
    // A profiled variant: what project-gen saw running the example.
    ...(profiled ? { profile: await profileOf(example, typed ? path.join(here, "examples", example.entry) : bundle) } : {}),
    ...extraOptions,
  });
  if (!result.ok) {
    for (const d of result.diagnostics ?? []) console.error(`  ${example.id}: ${String(d.message).slice(0, 400)}`);
    throw new Error(`${example.id}: the release build refused (above)`);
  }
  // Every module ships as a release build optimized by wasm-opt -O2: the compiler's own receipt must say so.
  const optimizer = JSON.parse(fs.readFileSync(path.join(scratch, "app.wasm.manifest.json"), "utf8")).optimizer;
  const ran = optimizer?.runs?.some((run) => run.args?.includes("-O2"));
  if (optimizer?.level !== 2 || !ran) throw new Error(`${example.id}: the module was not optimized with wasm-opt -O2 (${JSON.stringify(optimizer)?.slice(0, 200)})`);
  const build = `release · wasm-opt -O2 (binaryen ${/binaryen-version_(\d+)/.exec(optimizer.tool?.native ?? "")?.[1] ?? "?"})`;
  // The module ships gzipped (the page unpacks it with DecompressionStream), so its download is the gzip size on any host.
  const wasm = fs.readFileSync(path.join(scratch, "app.wasm"));
  const wasmGz = zlib.gzipSync(wasm, { level: 9 });
  fs.writeFileSync(path.join(out, "app.wasm.gz"), wasmGz);
  const js = fs.readFileSync(path.join(out, "app.js"));
  const sizes = { js: js.length, jsGz: zlib.gzipSync(js, { level: 9 }).length, wasm: wasm.length, wasmGz: wasmGz.length };
  const k = (n) => `${(n / 1024).toFixed(0).padStart(5)} KB`;
  console.log(`${example.id.padEnd(8)} js ${k(sizes.js)} (gz ${k(sizes.jsGz)})   wasm ${k(sizes.wasm)} (gz ${k(sizes.wasmGz)})   ${build}   (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  return { ...example, typed: !!typed, sizes, build, versions: Object.fromEntries(example.packages.map((p) => [p, versionOf(p)])) };
}

fs.mkdirSync(dist, { recursive: true });
if (profiled) fs.mkdirSync(path.join(work, "profiles"), { recursive: true });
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
console.log(`site: ${list.length} examples in ${path.relative(process.cwd(), dist)}`);
