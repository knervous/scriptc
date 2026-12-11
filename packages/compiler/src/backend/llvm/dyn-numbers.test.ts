// The fast paths dyn-numbers.ts gives untyped code, pinned on the untyped-js cases written for them, counted in the LLVM
// text as tests/untyped-js/run.mjs compiles them:
//   - `const [x, z] = list[i]` reads a row's numbers in one runtime call (scr_dyn_row_numbers) into number locals;
//   - a local that only takes part in arithmetic and comparisons keeps its number in a slot of its own (`.number`).
// A change to the generator dispatch once routed every computed read of a program that hands a generator to untyped code through the generator
// helper, which took `list[i]` off the index path, and the row reads lost their fast path with nothing failing: the
// rows case hands such a generator on (its `generated`), so it pins that too.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

// The LLVM lane's native any is chosen when the compiler loads (tests/untyped-js/run.mjs sets it the same way).
process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
const { compile } = await import("../../index.js");

const cases = fileURLToPath(new URL("../../../../../tests/untyped-js/cases/", import.meta.url));

/** A case's LLVM text, compiled with the untyped-js suite's options. */
async function llvmText(file: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-dyn-numbers-"));
  try {
    const out = join(dir, "case.ll");
    const result = await compile(join(cases, file), {
      outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", nodeHost: true, nodeBuiltins: "native", npmStatic: "auto",
      projectLib: true, experimentalTsNativeAny: true, outPath: out, outDir: dir,
    });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    return await readFile(out, "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The bodies of a source function (its borrowing entry and its plain one). */
const bodies = (ll: string, name: string): string[] =>
  ll.split(/\n(?=define )/).filter((f) => new RegExp(`^define [^\\n]*@sc_b?f_${name}\\(`).test(f));
const count = (list: string[], pattern: RegExp): number => list.reduce((n, f) => n + (f.match(pattern) ?? []).length, 0);
const ROW_CALL = /call zeroext i1 @scr_dyn_row_numbers\(/g;
const NUMBER_SLOT = /\.number = alloca double/g;

test("rows-of-numbers: each of outline's two row reads is one scr_dyn_row_numbers call into number slots", async () => {
  const outline = bodies(await llvmText("rows-of-numbers.js"), "outline");
  expect(outline.length).toBeGreaterThan(0);
  expect(count(outline, ROW_CALL)).toBe(2);
  // x1, y1, x2 and y2 at least.
  expect(count(outline, NUMBER_SLOT)).toBeGreaterThanOrEqual(4);
}, 300_000);

test("number-locals: the arithmetic-only locals of walk and search hold their numbers unboxed", async () => {
  const ll = await llvmText("number-locals.js");
  expect(count(bodies(ll, "walk"), NUMBER_SLOT)).toBeGreaterThanOrEqual(3);
  expect(count(bodies(ll, "search"), NUMBER_SLOT)).toBeGreaterThanOrEqual(2);
}, 300_000);
