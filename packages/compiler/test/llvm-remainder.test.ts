import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile, deserializeModule } from "../src/index.js";
import { emitLlvmModule } from "../src/backend/llvm/emitter.js";

test("numeric remainder emits strict LLVM frem and keeps exponentiation on pow", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-llvm-remainder-"));
  try {
    const entry = join(dir, "main.ts");
    const outPath = join(dir, "main.ir.json");
    await writeFile(entry, `
function remainder(x: number, y: number): number { return x % y; }
function constants(x: number): number {
  let value = x % 8;
  value %= 3;
  return value;
}
function power(x: number, y: number): number { return x ** y; }
// Two divisors, so neither call site specializes \`remainder\` on a constant.
console.log(remainder(-9.5, 8), remainder(7.25, 2.5), constants(17.25), power(2, 3), power(1.5, 2.5));
`);
    const result = await compile(entry, { outDir: dir, outPath, outputKind: "ir" });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    const mod = deserializeModule(await readFile(outPath, "utf8"));
    const ll = emitLlvmModule(mod);
    const body = (name: string): string => {
      const m = new RegExp(`^define internal double @sc_f_${name}\\(.*\\n(?:.*\\n)*?\\}$`, "m").exec(ll);
      if (m === null) throw new Error(`no body for ${name}`);
      return m[0];
    };
    // A divisor known only at run time: the exact-integer fast path, else strict frem.
    expect(body("remainder")).toMatch(/ = frem double %\w+, %\w+/);
    // A power-of-two divisor needs no frem; an other integer constant keeps
    // frem behind its exact-integer path.
    const folded = body("constants");
    expect(folded).toMatch(/ = srem i64 %\w+, 8\n/);
    expect(folded.match(/ = frem double /g)).toHaveLength(1);
    expect(folded).toMatch(/ = frem double %\w+, 0x4008000000000000/);
    expect(ll).not.toContain("@fmod");
    // Exponentiation stays a call to the runtime's JS-exact pow, never a remainder.
    expect(body("power")).toContain("call double @scr_math_pow(");
    expect(body("power")).not.toContain("frem");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
