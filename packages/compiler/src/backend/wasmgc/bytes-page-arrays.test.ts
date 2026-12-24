import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { compile } from "../../index.js";

/** Image code over an array of the page's, `w` pixels a side: each writes a pixel's or a row's elements at a time. */
const SHAPES: Readonly<Record<string, string>> = {
  "a loop of four in a loop that calls": "for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const v = tint(x, y), o = (y * w + x) * 4; for (let k = 0; k < 4; k++) d[o + k] = v + k; }",
  "a row in a loop that calls": "for (let y = 0; y < w; y++) { const v = tint(0, y); for (let x = 0; x < w; x++) d[(y * w + x) * 4] = v; }",
  "fill": "for (let i = 0; i < w * w; i++) d.fill(tint(i, 1), i * 4, i * 4 + 4);",
  "a page function": "for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) put(d, (y * w + x) * 4, x + y);",
  "a page function beside the program's": "for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) put(d, (y * w + x) * 4, tint(x, y));",
  "columns": "for (let x = 0; x < w; x++) { tint(x, 0); for (let y = 0; y < w; y++) d[(y * w + x) * 4 + 3] = x; }",
  "four neighbours": "for (let i = 0; i < w * w; i++) { const o = i * 4, v = tint(i, 0); d[o] = v; d[o + 1] = v; d[o + 2] = v; d[o + 3] = 255; }",
  "set": "const row = new Uint8Array(w); for (let y = 0; y < w; y++) { row[0] = tint(y, 0); d.set(row, y * w); }",
  "copyWithin": "for (let y = 1; y < w; y++) { d[y] = tint(y, 0); d.copyWithin(y * w * 4, 0, w * 4); }",
  "the image's field, a pixel at a time": "for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) image.data[(y * w + x) * 4] = tint(x, y);",
  "the image's field, by arithmetic": "for (let i = 0; i < image.data.length; i += 4) { image.data[i] = i; image.data[i + 1]! += 3; }",
  "the image's field, its methods": "for (let i = 0; i < w * w; i++) image.data.fill(tint(i, 1), i * 4, i * 4 + 4);",
  "the image's field, read": "let sum = 0; for (let i = 0; i < w * w; i++) sum += image.data[i * 4]!; image.data[0] = 1 + sum;",
  "every pixel by arithmetic": "for (let i = 0; i < d.length; i++) if (i % 3 !== 1) d[i] = i;",
};
const PROGRAM = `
interface Image { readonly data: Uint8ClampedArray }
declare function made(size: number): Image;
declare function put(d: Uint8ClampedArray, o: number, v: number): void;
declare function measured(name: string, w: number, written: Uint8ClampedArray): void;
// It calls the page, so a loop around it is no loop of the program's own arithmetic alone.
const tint = (x: number, y: number): number => Number(String(x * 7 + y * 3).slice(0, 2));
${Object.values(SHAPES).map((body, i) => `function f${i}(d: Uint8ClampedArray, w: number, image: Image): void { ${body} }`).join("\n")}
const w = 128;
{
${Object.keys(SHAPES).map((name, i) => `  { const image = made(w), d = image.data; f${i}(d, w, image); measured(${JSON.stringify(name)}, w, d); }`).join("\n")}
}
`;

// By what is counted, not by time: a few page calls a pixel, and a few times the image's own bytes in all. (Where each of
// the 16,384 pixels takes the whole image with it, that is a gigabyte.)
test("a write to a page's typed array costs what it writes, not what the array holds", async () => {
  const dir = mkdtempSync(join(tmpdir(), "bytes-page-arrays-test-"));
  try {
    const entry = join(dir, "main.ts"), out = join(dir, "main.wasm"), host = join(fileURLToPath(new URL(".", import.meta.url)), "../../../dist/backend/wasmgc/host.js");
    writeFileSync(entry, PROGRAM);
    writeFileSync(join(dir, "run.mjs"), `
      import fs from "node:fs";
      import { instantiateWasmGc } from ${JSON.stringify(host)};
      const calls = globalThis.__scriptcHostCalls = new Map(), all = Object.getPrototypeOf(Uint8Array.prototype), set = all.set, rows = [];
      let bytes = 0, seen = [0, 0], own;
      all.set = function (from, at) { bytes += from.length * (from.BYTES_PER_ELEMENT ?? 1); return set.call(this, from, at); };
      const counted = () => [[...calls].reduce((n, [name, k]) => n + (name.includes("bytes.") ? k : 0), 0), bytes];
      globalThis.made = (size) => { seen = counted(); return { data: own = new Uint8ClampedArray(size * size * 4) }; };
      globalThis.put = (d, o, v) => { d[o] = v; d[o + 3] = 255; };
      globalThis.measured = (name, w, d) => { const now = counted(); rows.push([name, w, now[0] - seen[0], now[1] - seen[1], own === d, own.some((x) => x !== 0)]); };
      const m = await instantiateWasmGc(new Uint8Array(fs.readFileSync(${JSON.stringify(out)})));
      await m.main();
      console.log(JSON.stringify(rows));
    `);
    for (const release of [false, true]) {
      const r = await compile(entry, { outDir: dir, outPath: out, outputKind: "wasmgc", browser: true, dynModel: "native", release });
      expect(r.ok ? [] : r.diagnostics.map((d) => d.message)).toEqual([]);
      const rows = JSON.parse(execFileSync(process.execPath, ["--experimental-wasm-rab-integration", join(dir, "run.mjs")], { encoding: "utf8" })) as [string, number, number, number, boolean, boolean][];
      for (const name of Object.keys(SHAPES)) {
        const [, w, calls, bytes, same, written] = rows.find((x) => x[0] === name)!, label = `${release ? "release" : "dev"}, ${name}: ${calls} calls, ${bytes} bytes`;
        expect(same && written, label).toBe(true);
        expect(calls <= 6 * w ** 2 + 32, label).toBe(true);
        expect(bytes <= 4 * (4 * w ** 2), label).toBe(true);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 240000);
