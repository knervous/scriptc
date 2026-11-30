// experimentalHostMath: Math.sin, Math.cos and Math.tan are the host's own members, passed to the module as imports. A
// compiled program cannot reassign them (SC1090: a run-time fence in a dev build, a refusal in a release one). The
// loader binds what it found when it loaded: the engine's own functions as they are (they run no page code, so the call
// has no page-epoch bump), and a replacement the page had already made behind the module's page.touch export, whose
// entry moves the epoch (it may run page code). A replacement the page makes after the loader loaded is not seen, as
// the in-module kernels (the default) ignore every replacement.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";
import { wasmNodeArgs } from "../wasmgc-browser/node-flags.mjs";

const repo = join(import.meta.dirname, "../..");
const hostJs = join(repo, "packages/compiler/dist/backend/wasmgc/host.js");

async function build(hostMath: boolean): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "host-trig-"));
  writeFileSync(join(dir, "main.ts"), "console.log(String(Math.sin(0.5)) + ' ' + String(Math.cos(0.5)) + ' ' + String(Math.tan(0.5)));\n");
  const r = await compile(join(dir, "main.ts"), { outputKind: "wasmgc", outDir: dir, outPath: join(dir, "main.wasm"), browser: true, dynModel: "native", release: true, ...(hostMath ? { experimentalHostMath: true } : {}) });
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
  return join(dir, "main.wasm");
}

/** Runs the module in a fresh Node with the page's Math.sin replaced: before the loader loads, before instantiation,
 * after it, or not at all. */
function run(wasm: string, patch: "none" | "beforeLoader" | "before" | "after"): string {
  const runner = join(wasm, "..", "run.mjs");
  writeFileSync(runner, `import { readFileSync } from "node:fs";
const patched = (x) => 42 + x;
if (${JSON.stringify(patch)} === "beforeLoader") Math.sin = patched;
const { instantiateWasmGc } = await import(${JSON.stringify(pathToFileURL(hostJs).href)});
if (${JSON.stringify(patch)} === "before") Math.sin = patched;
const m = await instantiateWasmGc(readFileSync(process.argv[2]), { log: (...v) => console.log(...v) });
if (${JSON.stringify(patch)} === "after") Math.sin = patched;
try { await m.main(); } catch (e) { console.log("threw " + (e?.message ?? e)); }
console.log("page.touch " + typeof m.instance.exports["page.touch"]);
`);
  const r = spawnSync(process.execPath, [...wasmNodeArgs, runner, wasm], { encoding: "utf8", timeout: 60_000 });
  return r.stdout.trim();
}

describe("experimentalHostMath", () => {
  test("the module calls what the loader found: the engine's own, or a replacement made before it loaded", async () => {
    const js = `${Math.sin(0.5)} ${Math.cos(0.5)} ${Math.tan(0.5)}`;
    const host = await build(true), kernel = await build(false);
    // The host-trig module exports page.touch (the epoch-moving entry a replaced function is bound behind).
    expect(run(host, "none")).toBe(`${js}\npage.touch function`);
    expect(run(host, "beforeLoader")).toBe(`42.5 ${Math.cos(0.5)} ${Math.tan(0.5)}\npage.touch function`);
    expect(run(host, "before")).toBe(`${js}\npage.touch function`);
    expect(run(host, "after")).toBe(`${js}\npage.touch function`);
    // The in-module kernel sees no replacement (its bits are fdlibm's; this argument is one where every engine agrees)
    // and has no page.touch.
    for (const patch of ["beforeLoader", "before", "after"] as const) expect(run(kernel, patch)).toBe(`${js}\npage.touch undefined`);
  }, 120_000);
});
