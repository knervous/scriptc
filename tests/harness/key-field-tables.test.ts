// A TypeScript class's members by a computed key in untyped code (`value[key]`, `key in value`, stores) find the field in
// the class's field table (scr_class_field_read / scr_class_field_write, backend/llvm/key-fields.ts) only in a build for
// size (`smallCode`): smaller, but a tight loop of such reads runs up to twice as slow, so other builds keep a branch per
// member. Checked in the LLVM IR (no host needed); tests/typed-source/untyped/members-by-key.ts runs both builds.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const flag = "SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY";
const before = process.env[flag];
beforeAll(() => { process.env[flag] = "1"; });
afterAll(() => { if (before === undefined) delete process.env[flag]; else process.env[flag] = before; });

const program = `class Point { x = 1; y = 2; label = "p"; }
const p: any = new Point();
for (const key of ["x", "y", "label", "z"]) console.log(key, p[key], key in p);
for (const key of ["x", "z"]) p[key] = 5;
console.log(p.x, p.z);
`;

async function ir(smallCode: boolean): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "key-field-tables-"));
  writeFileSync(join(dir, "main.ts"), program);
  const outPath = join(dir, "main.ll");
  const r = await compile(join(dir, "main.ts"), {
    outDir: dir, outPath, outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", projectLib: true,
    experimentalTsNativeAny: true, experimentalTsUntyped: true, smallCode,
  });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n"));
  return readFileSync(outPath, "utf8");
}

test("a class's members by computed key search its field table in a build for size", async () => {
  const text = await ir(true);
  expect(text).toMatch(/call ptr @scr_class_field_read\(/);
  expect(text).toMatch(/call zeroext i1 @scr_class_field_write\(/);
}, 600_000);

test("other builds keep a branch per member", async () => {
  const text = await ir(false);
  expect(text).not.toMatch(/@scr_class_field_read\b/);
  expect(text).not.toMatch(/@scr_class_field_write\b/);
}, 600_000);
