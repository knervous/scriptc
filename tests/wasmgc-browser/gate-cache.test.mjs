// The browser gate's caches may skip a run only when nothing that decides the run's result changed (gate-cache.mjs):
// every input of a key changes the key.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// The cache's directory is read when gate-cache.mjs loads: a fresh one for this test.
process.env.SCRIPTC_GATE_CACHE = fs.mkdtempSync(path.join(os.tmpdir(), "gate-cache-root-"));
const { cache, closureHash, forgetHashes, importClosure, oracleKeyParts, runKeyParts } = await import("./gate-cache.mjs");

/** The closure hash of `entry` in a directory holding `files`, then again after `change` rewrote some of them. */
function hashes(files, entry, change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate-cache-test-"));
  const write = (fs_) => { for (const [name, text] of Object.entries(fs_)) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); } };
  try {
    write(files);
    forgetHashes();
    const before = closureHash(path.join(dir, entry));
    const closure = importClosure(path.join(dir, entry));
    write(change);
    forgetHashes();
    return { before, after: closureHash(path.join(dir, entry)), closure };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test("a closure's hash follows every file the entry imports", () => {
  const files = { "main.ts": 'import { x } from "./lib/helper.ts";\nconsole.log(x);\n', "lib/helper.ts": 'export { y as x } from "./deep.ts";\n', "lib/deep.ts": "export const y = 1;\n" };
  const r = hashes(files, "main.ts", { "lib/deep.ts": "export const y = 2;\n" });
  assert.notEqual(r.before, r.after);
  assert.deepEqual(r.closure.files.map((f) => path.basename(f)).filter((f) => f.endsWith(".ts")).sort(), ["deep.ts", "helper.ts", "main.ts"]);
});

test("a closure's hash ignores a file the entry does not import", () => {
  const files = { "main.ts": 'import { x } from "./helper.ts";\nconsole.log(x);\n', "helper.ts": "export const x = 1;\n", "other.ts": "console.log(1);\n" };
  const r = hashes(files, "main.ts", { "other.ts": "console.log(2);\n" });
  assert.equal(r.before, r.after);
});

test("a closure's hash follows the package.json that decides a file's module type", () => {
  const r = hashes({ "main.js": "console.log(1);\n", "package.json": '{ "type": "module" }\n' }, "main.js", { "package.json": '{ "type": "commonjs" }\n' });
  assert.notEqual(r.before, r.after);
});

test("a computed import() widens the closure to the importing directory", () => {
  const files = { "main.ts": 'const n = "./x.ts";\nawait import(n);\n', "x.ts": "console.log(1);\n" };
  const r = hashes(files, "main.ts", { "x.ts": "console.log(2);\n" });
  assert.ok(r.closure.open.some((o) => o.startsWith("computed import()")));
  assert.notEqual(r.before, r.after);
});

test("a bare import follows the fixture's own packages (a node_modules directory below the workspace root)", () => {
  const files = { "main.ts": 'import { x } from "./main-lib/entry.ts";\nconsole.log(x);\n', "main-lib/entry.ts": 'export { x } from "pkg";\n',
    "main-lib/node_modules/pkg/package.json": '{ "name": "pkg", "main": "index.js" }\n', "main-lib/node_modules/pkg/index.js": "exports.x = 1;\n" };
  const r = hashes(files, "main.ts", { "main-lib/node_modules/pkg/index.js": "exports.x = 2;\n" });
  assert.ok(r.closure.open.some((o) => o.startsWith("local packages in ") && o.endsWith(path.join("main-lib", "node_modules"))));
  assert.notEqual(r.before, r.after);
});

const run = { wasmHash: "w", runtime: "r", nodeVersion: "v24.0.0", nodeFlags: ["--experimental-wasm-rab-integration"], env: null, cwd: "/c", source: "s" };

test("a run key changes with the module's bytes, the runner and prelude, Node, its flags, the environment, the directory and the fixture's closure", () => {
  const k = JSON.stringify(runKeyParts(run));
  for (const [field, value] of [["wasmHash", "w2"], ["runtime", "r2"], ["nodeVersion", "v24.0.1"], ["nodeFlags", []], ["env", { SCRIPTC_GATE_WORLD: "dom-only" }], ["cwd", "/d"], ["source", "s2"]]) {
    assert.notEqual(JSON.stringify(runKeyParts({ ...run, [field]: value })), k, `${field} must change the run key`);
  }
});

test("an oracle key changes with Node, its flags, the fixture's own flags, the prelude, the domain preload, the environment, the directory, the entry and its closure", () => {
  const o = { nodeVersion: "v24.0.0", nodeFlags: ["--a"], nodeArgs: [], prelude: "p", domainPreload: null, env: null, cwd: "/c", file: "/c/x.ts", closure: "h" };
  const k = JSON.stringify(oracleKeyParts(o));
  for (const [field, value] of [["nodeVersion", "v26.0.0"], ["nodeFlags", []], ["nodeArgs", ["--import", "tsx"]], ["prelude", "p2"], ["domainPreload", "d"], ["env", { X: "1" }], ["cwd", "/d"], ["file", "/c/y.ts"], ["closure", "h2"]]) {
    assert.notEqual(JSON.stringify(oracleKeyParts({ ...o, [field]: value })), k, `${field} must change the oracle key`);
  }
});

test("--no-cache reads only what this run wrote: a key two lanes share runs once, an earlier result never counts", () => {
  const earlier = cache("run");
  earlier.put("k-old", { outcome: "exit:0" });
  const since = Date.now() + 1000; // the run starts after k-old was written
  const fresh = cache("run", { read: { since } });
  assert.equal(fresh.get("k-old"), undefined);
  // Written during the run (its time at or after `since`): read back.
  fresh.put("k-new", { outcome: "exit:0" });
  fs.utimesSync(path.join(process.env.SCRIPTC_GATE_CACHE, "run", "k-new.json"), new Date(since + 10), new Date(since + 10));
  assert.deepEqual(fresh.get("k-new"), { outcome: "exit:0" });
  assert.equal(cache("run", { read: false }).get("k-new"), undefined);
});
