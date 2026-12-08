/* The bundler's asset-URL import (`import url from "./x.wasm?url"`) on a native page program (browser target, LLVM
 * lane): the asset's URL as `new URL("./x.wasm", import.meta.url).href` gives it there, the file's URL through the
 * source path map, compiled as a string constant. Two imports through one wildcard ambient module (`declare module
 * "*?url"`) keep their own values. A missing asset is a diagnostic at the import. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const outDir = join(import.meta.dirname, "../../node_modules/.cache/scriptc-tests/asset-url-import");

const OPTIONS = { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native" } as const;

function writeApp(main: string): string {
  const src = join(outDir, "src");
  mkdirSync(join(src, "assets"), { recursive: true });
  writeFileSync(join(src, "assets", "first.bin"), "one");
  writeFileSync(join(src, "assets", "second.bin"), "two");
  writeFileSync(join(src, "env.d.ts"), 'declare module "*?url" {\n  const src: string;\n  export default src;\n}\n');
  writeFileSync(join(src, "main.ts"), main);
  return src;
}

test("asset-URL imports are their files' URLs through the source path map", async () => {
  const src = writeApp(`/// <reference path="./env.d.ts" />
import first from "./assets/first.bin?url";
import second from "./assets/second.bin?url";
console.log(first, second, first === new URL("./assets/first.bin", import.meta.url).href);
`);
  const ll = join(outDir, "app.ll");
  const r = await compile(join(src, "main.ts"), { ...OPTIONS, outPath: ll, outDir, sourcePathPrefixMap: [[src, "/site"]] });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  const ir = readFileSync(ll, "utf8");
  expect(ir).toContain("file:///site/assets/first.bin");
  expect(ir).toContain("file:///site/assets/second.bin");
});

test("an asset-URL import of a missing file is a diagnostic at the import", async () => {
  const src = writeApp('/// <reference path="./env.d.ts" />\nimport gone from "./assets/missing.bin?url";\nconsole.log(gone);\n');
  const r = await compile(join(src, "main.ts"), { ...OPTIONS, outPath: join(outDir, "missing.ll"), outDir });
  expect(r.ok).toBe(false);
  expect((r.diagnostics ?? []).map((d) => d.message)).toContainEqual(expect.stringContaining("the asset-URL import './assets/missing.bin?url' names no readable file"));
});
