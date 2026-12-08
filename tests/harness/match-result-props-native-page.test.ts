// A match array's index, input and groups (`m.index`, `re.exec(s)?.index`, `s.match(re)?.groups?.year`,
// `const { index, input } = re.exec(s)!`) in a native page program (the browser target on the LLVM lane). The browser
// target lowers them to the match-result intrinsics of the WasmGC runtime, which the LLVM emitter does not have (an
// uncaught "llvm emitter bug: match result properties are a browser-target form" that ended the whole build). On the
// LLVM lane they now read the match metadata the LLVM runtime keeps beside the array (regex.resultProp), undefined
// when the array has none. Linked against the host and run, the program printed what Node prints:
//   bb at 2 of 5 none 2026 undefined 1/abbc 2 undefined
// Compiled to LLVM IR here (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("match array properties compile in a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "match-result-props-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    "function where(text: string, re: RegExp): string {",
    "  const m = re.exec(text);",
    '  if (!m) return "none";',
    "  return `${m[0]} at ${m.index} of ${m.input.length}`;",
    "}",
    "const dated = /(?<year>\\d{4})-(?<month>\\d{2})/;",
    "function year(text: string): string | undefined {",
    "  return text.match(dated)?.groups?.year;",
    "}",
    "function span(text: string): string {",
    "  const { index, input } = /b+/.exec(text)!;",
    "  return `${index}/${input}`;",
    "}",
    'const pattern = new RegExp("c(d)?", "g");',
    'const loose = pattern.exec("xxcd");',
    'console.log(where("aabba", /b+/), where("zz", /b/), year("on 2026-12"), year("never"), span("abbc"), loose?.index, loose?.groups);',
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
