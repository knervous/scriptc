// The build steps of the ThreeNative example's WebAssembly build (build.mjs calls prepare()): the scene compiled
// against ThreeNative's engine module instead of with a renderer compiled in.
//
//   1. three.js's math classes as value classes (scripts/bindings/three-math.mjs), from the installed three.
//   2. Classes for the engine's objects (scripts/bindings/generate.mjs), from ThreeNative's catalog (vendor/), and the
//      files that link them: the FFI manifest, the link contract and the C shim over tn_abi.h.
//   3. The entry: the generator's, plus the functions the page calls each frame (page.ts).
//   4. shim.wasm: the shim and host.c, built by clang for wasm32 as a position-independent module that page.ts places
//      inside the engine module. Any clang with the wasm32 target and wasm-ld do (CLANG, WASM_LD; Homebrew's llvm and
//      lld by default). No Emscripten: the engine module is ThreeNative's published build.
//   5. Where the engine's files are in the `threenative` package, and the export key of each name page.ts calls.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));

/** The engine functions page.ts and the shim call, by their C names (page.ts lists the same). */
const ENGINE_NAMES = ["tn_construct", "tn_invoke", "tn_get", "tn_set", "tn_set_callback", "tn_object_release", "tn_diagnostic_release",
  "tn_engine_version", "tn_context_create", "tnw_web_render", "tnw_web_init", "tnw_web_poll", "tnw_web_error", "tnw_web_host_abi",
  "tnw_web_renderer_state", "tnw_web_resize", "malloc", "free"];
/** The functions of the entry module the page calls (page.ts), besides the generator's dispatcher. */
const PAGE_EXPORTS = ["setup", "frame", "draw", "size"];

/** A tool from the environment, else the first of `candidates` that exists, else the name on PATH. */
function tool(env, name, candidates) {
  return process.env[env] ?? candidates.find((c) => fs.existsSync(c)) ?? name;
}

/** The engine module's glue and .wasm in the threenative package's engine folder, and the export key of each name. */
export function engineFiles(engineDir) {
  const find = (sub, pattern) => {
    const file = fs.readdirSync(path.join(engineDir, sub)).find((f) => pattern.test(f));
    if (!file) throw new Error(`threenative: no ${pattern} in ${path.join(engineDir, sub)}`);
    return `${sub}/${file}`;
  };
  const glue = find("c", /^tn-native-engine-web-[\w-]+\.mjs$/), wasm = find("a", /^tn-native-engine-web-[\w-]+\.wasm$/);
  // The glue assigns each export to the module object under its C name: `t._tn_construct=e.Xb`.
  const keys = Object.fromEntries([...fs.readFileSync(path.join(engineDir, glue), "utf8").matchAll(/\b[\w$]+\._(\w+)=[\w$]+\.([\w$]+)\b/g)].map((m) => [m[1], m[2]]));
  const exports = Object.fromEntries(ENGINE_NAMES.map((name) => {
    if (!keys[name]) throw new Error(`threenative: the engine module's glue (${glue}) exports no ${name}`);
    return [name, keys[name]];
  }));
  return { glue, wasm, exports };
}

/** Writes the WebAssembly build's inputs into `scratch`: answers the program to compile, its extra compile options and
 * the shim module's bytes. `site` is the demo site's directory, `repo` the scriptw checkout. */
export function prepare({ site, repo, scratch }) {
  const gen = path.join(scratch, "gen");
  fs.mkdirSync(gen, { recursive: true });
  const run = (file, args) => execFileSync(process.execPath, [file, ...args], { cwd: scratch, stdio: ["ignore", "inherit", "inherit"] });
  // 1. three.js's math.
  run(path.join(repo, "scripts/bindings/three-math.mjs"), [path.join(site, "node_modules/three"), path.join(scratch, "support.ts")]);
  // 2. The bindings, from the example's config with its paths made absolute.
  const config = JSON.parse(fs.readFileSync(path.join(dir, "bindings.json"), "utf8"));
  const local = (file) => path.join(dir, file);
  Object.assign(config, {
    catalog: local(config.catalog), support: path.join(scratch, "support.ts"), parts: local(config.parts), ffi: local(config.ffi), link: local(config.link),
    declarations: path.join(site, "node_modules/@types/three"),
    compilerOptions: { ...config.compilerOptions, paths: Object.fromEntries(Object.entries(config.compilerOptions.paths).map(([k, v]) => [k, v.map(local)])) },
  });
  fs.writeFileSync(path.join(scratch, "bindings.json"), JSON.stringify(config, null, 1));
  run(path.join(repo, "scripts/bindings/generate.mjs"), [path.join(scratch, "bindings.json"), "--entry", local("main.ts"), "--out", gen]);
  // 3. The entry, and the link contract's exports.
  const main = path.relative(gen, local("main.js")).split(path.sep).join("/");
  fs.appendFileSync(path.join(gen, "entry.ts"), `
// The page's calls (examples/threenative/page.ts), added by link.mjs.
import { build, camera, resize, scene, update } from ${JSON.stringify(main)};
import { flush } from "./runtime.js";
declare function pageRender(scene: number, camera: number): number;
export function setup(count: number): void { build(count); }
export function frame(time: number): void { update(time); }
export function draw(): number { const status = pageRender(scene.handle.id, camera.handle.id); flush(); return status; }
export function size(width: number, height: number): void { resize(width, height); }
`);
  const link = JSON.parse(fs.readFileSync(path.join(gen, "link.json"), "utf8"));
  link.exports = [...new Set([...(link.exports ?? []), ...PAGE_EXPORTS])];
  fs.writeFileSync(path.join(gen, "link.json"), JSON.stringify(link, null, 2));
  // 4. shim.wasm.
  const clang = tool("CLANG", "clang", ["/opt/homebrew/opt/llvm/bin/clang", "/usr/local/opt/llvm/bin/clang"]);
  const wasmLd = tool("WASM_LD", "wasm-ld", ["/opt/homebrew/opt/lld/bin/wasm-ld", "/opt/homebrew/opt/llvm/bin/wasm-ld", "/usr/local/opt/lld/bin/wasm-ld"]);
  const objects = [path.join(gen, "shim.c"), local("host.c")].map((source) => {
    const object = path.join(scratch, `${path.basename(source, ".c")}.o`);
    execFileSync(clang, ["--target=wasm32", "-std=c11", "-O2", "-fPIC", "-fvisibility=default", "-ffreestanding", "-nostdlib", "-mbulk-memory",
      "-I", local("vendor"), "-I", gen, "-c", source, "-o", object], { stdio: "inherit" });
    return object;
  });
  const shim = path.join(scratch, "shim.wasm");
  execFileSync(wasmLd, ["--experimental-pic", "-shared", "-Bsymbolic", "--no-entry", "--unresolved-symbols=import-dynamic", "-o", shim, ...objects], { stdio: "inherit" });
  return {
    program: path.join(gen, "entry.ts"),
    options: { ffiProfilePath: path.join(gen, "ffi.json"), wasmLink: link },
    shim: fs.readFileSync(shim),
  };
}
