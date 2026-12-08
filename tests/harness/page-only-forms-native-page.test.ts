// Forms the browser target lowers to the page's own values, in a native page program (the browser target on the LLVM
// lane, which has no page engine). The WasmGC lane interns the collection and error constructors read as values
// (dyn.collectionCtor), has the page index a page value (dyn.isPageIndexTarget, in the numeric index dispatcher a
// JavaScript class with prototype data brings), builds JavaScript's `Array(x)` and `Array.from({ length: n }, f)` with
// its own helpers (dyn.arrayCtor, dyn.arrayFromLength) and the page's Date from fields (date.newParts); the browser
// target counts as that lane, so the LLVM backend was handed those library calls and refused them (SC3001, which
// stops a build). The native page program now takes the LLVM lane's own forms, as its Node target does: the values,
// the index and the arrays compile (the arrays through the LLVM lane's Array constructor value, whose Node-target
// executable printed `3 [null,null,null] 1 ["x"] [0,2,4,6]`, as Node does), and the field constructor is the same
// refusal (SC2020) there. Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const NATIVE_PAGE = { browser: true, dynModel: "native" };

function project(prefix: string, files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(join(dir, "out"));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true, module: "esnext", moduleResolution: "bundler" }, include: ["."] }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return async (opts: Record<string, unknown>) => {
    const r = await compile(join(dir, "main.ts"), { outDir: join(dir, "out"), outPath: join(dir, "out", "main.ll"), outputKind: "llvm", backend: "llvm", ...opts });
    return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
  };
}

test("collection and error constructors read as values compile in a native page program", async () => {
  const codes = project("collection-ctor-value-", {
    "util.js": [
      'export const capture = ("captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {});',
      "export const kinds = [Map, Set, WeakMap, WeakSet, Promise].map((C) => typeof C);",
      'export function made() { const C = Map; const m = new C([["a", 1]]); return m.get("a"); }',
      "",
    ].join("\n"),
    "main.ts": 'import { capture, kinds, made } from "./util.js";\nconsole.log(typeof capture, kinds.join(","), made());\n',
  });
  expect(await codes({})).toEqual([]);
  expect(await codes(NATIVE_PAGE)).toEqual([]);
}, 600_000);

test("a numeric index on a JavaScript value beside a class with prototype data compiles in a native page program", async () => {
  const codes = project("numeric-index-", {
    "util.js": [
      "export class Box {",
      "  constructor(items) { this.items = items; }",
      "  at(i) { return this.items[i]; }",
      "}",
      "export function pick(value, i) { return value[i]; }",
      "export function put(value, i, v) { value[i] = v; return value; }",
      "export function isBox(v) { return v instanceof Box; }",
      "",
    ].join("\n"),
    "main.ts": [
      'import { Box, pick, put, isBox } from "./util.js";',
      "const box = new Box([10, 20, 30]);",
      'console.log(box.at(1), pick([1, 2, 3], 2), pick("abc", 1), JSON.stringify(put([1, 2], 2, 9)), isBox(box), isBox({}));',
      "",
    ].join("\n"),
  });
  expect(await codes({ dynModel: "native" })).toEqual([]);
  expect(await codes(NATIVE_PAGE)).toEqual([]);
}, 600_000);

test("Array(x) and Array.from({ length: n }, f) in JavaScript compile in a native page program", async () => {
  const codes = project("array-ctor-", {
    "util.js": [
      "export function sized(n) { return Array(n); }",
      "export function single(x) { return new Array(x); }",
      "export function counted(n) { return Array.from({ length: n }, (_, i) => i * 2); }",
      "",
    ].join("\n"),
    "main.ts": [
      'import { sized, single, counted } from "./util.js";',
      'const a = sized(3), b = single("x"), c = counted(4);',
      "console.log(a.length, JSON.stringify(a), b.length, JSON.stringify(b), JSON.stringify(c));",
      "",
    ].join("\n"),
  });
  expect(await codes({})).toEqual([]);
  expect(await codes(NATIVE_PAGE)).toEqual([]);
}, 600_000);

test("the Date field constructor is the LLVM lane's refusal in a native page program", async () => {
  const codes = project("date-fields-", {
    "main.ts": "const when = new Date(2026, 11, 6);\nconsole.log(when.getTime() > 0);\n",
  });
  const node = await codes({});
  expect(node.map((d) => d.split(" ")[0])).toEqual(["SC2020"]);
  expect(await codes(NATIVE_PAGE)).toEqual(node);
}, 600_000);
