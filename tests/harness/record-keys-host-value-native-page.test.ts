// Object.keys and Object.hasOwn over a record whose optional field holds a page value, in a native page program (the
// browser target on the LLVM lane). The browser target answers Object.keys of a record that stands for a page object
// or keeps an untyped source's keys through the page, and the guard's other arm copies the record to the page through
// JSON; the LLVM lane has neither kind of record, but the copy was still emitted, and a record holding a page value has
// no JSON copy (SC3001 jsonStringify:jsval). The native page program now takes the record walk alone. The walk also
// listed an absent page-value field (the field holds the page's undefined); it now tests the value, on both lanes
// (tests/wasmgc-browser/fixtures/record-keys-host-value-field.ts covers WasmGC). Linked against the host and run, the
// program printed what a browser prints:
//   name,texture name,depth with texture
//   true false true
// Compiled to LLVM IR here (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("Object.keys of a record holding a page value compiles in a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "record-keys-host-value-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    "interface Layer { name: string; texture?: HTMLCanvasElement; depth?: number }",
    'const canvas = document.createElement("canvas");',
    'const layer: Layer = { name: "a" };',
    "if (canvas.width > 0) layer.texture = canvas;",
    'const other: Layer = { name: "b", depth: 2 };',
    'console.log(Object.keys(layer).join(","), Object.keys(other).join(","), Object.keys(layer).length > 1 ? "with texture" : "plain");',
    'console.log(Object.hasOwn(layer, "texture"), Object.hasOwn(other, "texture"), Object.hasOwn(other, "depth"));',
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
