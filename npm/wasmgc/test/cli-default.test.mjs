// The command line's default build from a source checkout: `scriptw run` without --browser, a WasmGC module run under
// Node, which no lane of the WasmGC browser gate builds. Each sample under samples/ runs as Node runs it, as smoke.mjs
// checks the packed package, with the intrinsic libraries installed the way the package installs them: subpath exports
// whose `wasmgc` condition names the TypeScript source, beside its declarations (`types`) and JavaScript (`default`).
// A page program that imports the libraries compiles them in too: its module asks the page for no package.
//
//   node --test npm/wasmgc/test/cli-default.test.mjs        (scripts/gate.mjs runs it as the cli-default suite)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stageIntrinsics } from "../scripts/intrinsics.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, "../bin/cli.mjs");
const built = fs.existsSync(path.join(here, "../../../packages/compiler/dist/index.js"));
const skip = !built && "packages/compiler is not built";
const manifest = JSON.parse(fs.readFileSync(path.join(here, "../package.json"), "utf8"));
const samples = fs.readdirSync(path.join(here, "samples")).filter((f) => f.endsWith(".ts")).sort();

let dir = "";
const sh = (args) => spawnSync(process.execPath, args, { cwd: dir, encoding: "utf8", timeout: 120_000 });

before(() => {
  if (!built) return;
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-cli-default-")));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "cli-default", private: true, type: "module" }) + "\n");
  // The package as installed, its intrinsic libraries alone: the manifest's subpath exports that have a wasmgc source.
  const pkg = path.join(dir, "node_modules/scriptw");
  const exports = Object.fromEntries(Object.entries(manifest.exports).filter(([, target]) => typeof target === "object" && target.wasmgc));
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "scriptw", version: manifest.version, type: "module", exports }, null, 2) + "\n");
  assert.deepEqual(stageIntrinsics(path.join(pkg, "intrinsics")), []);
  for (const f of fs.readdirSync(path.join(here, "samples"))) fs.copyFileSync(path.join(here, "samples", f), path.join(dir, f));
});
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

for (const sample of samples) {
  test(`scriptw run ${sample} prints what Node prints`, { skip }, () => {
    const expectFile = path.join(here, "samples", sample.replace(/\.ts$/, ".expect.json"));
    const expect = fs.existsSync(expectFile) ? JSON.parse(fs.readFileSync(expectFile, "utf8")) : null;
    const oracle = sh([sample]);
    const run = sh([cli, "run", sample]);
    assert.equal(run.stdout, oracle.stdout, run.stderr);
    assert.equal(run.status, oracle.status, run.stderr);
    if (expect === null) assert.equal(run.stderr, oracle.stderr);
    else {
      assert.equal(run.status, expect.status);
      assert.ok(run.stderr.includes(expect.stderrIncludes), run.stderr);
    }
  });
}

test("a page program compiles the intrinsic libraries in and asks the page for no package", { skip }, () => {
  fs.writeFileSync(path.join(dir, "page-libs.ts"), [
    'import { sin } from "scriptw/math";',
    'import { mat4MulInto } from "scriptw/math3d";',
    "const a = new Float64Array(16), b = new Float64Array(16), d = new Float64Array(16);",
    "for (let i = 0; i < 16; i++) { a[i] = i + 1; b[i] = 16 - i; }",
    "mat4MulInto(d, 0, a, 0, b, 0);",
    'console.log(sin(0.5), d.join(","));',
    "",
  ].join("\n"));
  fs.writeFileSync(path.join(dir, "run-page.mjs"), [
    // The loader scriptw/host exports, from the checkout's compiler (lib/host.mjs finds it beside the packed package).
    `import { instantiateWasmGc } from ${JSON.stringify(pathToFileURL(path.join(here, "../../../packages/compiler/dist/backend/wasmgc/host.js")).href)};`,
    'import fs from "node:fs";',
    "const bytes = new Uint8Array(fs.readFileSync(process.argv[2]));",
    'const fromPage = WebAssembly.Module.imports(new WebAssembly.Module(bytes)).filter((i) => i.name.startsWith("island.")).map((i) => i.name);',
    "await (await instantiateWasmGc(bytes)).main();",
    'console.log(fromPage.length ? `from the page: ${fromPage.join(" ")}` : "compiled in");',
    "",
  ].join("\n"));
  const oracle = sh(["page-libs.ts"]);
  const build = sh([cli, "build", "page-libs.ts", "--browser", "-o", "page-libs.wasm"]);
  assert.equal(build.status, 0, build.stderr);
  const page = sh(["run-page.mjs", "page-libs.wasm"]);
  assert.equal(page.stderr, "");
  assert.equal(page.stdout, `${oracle.stdout}compiled in\n`);
});
