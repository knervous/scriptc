import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { IrModule } from "../../ir/ir.js";

// The LLVM lane's native any is chosen when the compiler loads (tests/typed-source/run.mjs sets it the same way).
process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
const { compile } = await import("../../index.js");

/** The module's IR as the native page lane with the untyped fallback lowers it (onLowered; the LLVM text is not used). */
async function lower(source: string): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-assertions-through-any-"));
  try {
    const entry = join(dir, "main.ts");
    await writeFile(entry, source);
    let lowered: IrModule | undefined;
    const result = await compile(entry, {
      outDir: dir, outPath: join(dir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", nodeHost: true,
      projectLib: true, experimentalTsNativeAny: true, experimentalTsUntyped: true, onLowered: (mod) => { lowered = mod; },
    });
    if (!result.ok) throw new Error(result.diagnostics.map((item) => `${item.code}: ${item.message}`).join("\n"));
    if (!lowered) throw new Error("no lowered module");
    return lowered;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The kinds of the expressions in a function's body, by the function's source name. */
function kindsIn(module: IrModule, name: string): Set<string> {
  const fn = module.functions.find((f) => f.name === name || f.name.endsWith(`.${name}`));
  if (!fn) throw new Error(`no function ${name}: ${module.functions.map((f) => f.name).join(", ")}`);
  const kinds = new Set<string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      const kind = (node as { kind?: unknown }).kind;
      if (typeof kind === "string") kinds.add(kind);
      Object.values(node).forEach(walk);
    }
  };
  walk(fn.body);
  return kinds;
}

// lower-exprs.ts relabeledThroughTop: `n as any as Length`, where a record type brands a number (VS Code's bracket-pair
// Length), re-labels the number. The value does not go into the untyped value and back: no box, no checked conversion.
test("a number asserted through any or unknown to its brand, and back, stays a number", async () => {
  const module = await lower(`
export type Length = { _brand: "Length" };
const factor = 1000000;
export function toLength(lines: number, columns: number): Length { return (lines * factor + columns) as any as Length; }
export function lengthLess(a: Length, b: Length): boolean { return (a as any as number) < (b as any as number); }
export function lengthColumns(a: Length): number { return a as unknown as number; }
console.log(lengthLess(toLength(1, 2), toLength(2, 0)), lengthColumns(toLength(0, 5)));
`);
  for (const name of ["toLength", "lengthLess", "lengthColumns"]) {
    const kinds = kindsIn(module, name);
    expect([name, kinds.has("dynFrom"), kinds.has("dynCheck")]).toEqual([name, false, false]);
  }
});
