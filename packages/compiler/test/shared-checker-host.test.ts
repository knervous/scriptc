import { expect, test } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../src/index.js";

// A test runner's compiles share one checker server per directory (SCRIPTC_SHARE_TS7_HOST=1). The server asks the load that
// opened it for every file, so that load's rewrites must still work once its compile has ended, and no compile may read a
// file as another compile's `define` left it.
test("compiles on a shared checker server write the modules separate compiles write", async () => {
  const dir = mkdtempSync(join(tmpdir(), "shared-host-"));
  const was = process.env["SCRIPTC_SHARE_TS7_HOST"];
  const write = (name: string, text: string): string => { const path = join(dir, name); writeFileSync(path, text); return path; };
  write("mode.js", 'export function mode() { if (process.env.NODE_ENV === "production") { return "production"; } else { return "development"; } }\n');
  write("late.js", "export function late(on) { var found = void 0; if (on) found = 3; return found; }\n");
  const plain = write("plain.ts", "console.log(1);\n");
  const mode = write("mode-main.ts", 'import { mode } from "./mode.js";\nconsole.log(mode());\n');
  const late = write("late-main.ts", 'import { late } from "./late.js";\nconsole.log(late(true), late(false));\n');
  const steps = [
    { entry: plain, define: undefined },
    { entry: mode, define: { "process.env.NODE_ENV": '"production"' } },
    { entry: mode, define: undefined },
    { entry: late, define: undefined },
  ];
  const modules = async (shared: boolean): Promise<string[]> => {
    if (shared) process.env["SCRIPTC_SHARE_TS7_HOST"] = "1"; else delete process.env["SCRIPTC_SHARE_TS7_HOST"];
    const out: string[] = [];
    for (const { entry, define } of steps) {
      const outPath = join(dir, "out.wasm");
      const options = { outDir: dir, outPath, outputKind: "wasmgc" as const, browser: true, dynModel: "native" as const, optimization: "dev" as const, batchRoots: [entry], ...(define ? { define } : {}) };
      const result = await compile(entry, options);
      out.push(result.ok ? readFileSync(outPath).toString("base64") : result.diagnostics.map((d) => d.message).join("\n"));
    }
    return out;
  };
  try {
    const separate = await modules(false), together = await modules(true);
    // Base64 of a module starts with its magic number: every step compiled.
    for (const module of separate) expect(module.slice(0, 5)).toBe("AGFzb");
    expect(separate[1]).not.toBe(separate[2]);
    steps.forEach((_, i) => expect(together[i] === separate[i], `step ${i}: ${together[i]!.slice(0, 200)}`).toBe(true));
  } finally {
    if (was === undefined) delete process.env["SCRIPTC_SHARE_TS7_HOST"]; else process.env["SCRIPTC_SHARE_TS7_HOST"] = was;
    rmSync(dir, { recursive: true, force: true });
  }
}, 120000);
