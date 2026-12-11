// The gate's page-imports check (page-imports.mjs): nothing a web page loads from scriptw imports a Node built-in. The
// gate's other runs load the page host in Node, where `node:fs` resolves, so a page that cannot start passes there.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { pageEntries, walkPageImports } from "./page-imports.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

test("nothing a page loads imports a Node built-in", () => {
  const { modules, problems, unresolved } = walkPageImports();
  assert.deepEqual(unresolved, []);
  assert.deepEqual(problems.map((p) => p.text), [], "a page-loaded module imports a Node built-in (entry -> ... -> import)");
  assert.ok(modules > pageEntries.length, `walked ${modules} modules`);
});

test("the walk names the chain to each Node built-in a page would load, and nothing else", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scriptw-page-imports-"));
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  try {
    write("npm/wasmgc/lib/entry.mjs", 'export { run } from "../packages/compiler/dist/run.js";\n');
    write("packages/compiler/src/run.ts", [
      'import type { Stats } from "node:fs";', // erased
      'import { type Shape } from "./shape.js";', // still loads ./shape (verbatimModuleSyntax)
      'export * from "./reexport.js";',
      'export const run = async (s?: Stats, h?: Shape) => (await import("./lazy.js")).lazy;',
      'const os = () => import("node:os");', // a dynamic built-in: runs only where called
      "",
    ].join("\n"));
    write("packages/compiler/src/shape.ts", 'import { readFile } from "fs/promises";\nexport type Shape = typeof readFile;\n');
    write("packages/compiler/src/reexport.ts", 'import {\n  posix,\n} from "node:path";\nexport const join = posix.join;\n');
    write("packages/compiler/src/lazy.ts", 'import "path";\nexport const lazy = 1;\n');
    const { problems, unresolved } = walkPageImports(root, ["npm/wasmgc/lib/entry.mjs"]);
    assert.deepEqual(unresolved, []);
    const via = "npm/wasmgc/lib/entry.mjs -> packages/compiler/src/run.ts";
    assert.deepEqual(problems.map((p) => p.text).sort(), [
      `${via} -> packages/compiler/src/lazy.ts -> path`,
      `${via} -> packages/compiler/src/reexport.ts -> node:path`,
      `${via} -> packages/compiler/src/shape.ts -> fs/promises`,
    ]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("every page-loaded export of the package, the Electron host bundle and the site's host are entries", () => {
  const entries = pageEntries.map(([e]) => e);
  const { exports } = JSON.parse(fs.readFileSync(path.join(repo, "npm/wasmgc/package.json"), "utf8"));
  for (const [key, value] of Object.entries(exports)) {
    if (key === "." || key === "./package.json") continue; // the compiler's API (Node) and the manifest
    const target = value.default;
    const name = path.basename(target).replace(/(\.engine)?\.mjs$/, "");
    const covered = target.startsWith("./lib/") ? entries.includes(`npm/wasmgc/${target.slice(2)}`)
      : target.endsWith(".engine.mjs") ? entries.includes(`packages/intrinsics/${path.basename(target)}`)
      : entries.some((e) => e.endsWith(`/${name}.ts`) || e.endsWith(`/${name}.intrinsics.ts`));
    assert.ok(covered, `${key} (${target}) has no entry in page-imports.mjs`);
  }
  const electronHost = fs.readFileSync(path.join(repo, "packages/compiler/scripts/electron-host.mjs"), "utf8");
  assert.match(electronHost, /"host-entry\.js"/);
  assert.ok(entries.includes("packages/compiler/src/electron/host-entry.ts"));
  const site = fs.readFileSync(path.join(repo, "npm/wasmgc/site/build.mjs"), "utf8");
  assert.match(site, /packages\/compiler\/dist\/backend\/wasmgc\/host\.js/);
  assert.ok(entries.includes("packages/compiler/src/backend/wasmgc/host.ts"));
});
