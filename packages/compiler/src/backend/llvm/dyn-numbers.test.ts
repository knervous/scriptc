// The fast paths untyped code gets on the native page lane, pinned on the untyped-js cases written for them, counted in
// the LLVM text as tests/untyped-js/run.mjs compiles them:
//   - `const [x, z] = list[i]` reads a row's numbers in one runtime call (scr_dyn_row_numbers) into number locals
//     (dyn-numbers.ts), whose reads by the jsword operators make words without a box;
//   - a local that only takes part in arithmetic and comparisons holds its number without a box. On the LLVM lanes that
//     is upstream's two-tier answer: the jsword pass (ir/jsword.ts) makes it a jsword local, whose numbers are immediate
//     words, and each element read is a keyed inline-cache site (backend/llvm/js-ic.ts) that answers a dense list's
//     number as such a word.
// A change to the generator dispatch once routed every computed read of a program that hands a generator to untyped code through the generator
// helper, which took `list[i]` off the index path, and the row reads lost their fast path with nothing failing: the
// rows case hands such a generator on (its `generated`), so it pins that too. The rebase onto upstream scriptc lost both
// paths with nothing failing: the row reads became upstream's keyed reads, which dyn-numbers.ts did not know, and the
// fork's class-chain guard in the property-bag helpers kept ir/js-ic.ts from taking any read for a cache site.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { JS_BITS } from "./jsword-encoding.js";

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

/** The bodies of a source function (its borrowing entry and its plain one, and those of its jsword entry `%js.<name>`). */
const bodies = (ll: string, name: string): string[] =>
  ll.split(/\n(?=define )/).filter((f) => new RegExp(`^define [^\\n]*@sc_b?f_(?:_x25_js_)?${name}\\(`).test(f));
const count = (list: string[], pattern: RegExp): number => list.reduce((n, f) => n + (f.match(pattern) ?? []).length, 0);
const ROW_CALL = /call zeroext i1 @scr_dyn_row_numbers\(/g;
const NUMBER_SLOT = /\.number = alloca double/g;
/** A keyed inline-cache site's probe, which it calls only for what its inline arms do not answer. */
const KEYED_SITE = /call ptr @scr_js_keyed_probe\(/g;
/** A jsword operand's number test: the words below the limit are doubles. */
const WORD_NUMBER_TEST = new RegExp(`= icmp ult i64 %t\\d+, ${JS_BITS.limit}$`, "gm");

test("rows-of-numbers: each of outline's two row reads is one scr_dyn_row_numbers call into number slots", async () => {
  const outline = bodies(await llvmText("rows-of-numbers.js"), "outline");
  expect(outline.length).toBeGreaterThan(0);
  expect(count(outline, ROW_CALL)).toBe(2);
  // x1, y1, x2 and y2 at least.
  expect(count(outline, NUMBER_SLOT)).toBeGreaterThanOrEqual(4);
}, 300_000);

test("number-locals: the arithmetic-only locals of walk and search hold their numbers unboxed", async () => {
  const ll = await llvmText("number-locals.js");
  const walk = bodies(ll, "walk"), search = bodies(ll, "search");
  // walk's list[0] twice and steps[i]; search's list[i] and list[0].
  expect(count(walk, KEYED_SITE)).toBe(3);
  expect(count(search, KEYED_SITE)).toBe(2);
  // at, step and next of walk's `next = at + step` and `last = next - at`; a, b and list[0] of search.
  expect(count(walk, WORD_NUMBER_TEST)).toBeGreaterThanOrEqual(4);
  expect(count(search, WORD_NUMBER_TEST)).toBeGreaterThanOrEqual(3);
}, 300_000);
