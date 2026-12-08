// A class passed as a value where `any` is expected (a partial build's fenced signature, `make(...fenced: any[])`,
// called with a class) crosses to the page as a JSON copy in a native page program, and the LLVM backend refused the
// class there (SC3001 jsonStringify:classval), an error no partial build can fence. A class has no checked-dynamic view
// to cross by reference, so it crosses as undefined, which is what a JSON copy of a function gives.
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

async function diagnostics(main: string): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), "class-value-into-any-"));
  mkdirSync(join(dir, "out"));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, noImplicitAny: false, module: "esnext", moduleResolution: "bundler", types: [] } }));
  writeFileSync(join(dir, "main.ts"), main);
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
}

const CLASSES = `class Row { static readonly SIZE = 8; constructor(public at: number) {} }
class Wide extends Row {}
`;

test("a class passed into an any parameter compiles in a native page program", async () => {
  expect(await diagnostics(`${CLASSES}class Arena {
  make(...fenced: any[]): any { throw new Error("fenced"); }
  flush(): void { const row = this.make(Row); row.at = 1; }
}
try { new Arena().flush(); } catch (e) { console.log(String(e)); }
`)).toEqual([]);
}, 600_000);

test("JSON.stringify of a class is refused, not an internal error", async () => {
  const diags = await diagnostics(`${CLASSES}console.log(String(JSON.stringify(Row)));\n`);
  expect(diags.length).toBe(1);
  expect(diags[0]!.startsWith("SC1090 JSON.stringify of ")).toBe(true);
}, 600_000);
