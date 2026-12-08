// Object.hasOwn over a `Readonly<Record<string, any>>` (named resources a library looks up by a declared name) in a
// native page program (the browser target on the LLVM lane).
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("Object.hasOwn over a record of any values compiles in a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "object-hasown-any-record-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    "type Resources = Readonly<Record<string, any>>;",
    "function find(resources: Resources, names: string[]): string[] {",
    "  const out: string[] = [];",
    "  for (const name of names) {",
    "    if (!Object.hasOwn(resources, name)) { out.push(`${name}: missing`); continue; }",
    "    out.push(`${name}: ${typeof resources[name]}`);",
    "  }",
    "  return out;",
    "}",
    'console.log(find({ buffer: new Float32Array(4), size: 3 }, ["buffer", "size", "texture"]).join(", "));',
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
