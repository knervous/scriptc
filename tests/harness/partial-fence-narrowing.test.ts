/* A partial build whose fence changes what the checker infers: the fenced body was the only assignment to a `let`, so
 * the checker narrows the variable to its initializer (null) in a closure that reads it, and reports a member access on
 * `never` there. That TypeScript error is the fence's doing, not the program's: it fences the closure as a refusal
 * would, and the build passes. A TypeScript error the program has of its own still stops the build. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const program = (extra: string[]): string => [
  "type Api = { run(): number };",
  "let api: Api | null = null;",
  "const host = {",
  "  load: (on: boolean): void => {",
  "    const off = false;",
  // A boolean and a string in one logical operator whose checker type is the boolean is refused (SC1042).
  "    console.log(off && \"x\", on);",
  "    api = { run: () => 7 };",
  "  },",
  "  run: (): number => api?.run() ?? 0,",
  "};",
  'try { host.load(true); } catch (e) { console.log("load fenced:", String(e).includes("fenced by a partial build")); }',
  'try { console.log(host.run()); } catch (e) { console.log("run fenced:", String(e).includes("fenced by a partial build")); }',
  ...extra,
  "",
].join("\n");

async function build(name: string, extra: string[]) {
  const dir = mkdtempSync(join(tmpdir(), `partial-fence-narrowing-${name}-`));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, noEmit: true } }));
  writeFileSync(join(dir, "main.ts"), program(extra));
  return compile(join(dir, "main.ts"), { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", partial: true, outPath: join(outDir, "main.ll"), outDir });
}

test("a TypeScript error a fence caused is fenced, and the build passes", async () => {
  const r = await build("fence", []);
  expect((r.ok ? [] : r.diagnostics).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect((r as { partial?: { name: string; code: string }[] }).partial?.map((f) => `${f.code} ${f.name}`)).toEqual(["SC1042 load", "SC0001 run"]);
}, 600_000);

test("a TypeScript error of the program's own stays an error", async () => {
  const r = await build("own", ["const n: number = \"not a number\";", "console.log(n);"]);
  expect(r.ok).toBe(false);
  expect(r.diagnostics.filter((d) => d.code === "SC0001").map((d) => d.message).join("\n")).toContain("is not assignable to type 'number'");
}, 600_000);
