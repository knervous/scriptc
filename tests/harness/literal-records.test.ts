// A string literal's record ({ rc = SIZE_MAX, len, capacity word, bytes\0 }, backend/llvm/emit-module.ts) is aligned as a
// size_t, all its header needs. Left to itself LLVM puts a global of 16 bytes or more on a 16-byte boundary: in a code
// editor built for size, 34,559 literals carried 259 KB of padding, 142 KB more than a size_t alignment leaves.
// Checked in the LLVM IR (no host needed); the corpus runs the literals.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("string literal records are aligned as a size_t, not on 16 bytes", async () => {
  const dir = mkdtempSync(join(tmpdir(), "literal-records-"));
  writeFileSync(join(dir, "main.ts"), 'const greeting = "hello, literal records";\nconsole.log(greeting, greeting.length, "é and ü".length);\n');
  const outPath = join(dir, "main.ll");
  const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath, outputKind: "llvm", backend: "llvm" });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  const records = readFileSync(outPath, "utf8").split("\n").filter((line) => /^@sc_lit_\d+ = internal global \{ i64, i64, i64, \[/.test(line));
  expect(records.length).toBeGreaterThanOrEqual(2);
  for (const record of records) expect(record).toMatch(/\}, align 8$/);
}, 600_000);
