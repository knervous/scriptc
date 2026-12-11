// tests/provenance.mjs staleDist: the compiler's dist against its sources, by content when the build recorded the
// sources' digests (packages/compiler/scripts/source-fingerprint.mjs), by dates when it did not.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { staleDist } from "../provenance.mjs";
import { FINGERPRINT, finishBuild, startBuild } from "../../packages/compiler/scripts/source-fingerprint.mjs";

/** A compiler package in small: two sources, a declaration and a test (neither compiled), and their build. */
function built() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scriptc-stale-dist-"));
  const write = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  write("src/a.ts", "export const a = 1;\n");
  write("src/sub/b.ts", "export const b = 2;\n");
  write("src/types.d.ts", "declare const t: number;\n");
  write("src/a.test.ts", "// a test\n");
  startBuild(dir);
  write("dist/a.js", "export const a = 1;\n");
  write("dist/sub/b.js", "export const b = 2;\n");
  assert.equal(finishBuild(dir), true);
  return { dir, write, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const later = (dir, rel) => { const t = new Date(Date.now() + 60_000); fs.utimesSync(path.join(dir, rel), t, t); };

test("a build records its sources: its dist is current", () => {
  const { dir, cleanup } = built();
  try {
    assert.deepEqual(staleDist(dir), []);
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "dist", FINGERPRINT), "utf8")).sources), ["a.ts", "sub/b.ts"]);
  } finally { cleanup(); }
});

test("a switch that rewrites a source with the same content, newer than its output, leaves the dist current", () => {
  const { dir, write, cleanup } = built();
  try {
    write("src/a.ts", "export const a = 1;\n");
    later(dir, "src/a.ts");
    assert.deepEqual(staleDist(dir), []);
    // By dates, the same tree is stale: what the fingerprint is for.
    fs.rmSync(path.join(dir, "dist", FINGERPRINT));
    assert.deepEqual(staleDist(dir), ["a.ts"]);
  } finally { cleanup(); }
});

test("other content, a new source, or a missing output is stale, whatever the dates", () => {
  const { dir, write, cleanup } = built();
  try {
    write("src/sub/b.ts", "export const b = 3;\n");
    const old = new Date("2020-01-01T00:00:00Z");
    fs.utimesSync(path.join(dir, "src/sub/b.ts"), old, old);
    write("src/c.ts", "export const c = 4;\n");
    write("dist/c.js", "export const c = 4;\n");
    fs.rmSync(path.join(dir, "dist/a.js"));
    assert.deepEqual(staleDist(dir).sort(), ["a.ts", "c.ts", "sub/b.ts"]);
  } finally { cleanup(); }
});

test("a source edited while the build ran leaves no fingerprint, so dates decide", () => {
  const { dir, write, cleanup } = built();
  try {
    startBuild(dir);
    assert.equal(fs.existsSync(path.join(dir, "dist", FINGERPRINT)), false, "no fingerprint while a build runs");
    write("src/a.ts", "export const a = 5;\n");
    assert.equal(finishBuild(dir), false);
    assert.equal(fs.existsSync(path.join(dir, "dist", FINGERPRINT)), false);
    later(dir, "src/a.ts");
    assert.deepEqual(staleDist(dir), ["a.ts"]);
  } finally { cleanup(); }
});
