import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";

// On the web host, `typeof <page global>` is one host call answering the typeof (js.typeofGlobal.<name>) rather than a
// read of the global's value across and a host typeof; and once the host says the binding can never change (a
// non-configurable, non-writable property: js.globalStable.<name>), the module keeps the answer and asks no more.
const source = `
declare const TPG_FIXED: unknown, TPG_OPEN: unknown;
let a = "", b = "";
for (let i = 0; i < 100; i++) { a = typeof TPG_FIXED; b = typeof TPG_OPEN; }
(globalThis as Record<string, unknown>)["TPG_OUT"] = a + " " + b;
export {};
`;

test("typeof of a page global: one call per evaluation, none once the binding is fixed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-typeof-globals-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(entry, source);
    const result = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", release: true, browser: true, dynModel: "native", conditions: ["wasmgc"] });
    expect(result.ok, JSON.stringify(!result.ok && result.diagnostics)).toBe(true);
    Object.defineProperty(globalThis, "TPG_FIXED", { value: 1, writable: false, configurable: false });
    (globalThis as Record<string, unknown>)["TPG_OPEN"] = "x";
    const calls = new Map<string, number>();
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = ((mod: WebAssembly.Module, imports: Record<string, Record<string, unknown>>) => {
      WebAssembly.instantiate = instantiate;
      for (const [ns, table] of Object.entries(imports ?? {})) {
        if (typeof table !== "object" || table === null) continue;
        const copy: Record<string, unknown> = {};
        for (const [k, f] of Object.entries(table))
          copy[k] = typeof f === "function" ? function (this: unknown, ...a: unknown[]) { calls.set(k, (calls.get(k) ?? 0) + 1); return (f as (...x: unknown[]) => unknown).apply(this, a); } : f;
        imports[ns] = copy;
      }
      return instantiate.call(WebAssembly, mod, imports);
    }) as typeof WebAssembly.instantiate;
    try {
      const program = await instantiateWasmGc(new Uint8Array(await readFile(outPath)), {});
      await program.main();
    } finally { WebAssembly.instantiate = instantiate; }
    expect((globalThis as Record<string, unknown>)["TPG_OUT"]).toBe("number string");
    expect(calls.get("js.typeofGlobal.TPG_FIXED")).toBe(1);
    expect(calls.get("js.globalStable.TPG_FIXED")).toBe(1);
    expect(calls.get("js.typeofGlobal.TPG_OPEN")).toBe(100);
    expect(calls.get("js.globalStable.TPG_OPEN")).toBe(1);
    expect([...calls.keys()].filter((k) => /^js\.(global\.TPG|typeof$)/.test(k))).toEqual([]);
  } finally {
    delete (globalThis as Record<string, unknown>)["TPG_OPEN"];
    delete (globalThis as Record<string, unknown>)["TPG_OUT"];
    await rm(dir, { recursive: true, force: true });
  }
});
