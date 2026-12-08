/* Undefined slots (compile-types.ts experimentalUndefinedSlots, on by default) are a WasmGC lowering: the native page
 * lane (the browser target on the LLVM backend) is unaffected by them, as every LLVM lane is. Its library has none of
 * the slots' calls (num.undefined, str.undefined, str.isUndefined, str.text), and the browser target answered
 * wasmGcLaneTarget() there, so the lowering emitted them and the build failed with SC3001 unless the option was turned
 * off. Each of the WasmGC lane's undefined-slot fixtures now compiles on the native page lane with the default
 * options, to the IR it compiles to with the option off. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const outDir = join(import.meta.dirname, "../../node_modules/.cache/scriptc-tests/undefined-slots-native-page");
const fixtures = join(import.meta.dirname, "../wasmgc-browser/fixtures");
const OPTIONS = { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", outDir } as const;

/** The module's IR, compiled with `extra`. */
async function ir(fixture: string, extra: Record<string, unknown>): Promise<string> {
  const outPath = join(outDir, `${fixture}.ll`);
  const r = await compile(join(fixtures, fixture), { ...OPTIONS, ...extra, outPath });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  return readFileSync(outPath, "utf8");
}

for (const fixture of [
  "undefined-string-slot.ts",
  "undefined-string-slot-plus-number.ts",
  "string-index-past-end.ts",
  "char-unit-locals-undefined.ts",
  "nonnull-element-past-end-typed.ts",
  "nonnull-element-past-end-undefined-slots.ts",
]) {
  test(`${fixture} compiles on the native page lane with undefined slots on, as with them off`, async () => {
    const on = await ir(fixture, {});
    expect(on).not.toMatch(/num\.undefined|str\.undefined|str\.isUndefined|str\.text/);
    const off = await ir(fixture, { experimentalUndefinedSlots: false });
    expect(on).toBe(off);
  });
}
