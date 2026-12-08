// `"k" in v && v.k` where the value's record shape has no `k`: the checker narrows `v` to `V & Record<"k", unknown>`,
// and the read was lowered as a slot of a shape that has none (SC9001 "shape ... has no field"). In a native page
// program the `in` answers from the record's source keys (a record built from untyped data keeps its undeclared keys),
// and the read now takes that same dynamic view. Compiled to LLVM IR on the Node target and in a native page program.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a key narrowed in by 'in' that the record's shape lacks is read", async () => {
  const dir = mkdtempSync(join(tmpdir(), "in-narrowed-absent-key-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    "interface Ability { id: string; castTimeMs?: number; tags: string[] }",
    "function channelledOf(ability: Ability): boolean {",
    "  return 'channelled' in ability && Boolean(ability.channelled);",
    "}",
    'const list: Ability[] = [{ id: "a", tags: [] }, { id: "b", castTimeMs: 3, tags: ["x"] }];',
    'console.log(list.map(channelledOf).join(","));',
    "",
  ].join("\n"));
  const codes = async (opts: Record<string, unknown>) => {
    const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", ...opts });
    return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
  };
  expect(await codes({})).toEqual([]);
  expect(await codes({ browser: true, dynModel: "native" })).toEqual([]);
}, 600_000);
