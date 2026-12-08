// The files a native page program (the LLVM lane's browser target) reaches by URL are listed in the compile result
// (`assets`), so whoever installs the executable ships them where the host finds their URLs: every asset-URL import
// (`?url`), whatever the file, and each .wasm module `new URL(literal, import.meta.url)` names. A `new URL` of another
// file (a page's stylesheet) is not listed, nor is a module that is not there. The WasmGC lane has a bundler to answer
// `?url`, and lists nothing. Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a native page program lists the files it reaches by URL", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "program-assets-")));
  const outDir = join(dir, "out");
  for (const sub of ["out", "assets", "lib"]) mkdirSync(join(dir, sub));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true }, include: ["."] }));
  writeFileSync(join(dir, "env.d.ts"), 'declare module "*?url" {\n  const url: string;\n  export default url;\n}\n');
  writeFileSync(join(dir, "assets", "icon.png"), "png");
  writeFileSync(join(dir, "assets", "sheet.css"), "body {}\n");
  for (const name of ["mod.wasm", "other.wasm"]) writeFileSync(join(dir, "lib", name), "\0asm\x01\0\0\0");
  writeFileSync(join(dir, "main.ts"), [
    'import iconUrl from "./assets/icon.png?url";',
    'import modUrl from "./lib/mod.wasm?url";',
    'const other: string = new URL("./lib/other.wasm", import.meta.url).href;',
    'const sheet: string = new URL("./assets/sheet.css", import.meta.url).href;',
    'const gone: string = new URL("./lib/gone.wasm", import.meta.url).href;',
    "console.log(iconUrl, modUrl, other, sheet, gone);",
    "",
  ].join("\n"));
  const assetsOf = async (opts: Record<string, unknown>) => {
    const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main.out"), ...opts });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
    return (r as { assets?: readonly string[] }).assets;
  };
  expect(await assetsOf({ outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native" }))
    .toEqual([join(dir, "assets", "icon.png"), join(dir, "lib", "mod.wasm"), join(dir, "lib", "other.wasm")]);
  expect(await assetsOf({ outputKind: "wasmgc", browser: true, dynModel: "native" })).toBeUndefined();
}, 600_000);
