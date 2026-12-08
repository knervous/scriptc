/* A partial build in a project with noUnusedLocals: fencing a function's body leaves the import only that body read
 * unused, which is the fence's doing; the build passes instead of stopping at TypeScript's unused-declaration error. */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a declaration only a fenced body read does not stop the build", async () => {
  const dir = mkdtempSync(join(tmpdir(), "partial-fence-unused-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, noUnusedLocals: true, noUnusedParameters: true, allowImportingTsExtensions: true, noEmit: true } }));
  writeFileSync(join(dir, "label.ts"), "export function label(): string { return \"x\"; }\n");
  // A boolean and a string in one logical operator whose checker type is the boolean is refused (SC1042).
  writeFileSync(join(dir, "main.ts"), [
    'import { label } from "./label.ts";',
    "function risky(on: boolean): void {",
    "  const off = false;",
    "  console.log(off && label(), on);",
    "}",
    'try { risky(true); } catch (e) { console.log("fenced:", String(e).includes("fenced by a partial build")); }',
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", experimentalUndefinedSlots: false, partial: true, outPath: join(outDir, "main.ll"), outDir });
  expect((r.ok ? [] : r.diagnostics).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect((r as { partial?: { name: string }[] }).partial?.map((f) => f.name)).toEqual(["risky"]);
}, 600_000);
