/* A partial build that fences a class other classes extend: the fence keeps its type parameters and its members, so the
 * subclass still type-checks, in a project with noImplicitOverride. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a fenced base class leaves its subclass compiling", async () => {
  const dir = mkdtempSync(join(tmpdir(), "partial-fence-class-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, noImplicitOverride: true, noEmit: true } }));
  writeFileSync(join(dir, "main.ts"), [
    "abstract class Rules<T> extends Intl.PluralRules { one = 1; constructor(readonly tag: T) { super(); } abstract size(): number; }",
    'class More extends Rules<string> { constructor() { super("x"); } size(): number { return this.one + 1; } }',
    "export let run: (n: number) => number = (n) => n;",
    'try { console.log(new More().size()); } catch (e) { console.log("fenced:", String(e).includes("SC1090")); }',
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", partial: true, outPath: join(outDir, "main.ll"), outDir });
  expect((r.ok ? [] : r.diagnostics).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect((r as { partial?: { name: string; kind: string }[] }).partial?.filter((f) => f.kind === "class").map((f) => f.name)).toEqual(["Rules"]);
}, 600_000);
