// Builds one LUI example as a static page, in one of three builds:
//   js      the example and LUI bundled as JavaScript (esbuild)
//   wasm    the example and LUI compiled to WasmGC by this repository's compiler, the DOM per call
//   stream  the same, with LUI's DOM module on the batched DOM stream (the `dom-stream` condition)
// The page is <dir>/index.html beside app.js or app.wasm. A compiled page loads the compiler's own host and, for the
// stream, LUI's DOM host, by their paths in this repository (/packages/...): serve.mjs and the examples test serve
// /packages/ from the repository. (In your own project, the host is the `scriptw/host` module of the scriptw package.)
//
//   import { buildExample } from "./build.mjs";  await buildExample("counter", "wasm", outDir)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const lui = path.resolve(here, "..");
export const repo = path.resolve(lui, "../..");
export const EXAMPLES = fs.readdirSync(here, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(here, e.name, "main.ts"))).map((e) => e.name).sort();
export const BUILDS = ["js", "wasm", "stream"];
/** What the server maps besides the page: the repository's packages (the compiler's host, LUI's DOM host). */
export const HOST_DIRS = { "/packages/": path.join(repo, "packages") };
const HOST = "/packages/compiler/dist/backend/wasmgc/host.js";
const DOM_HOST = "/packages/lui/src/stream/dom-stream/src/dom-host.js";

const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("tsx/package.json", { paths: [repo] }))("esbuild");

const page = (title, script) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<div id="app"></div>
<script type="module">
${script}
</script>
</body>
</html>
`;

/** The loader of a compiled page: the compiler's host instantiates the module and runs its top level. */
const loaders = {
  js: `import "./app.js";`,
  wasm: `import { instantiateWasmGc } from "${HOST}";
const bytes = new Uint8Array(await (await fetch("app.wasm")).arrayBuffer());
const app = await instantiateWasmGc(bytes, { error: (...x) => console.error(...x) });
await app.main();`,
  stream: `import { instantiateLinked } from "${HOST}";
import { createDomHost } from "${DOM_HOST}";
const bytes = new Uint8Array(await (await fetch("app.wasm")).arrayBuffer());
let memory;
const dom = createDomHost({ memory: () => memory });
const app = await instantiateLinked(bytes, { "": { error: (...x) => console.error(...x) } }, dom.imports);
memory = app.instance.exports.memory;
await app.modules[""].main();`,
};

/** Builds `name` in `build` into `outDir`; returns the page's path. */
export async function buildExample(name, build, outDir) {
  if (!EXAMPLES.includes(name)) throw new Error(`no example ${name} (have ${EXAMPLES.join(", ")})`);
  if (!BUILDS.includes(build)) throw new Error(`no build ${build} (have ${BUILDS.join(", ")})`);
  const src = path.join(here, name);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const style = path.join(src, "style.css");
  fs.copyFileSync(fs.existsSync(style) ? style : path.join(here, "style.css"), path.join(outDir, "style.css"));
  if (build === "js") {
    await esbuild.build({
      entryPoints: [path.join(src, "main.ts")], outfile: path.join(outDir, "app.js"), bundle: true, format: "esm",
      platform: "browser", target: "es2022", logLevel: "warning", minify: true,
      // LUI's TypeScript sources, as the compiler reads them (the `wasmgc` condition also picks the page DOM module).
      alias: { "@scriptw/lui": path.join(lui, "src/index.ts") }, conditions: ["wasmgc"],
    });
  } else {
    // The example as a user's project would see it: `@scriptw/lui` and LUI's DOM module (`#dom`) by path.
    const rel = (p) => path.relative(outDir, p).split(path.sep).join("/");
    fs.writeFileSync(path.join(outDir, "tsconfig.json"), JSON.stringify({ compilerOptions: {
      target: "es2022", module: "esnext", moduleResolution: "bundler", strict: true, allowImportingTsExtensions: true,
      noEmit: true, lib: ["es2022", "dom", "dom.iterable"], skipLibCheck: true, types: [],
      paths: { "@scriptw/lui": [rel(path.join(lui, "src/index.ts"))], "#dom": [rel(path.join(lui, "src", build === "stream" ? "dom-stream.ts" : "dom.ts"))] },
    } }, null, 1));
    fs.writeFileSync(path.join(outDir, "entry.ts"), `import "${rel(path.join(src, "main.ts"))}";\n`);
    const { compile } = await import(path.join(repo, "packages/compiler/dist/index.js"));
    // As `scriptw build main.ts --browser` compiles a page program: the native object model for its dynamic values.
    const r = await compile(path.join(outDir, "entry.ts"), { outputKind: "wasmgc", outDir, outPath: path.join(outDir, "app.wasm"), browser: true, dynModel: "native" });
    if (!r.ok) throw new Error(`${name} (${build}): ${r.diagnostics.map((d) => d.message).join("\n")}`);
  }
  const file = path.join(outDir, "index.html");
  fs.writeFileSync(file, page(`LUI ${name} (${build})`, loaders[build]));
  return file;
}
