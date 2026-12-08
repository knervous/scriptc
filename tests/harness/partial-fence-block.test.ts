/* A partial build whose refusal is in one branch of a function (an import() whose specifier is not a literal): the
 * branch is fenced, not the function, so the function's other branch runs and the fenced one throws when taken. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const outDir = join(import.meta.dirname, "../../node_modules/.cache/scriptc-tests/partial-fence-block");

const PROGRAM = `async function load(fromDisk: boolean): Promise<string> {
  const prefix = "loaded";
  if (fromDisk) {
    const specifier = ["node", "fs"].join(":");
    const fs = await import(specifier) as { readFileSync(path: string): string };
    return fs.readFileSync("x");
  }
  return \`\${prefix} from memory\`;
}
console.log(await load(false));
try { await load(true); } catch (e) { console.log("fenced:", String(e).includes("fenced by a partial build")); }
`;

test("a refusal in one branch fences that branch, not its function", async () => {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, "main.ts");
  writeFileSync(file, PROGRAM);
  const r = await compile(file, { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", experimentalUndefinedSlots: false, partial: true, outPath: join(outDir, "main.ll"), outDir });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  const fences = (r as { partial?: { name: string; kind: string }[] }).partial ?? [];
  expect(fences.map((f) => `${f.kind} ${f.name}`)).toEqual(["block load: if (fromDisk) {"]);
});
