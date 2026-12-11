// The gate's release-paths check: fixtures built as the production lane builds them in release mode (strict release,
// gate-check.mjs compileOptions) name no folder of the machine that built them, byte for byte (namedMachineFolder: the
// repository's, as given and as its real path, and the home folder), while their runtime text still names modules and
// sites from the repository (CompileBaseOptions.sourceTextRoot's release default). The quick gate builds dev modules
// only; this builds three fixtures' release modules: a program's own dynamic import, a package compiled in from its
// node_modules, and a value checked from the page.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { compileOptions, here, laneSettings, namedMachineFolder } from "./gate-check.mjs";

const { compile } = await import(pathToFileURL(path.resolve(here, "../../packages/compiler/dist/index.js")).href);
const lane = laneSettings({ production: true });
const fixtures = ["dynamic-import-program", "npm-promise-array-dyn", "array-index-page-number"];

/** Every string constant a module carries: its imports from module "'" (each name is the text). */
function stringConstants(bytes) {
  const module = new WebAssembly.Module(bytes, { builtins: ["js-string"] });
  return WebAssembly.Module.imports(module).filter((i) => i.module === "'").map((i) => i.name);
}

for (const name of fixtures) {
  test(`${name}: its release module names no folder of the machine that built it`, async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "scriptc-release-paths-"));
    try {
      const wasm = path.join(out, `${name}.wasm`);
      const r = await compile(path.join(here, "fixtures", `${name}.ts`), compileOptions(lane, { outDir: out, outPath: wasm, mode: "release" }));
      assert.equal(r.ok, true, JSON.stringify(r.diagnostics ?? []).slice(0, 400));
      assert.equal(namedMachineFolder(wasm), null);
      if (name === "dynamic-import-program") {
        assert.ok(stringConstants(fs.readFileSync(wasm)).includes("file:tests/wasmgc-browser/fixtures/dynamic-import-program-lib/block.ts"));
      }
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  });
}
