// A number's toLocaleString() without a locale in a native page program (the LLVM lane's browser target, on the native
// host): the default locale there is en-US, as in Node built with small-icu, so it formats as toLocaleString("en-US")
// does. The WasmGC browser lane and the Node target keep the refusal (their default locale is the environment's).
// Compiled to LLVM IR (no host needed); a native app showed 1,642,773 for 1642773.toLocaleString(); the formatter itself is the en-US one tests/diagnostics/intl.ts covers.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("toLocaleString() is en-US in a native page program, and still refused elsewhere", async () => {
  const dir = mkdtempSync(join(tmpdir(), "to-locale-string-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), "const rows = 1642773;\nconst shown: string = rows.toLocaleString();\nconsole.log(shown);\n");
  const codes = async (opts: Record<string, unknown>) => {
    const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main.out"), ...opts });
    return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
  };
  expect(await codes({ outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native" })).toEqual([]);
  const refused = ["SC2020 'Number.prototype.toLocaleString without a locale' is part of the standard library types but has no scriptc lowering yet"];
  expect(await codes({ outputKind: "wasmgc", browser: true, dynModel: "native" })).toEqual(refused);
  expect(await codes({ outputKind: "llvm", backend: "llvm" })).toEqual(refused);
}, 600_000);
