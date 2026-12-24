import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { compile } from "../index.js";

const shared = process.env["SCRIPTC_SHARE_TS7_HOST"];
afterEach(() => {
  if (shared === undefined) delete process.env["SCRIPTC_SHARE_TS7_HOST"];
  else process.env["SCRIPTC_SHARE_TS7_HOST"] = shared;
});

/* The serial test runners (tests/wasmgc-browser) share one checker host between the compiles of a process. A compile's
 * services close with it, so a later compile whose file reads parse (a `define`, here) must not ask the ones the host was
 * made with: the read failed, the host's connection closed, and every compile after it failed too. */
test("a shared checker host reads files with the services of the compile in progress", async () => {
  // (The output has a folder of its own: a new file beside the sources retires the shared host.)
  const dir = await mkdtemp(join(tmpdir(), "scriptc-shared-host-")), out = await mkdtemp(join(tmpdir(), "scriptc-shared-host-out-"));
  try {
    process.env["SCRIPTC_SHARE_TS7_HOST"] = "1";
    await writeFile(join(dir, "mode.js"), `export const mode = () => process.env.NODE_ENV;\n`);
    await writeFile(join(dir, "first.ts"), `console.log("first");\n`);
    await writeFile(join(dir, "second.ts"), `import { mode } from "./mode.js";\nconsole.log(mode());\n`);
    await writeFile(join(dir, "third.ts"), `console.log("third");\n`);
    const build = async (name: string, define?: Record<string, string>): Promise<string[]> => {
      const entry = join(dir, `${name}.ts`);
      const options = { outDir: out, outPath: join(out, `${name}.wasm`), outputKind: "wasmgc" as const, browser: true, dynModel: "native" as const, batchRoots: [entry], ...(define ? { define } : {}) };
      const result = await compile(entry, options as Parameters<typeof compile>[1]);
      return result.ok ? [] : result.diagnostics.map((d) => d.message);
    };
    expect(await build("first")).toEqual([]);
    expect(await build("second", { "process.env.NODE_ENV": '"production"' })).toEqual([]);
    expect(await build("third")).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(out, { recursive: true, force: true });
  }
}, 60_000);
