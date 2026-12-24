// The fixtures of the pass that frees typed arrays early (backend/wasmgc/owned-bytes.ts), built with SCRIPTW_OWNED_BYTES=check: a
// freed array's storage is filled with 0xA5, so a read after the free changes what the program prints, and the module counts the
// arrays it should have freed and did not. (The gate runs the same fixtures without the check, where a leak shows only as memory.)
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, expect, test } from "vitest";
import type { CompileOptions } from "../src/index.js";

// Read when the emitter is loaded.
process.env["SCRIPTW_OWNED_BYTES"] = "check";
const { compile } = await import("../src/index.js"), { instantiateWasmGc } = await import("../src/backend/wasmgc/host.js");
const dir = mkdtempSync(join(tmpdir(), "scriptc-owned-check-")), fixtures = fileURLToPath(new URL("../../../tests/wasmgc-browser/fixtures/", import.meta.url));
afterAll(() => { rmSync(dir, { recursive: true, force: true }); delete process.env["SCRIPTW_OWNED_BYTES"]; });

for (const name of ["owned-typed-arrays", "owned-typed-arrays-handed", "owned-typed-arrays-records", "owned-typed-arrays-in-literals"]) {
  test(`${name}: nothing is read after it is freed, and nothing is left`, async () => {
    const entry = join(fixtures, `${name}.ts`), outPath = join(dir, `${name}.wasm`), out: string[] = [];
    const r = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev" } as CompileOptions);
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
    const m = await instantiateWasmGc(new Uint8Array(readFileSync(outPath)), { log: (...a: unknown[]) => { out.push(a.join(" ")); } });
    await m.main();
    expect(out.join("\n") + "\n").toBe(execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", entry], { encoding: "utf8" }));
    expect((m.instance.exports as { ownedLive?: { value: number } }).ownedLive?.value).toBe(0);
  }, 120000);
}
