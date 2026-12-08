/* A partial build of a .tsx file: its JSX is rewritten into runtime calls before the checker reads it (an import before
 * the first line, each element a call of another length), so a refusal's offset points into that text, not into the
 * file on disk. The fence goes there too: it fences the function that holds the refusal, not whatever sits at that
 * offset in the file as written. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a refusal in a .tsx file fences the function that holds it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "partial-fence-jsx-"));
  const outDir = join(dir, "out");
  mkdirSync(join(dir, "rt"), { recursive: true });
  mkdirSync(outDir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, noEmit: true } }));
  // A runtime that renders an element as its tag and text.
  writeFileSync(join(dir, "rt/jsx-runtime.ts"), [
    "export function jsx(tag: string, props: { children: string }): string { return `<${tag}>${props.children}</${tag}>`; }",
    "export function jsxs(tag: string, props: { children: string[] }): string { return `<${tag}>${props.children.join(\"\")}</${tag}>`; }",
    "",
  ].join("\n"));
  writeFileSync(join(dir, "main.tsx"), [
    "/** @jsxImportSource ./rt */",
    "function badge(label: string): string {",
    "  return <b>{label}</b>;",
    "}",
    "function title(): string {",
    "  return <h1>A heading long enough that its call is shorter than the element as written</h1>;",
    "}",
    "function risky(on: boolean): void {",
    "  const off = false;",
    // A boolean and a string in one logical operator whose checker type is the boolean is refused (SC1042).
    "  console.log(off && \"x\", on);",
    "}",
    "function after(): string {",
    "  return \"after\";",
    "}",
    'try { risky(true); } catch (e) { console.log("fenced:", String(e).includes("fenced by a partial build")); }',
    "console.log(badge(\"b\"), title(), after());",
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.tsx"), { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", partial: true, outPath: join(outDir, "main.ll"), outDir });
  expect((r.ok ? [] : r.diagnostics).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect((r as { partial?: { name: string; line: number }[] }).partial?.map((f) => `${f.name}:${f.line}`)).toEqual(["risky:10"]);
}, 600_000);
