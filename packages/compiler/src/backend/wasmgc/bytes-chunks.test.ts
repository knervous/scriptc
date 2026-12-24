import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { compile } from "../../index.js";

/** Rounds of small typed arrays with the event loop and a collection between them: some arrays are kept, some only by a
 * view of them, by their buffer or by the page's view, and every kept one is read after its neighbours are gone. */
const PROGRAM = `
const pause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
declare const gc: () => void;
declare const pages: () => number;
declare const hold: (a: Uint8Array) => void;
declare const held: () => number;
const kept: Float32Array[] = [], views: Float64Array[] = [], buffers: Uint8Array[] = [];
let wrong = 0, made = 0, first = 0;
async function run(): Promise<void> {
  for (let round = 0; round < 40; round++) {
    for (let i = 0; i < 20000; i++) {
      const v = new Float32Array(3 + i % 14);
      for (let k = 0; k < v.length; k++) if (v[k] !== 0) wrong++;
      v.fill(made % 1000);
      if (i % 4000 === 7) kept.push(v);
      if (i % 4000 === 9) { const d = new Float64Array(8); d.fill(made % 1000); views.push(d.subarray(6)); }
      if (i % 4000 === 11) { const b = new Uint8Array(24); b.fill(77); buffers.push(new Uint8Array(b.buffer, 8, 4)); }
      if (i % 4000 === 13) { const p = new Uint8Array(5); p.fill(5); hold(p); }
      made++;
    }
    gc();
    await pause();
    if (round === 9) first = pages();
  }
  let sum = 0;
  for (let i = 0; i < kept.length; i++) { const v = kept[i]!, at = (Math.floor(i / 5) * 20000 + (i % 5) * 4000 + 7) % 1000; for (const x of v) if (x !== at) wrong++; }
  for (let i = 0; i < views.length; i++) { const at = (Math.floor(i / 5) * 20000 + (i % 5) * 4000 + 9) % 1000; if (views[i]![0] !== at || views[i]![1] !== at || views[i]!.length !== 2) wrong++; }
  for (const b of buffers) for (const x of b) if (x !== 77) wrong++;
  sum += kept.length + views.length + buffers.length;
  console.log("wrong", wrong, "kept", sum, "held by the page", held(), "grew after round 10", pages() - first);
}
run();
`;

test("small typed arrays that share a chunk of storage keep it while any of them is reachable, and the rest is used again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bytes-chunks-test-"));
  try {
    const entry = join(dir, "main.ts"), out = join(dir, "main.wasm"), host = join(fileURLToPath(new URL(".", import.meta.url)), "../../../dist/backend/wasmgc/host.js");
    writeFileSync(entry, PROGRAM);
    writeFileSync(join(dir, "run.mjs"), `
      import fs from "node:fs";
      import { instantiateWasmGc } from ${JSON.stringify(host)};
      const list = []; let m;
      globalThis.hold = (a) => { list.push(a); };
      globalThis.held = () => list.reduce((n, a) => n + (a.length === 5 && a.every((x) => x === 5) ? 1 : 0), 0);
      globalThis.pages = () => (m ? m.instance.exports.memory.buffer.byteLength / 65536 : 0);
      m = await instantiateWasmGc(new Uint8Array(fs.readFileSync(${JSON.stringify(out)})));
      await m.main();
    `);
    // As built, and optimized: an optimizer that drops the field nothing in the module reads would free live storage.
    for (const release of [false, true]) {
      const r = await compile(entry, { outDir: dir, outPath: out, outputKind: "wasmgc", browser: true, dynModel: "native", release });
      expect(r.ok ? [] : r.diagnostics.map((d) => d.message)).toEqual([]);
      const text = execFileSync(process.execPath, ["--expose-gc", "--experimental-wasm-rab-integration", join(dir, "run.mjs")], { encoding: "utf8" });
      expect(`${release ? "release" : "dev"}: ${text.trim()}`).toBe(`${release ? "release" : "dev"}: wrong 0 kept 600 held by the page 200 grew after round 10 0`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 240000);
