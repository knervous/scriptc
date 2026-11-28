import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";

// On the web host a compiled WeakMap / WeakSet keeps an ordinary compiled key's entries on the key (a hidden table from
// the collection to the value), so its operations make no host call; a page value as key still goes to a page
// WeakMap, made on first use.
// The keys come from JavaScript, as a compiled-in library's objects do: dyn objects, arrays and functions.
const helper = "export function key(i) { return i % 3 === 0 ? { i } : i % 3 === 1 ? [i] : () => i; }\n";
const source = `
import { key } from "./helper.js";
const wm = new WeakMap<object, number>(), ws = new WeakSet<object>();
const keys: object[] = [];
for (let i = 0; i < 50; i++) keys.push(key(i) as object);
let sum = 0;
for (let r = 0; r < 4; r++) for (const k of keys) { wm.set(k, (wm.get(k) ?? 0) + 1); ws.add(k); if (wm.has(k) && ws.has(k)) sum++; }
for (const k of keys) wm.delete(k);
const page = (globalThis as Record<string, unknown>)["TWM_PAGE"] as object;
(globalThis as Record<string, unknown>)["TWM_OUT"] = [sum, wm.has(keys[0]!), wm.set(page, 9).get(page), wm instanceof WeakMap].join(" ");
export {};
`;

test("a WeakMap over compiled keys makes no host call; a page key reaches a page WeakMap", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-weakmap-keys-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(entry, source);
    await writeFile(join(dir, "helper.js"), helper);
    const result = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", release: true, browser: true, dynModel: "native", conditions: ["wasmgc"] });
    expect(result.ok, JSON.stringify(!result.ok && result.diagnostics)).toBe(true);
    (globalThis as Record<string, unknown>)["TWM_PAGE"] = { page: true };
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
      await (await instantiateWasmGc(new Uint8Array(await readFile(outPath)))).main();
    } finally { WebAssembly.instantiate = instantiate; }
    expect((globalThis as Record<string, unknown>)["TWM_OUT"]).toBe("200 false 9 true");
    // The page key's set and get, and the page WeakMap made for it: nothing for the 50 compiled keys.
    // The page key alone: its key check (set and get), the page WeakMap made for it, one set and one get. Before, each of
    // the 50 compiled keys' operations crossed too (201 js.weakMapSet calls, with js.instanceOf receiver checks).
    expect(Object.fromEntries([...calls].filter(([k]) => /weak|Weak|instanceOf|construct/.test(k)))).toEqual({
      "js.weakKeyOk": 2, "js.global.WeakMap": 1, "js.construct.0": 1, "js.weakMapSet": 1, "js.weakMapGet@d2": 1,
    });
  } finally {
    for (const k of ["TWM_PAGE", "TWM_OUT"]) delete (globalThis as Record<string, unknown>)[k];
    await rm(dir, { recursive: true, force: true });
  }
});
