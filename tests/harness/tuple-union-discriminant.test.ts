// A union whose record arms are tuples of different lengths (`number | [number, number] | [number, number, number]`)
// has no discriminant field: a tuple's literal `length` is no slot of its layout. The mapper took `length` as the
// discriminant, and the IR validator then refused the union (SC9001 "invalid discriminant tag"). Compiled to LLVM IR
// on the Node target and on a native page program; the Node-target executable printed "3 4 -1 -1 [4,[1,2],[1,2,3]]", as
// Node does.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a union of tuples of different lengths compiles", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tuple-union-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    "type Span = number | [number, number] | [number, number, number];",
    "const spans: Span[] = [4, [1, 2], [1, 2, 3]];",
    'function width(span: Span): number { return typeof span === "number" ? span : -1; }',
    'console.log(spans.length, spans.map(width).join(" "), JSON.stringify(spans));',
    "",
  ].join("\n"));
  const codes = async (opts: Record<string, unknown>) => {
    const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", ...opts });
    return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
  };
  expect(await codes({})).toEqual([]);
  expect(await codes({ browser: true, dynModel: "native" })).toEqual([]);
}, 600_000);
