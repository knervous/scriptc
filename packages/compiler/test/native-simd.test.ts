/* The SIMD library on the native backend (backend/llvm/simd.ts): v128 values are `<2 x i64>` registers with no
 * heap, refcount or shadow-stack root, the lane operations carry no fast-math or contraction flags (exactness), and
 * uses the value type cannot have are refused by diagnostic. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { compile } from "../src/index.js";

const simd = fileURLToPath(new URL("../../simd/simd.intrinsics.ts", import.meta.url));

async function emit(source: string): Promise<{ ok: boolean; ll: string; messages: string }> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-native-simd-"));
  try {
    const entry = join(dir, "main.ts");
    await writeFile(entry, `import { v128, f32x4, f64x2, i32x4 } from ${JSON.stringify(simd)};\n${source}`);
    const outPath = join(dir, "main.ll");
    const r = await compile(entry, { outputKind: "llvm", outDir: dir, outPath, release: true });
    const messages = r.ok ? "" : r.diagnostics.map((d) => d.message).join("\n");
    return { ok: r.ok, ll: r.ok ? await readFile(outPath, "utf8") : "", messages };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The body of the function whose definition line names `name`. */
function body(ll: string, name: string): string {
  const at = ll.search(new RegExp(`^define [^\\n]*; ${name}$`, "m"));
  expect(at, `function ${name}`).toBeGreaterThanOrEqual(0);
  return ll.slice(at, ll.indexOf("\n}\n", at));
}

describe("native v128", () => {
  test("lane operations are plain vector instructions, without fast-math flags, allocation or refcounting", async () => {
    const { ok, ll, messages } = await emit(`
export function kernel(dst: Float64Array, a: Float64Array, b: Float32Array, n: number): void {
  for (let i = 0; i + 2 <= n; i += 2) {
    const x = f64x2.promote_low_f32x4(v128.loadF32x2(b, i));
    const y = f64x2.min(f64x2.add(f64x2.mul(v128.loadF64(a, i), x), f64x2.splat(0.5)), f64x2.sqrt(x));
    v128.storeF64(dst, i, f64x2.div(y, f64x2.sub(x, f64x2.neg(y))));
  }
}
const pass = (v: v128): v128 => f32x4.add(v, f32x4.splat(1));
let g = i32x4.splat(3);
g = pass(g);
const d = new Float64Array(4), a = new Float64Array([1, 2, 3, 4]), b = new Float32Array([0.5, 0.25, 2, 8]);
kernel(d, a, b, 4);
console.log(d.join(","), i32x4.extract_lane(g, 0), v128.available());
`);
    expect(ok, messages).toBe(true);
    const k = body(ll, "kernel");
    for (const op of ["fmul <2 x double>", "fadd <2 x double>", "fsub <2 x double>", "fdiv <2 x double>", "fneg <2 x double>", "@llvm.minimum.v2f64", "@llvm.sqrt.v2f64", "fpext <2 x float>"])
      expect(k, op).toContain(op);
    // No fast-math or contraction flag on any floating-point instruction or call in the module.
    expect(ll).not.toMatch(/\b(fadd|fsub|fmul|fdiv|fneg|fcmp|fptrunc|fpext|call)\s+(fast|contract|reassoc|nnan|ninf|nsz|arcp|afn)\b/);
    // The kernel calls nothing but LLVM intrinsics: no allocation, retain or release, no shadow-stack root.
    const calls = [...k.matchAll(/call [^@\n]*@([\w.$]+)/g)].map((m) => m[1]!).filter((f) => !f.startsWith("llvm."));
    expect(calls).toEqual([]);
    // A v128 is never an operand of a runtime call.
    expect(ll).not.toMatch(/call [^\n]*@scr_[^\n]*<2 x i64>/);
    expect(ll).toMatch(/^@\S+ = internal global <2 x i64> zeroinitializer/m);
  });

  test("identity and container uses of v128 are refused by diagnostic", async () => {
    for (const source of [
      "const xs = [f64x2.splat(1)]; console.log(xs.length);",
      "const a = f64x2.splat(1), b = f64x2.splat(1); console.log(a === b);",
      "const a = f64x2.splat(1); console.log(String(a));",
      "function m(x: number): number { const a = f64x2.splat(x); const f = () => f64x2.extract_lane(a, 0); return f(); } console.log(m(2));",
      "const add = f64x2.add; console.log(f64x2.extract_lane(add(f64x2.splat(1), f64x2.splat(2)), 0));",
    ]) {
      const { ok, messages } = await emit(source);
      expect(ok, source).toBe(false);
      // The frontend refuses a conversion to a dynamic value first; the backend refuses the rest.
      expect(messages, source).toMatch(/\(simd\)|type 'v128' have no static representation/);
    }
  });
});
