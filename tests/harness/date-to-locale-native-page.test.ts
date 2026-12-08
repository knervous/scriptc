// A Date's toLocaleString(), toLocaleDateString() and toLocaleTimeString() without a locale in a native page program
// (the LLVM lane's browser target, on the native host). The browser target hands them to the page's Date, which the
// LLVM lane does not have (SC3001 date.hostStr:toLocaleTimeString). The native host's default locale is en-US, as for a
// number's toLocaleString() there, so they now format Node's en-US forms over the local time parts. Linked against the
// host and run, under two time zones too, the program printed what Node prints in en-US:
//   3:05:09 PM | 12/6/2026 | 12/6/2026, 3:05:09 PM
//   12:00:00 AM | 1/1/2026 | 1/1/2026, 12:00:00 AM
//   12:30:59 PM | 7/31/1999 | 7/31/1999, 12:30:59 PM
//   9:07:01 AM | 3/9/2026 | 3/9/2026, 9:07:01 AM
//   11:59:58 PM Invalid Date Invalid Date
// Compiled to LLVM IR here (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a Date's toLocale*String() without a locale is en-US in a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "date-to-locale-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    'const days = [new Date("2026-12-06T15:05:09"), new Date("2026-01-01T00:00:00"), new Date("1999-07-31T12:30:59"), new Date("2026-03-09T09:07:01")];',
    'for (const d of days) console.log(d.toLocaleTimeString(), "|", d.toLocaleDateString(), "|", d.toLocaleString());',
    "const stamp = (at: number): string => new Date(at).toLocaleTimeString();",
    'console.log(stamp(new Date("2026-05-05T23:59:58").getTime()), new Date(NaN).toLocaleTimeString(), new Date("x").toLocaleString());',
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
