// A page program compiled to an object with its native link info (`outputKind: "obj"`, `nativeLinkInfo: true`, the
// browser target on the LLVM lane). The object's code is emitted for the host island, which answers the page, as an
// executable's is; its link info named the engine island and the JavaScript engine instead, so a link that followed it
// paired the object with the wrong island. The link info now names the host island's units, as an executable's link
// adds them.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a page program's object names the host island in its link info", async () => {
  const dir = mkdtempSync(join(tmpdir(), "browser-object-link-info-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    'const el = document.createElement("div");',
    'el.textContent = "x";',
    "console.log(el.textContent);",
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main.o"), outputKind: "obj", backend: "llvm", browser: true, dynModel: "native", nativeLinkInfo: true,
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
  if (!r.ok || r.artifact.kind !== "obj" || r.artifact.nativeLinkInfo === undefined) throw new Error("no link info");
  const pack = (r.artifact.nativeLinkInfo as unknown as { runtime_pack: { objects: (string | { path: string })[] } }).runtime_pack;
  const units = pack.objects.map((o) => (typeof o === "string" ? o : o.path).replace(/.*\//, ""));
  expect(units).toContain("scr_host_island.o");
  expect(units).not.toContain("scr_island.o");
}, 600_000);
