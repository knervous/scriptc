import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { compile } from "../src/index.js";

/* The table of property keys (dyn-object.ts, seedNames): names only it has as strings are one constant. What programs see of
 * it is the gate's fixture packed-key-names. */
let dir = "";
const names = Array.from({ length: 60 }, (_, i) => `field${i}`);
const strings = (file: string): string[] => WebAssembly.Module.imports(new WebAssembly.Module(readFileSync(join(dir, file)), { builtins: ["js-string"] } as never)).filter((i) => i.module === "'").map((i) => i.name);
const build = async (name: string, source: string): Promise<void> => {
  writeFileSync(join(dir, `${name}.ts`), source);
  const r = await compile(join(dir, `${name}.ts`), { outDir: dir, outPath: join(dir, `${name}.wasm`), outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev" });
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 600));
};
const literals = (list: readonly string[]): string => [0, 1, 2, 3].map((g) => `{ ${list.filter((_, i) => i % 4 === g).map((n, i) => `${n}: ${i}`).join(", ")} }`).join(", ");

beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "key-names-test-")); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("names only the key table has are lines of one string constant", async () => {
  await build("many", `const list: any[] = [${literals(names)}]; let n = 0; for (const o of list) for (const k in o) n += o[k]; console.log(n, "field7");`);
  const all = strings("many.wasm"), packed = all.filter((s) => s.split("\n").length > 30);
  expect(packed).toHaveLength(1);
  const lines = packed[0]!.split("\n");
  for (const name of names) {
    // The one the program also has as a string keeps its own constant, and its line is empty.
    expect(lines.includes(name), name).toBe(name !== "field7");
    expect(all.includes(name), name).toBe(name === "field7");
  }
  expect(packed[0]!.endsWith("\n")).toBe(true);
});
