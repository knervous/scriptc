/* A partial build whose refusal is of a function's own value (an arrow passed where its signature cannot go): fencing
 * the arrow's body leaves the refusal, so the next round fences the function around it, and the build passes. A body
 * that only holds a fenced function is not itself fenced. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const outDir = join(import.meta.dirname, "../../node_modules/.cache/scriptc-tests/partial-fence-climb");

const PROGRAM = `function on(listener: (a: string, ...rest: string[]) => void): void { listener("x", "y"); }
function setup(): void {
  on((...xs: (string | number)[]) => { console.log("handled", xs.length); });
  console.log("set up");
}
try { setup(); } catch (e) { console.log("fenced:", String(e).includes("fenced by a partial build")); }
console.log("after");
`;

test("a refused function value fences the function around it", async () => {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, "main.ts");
  // A rest function into a rest slot with a leading parameter has no adapter: the refusal is the arrow as a value.
  writeFileSync(file, PROGRAM);
  const r = await compile(file, { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", experimentalUndefinedSlots: false, partial: true, outPath: join(outDir, "main.ll"), outDir });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  expect((r as { partial?: { name: string }[] }).partial?.map((f) => f.name)).toContain("setup");
});
