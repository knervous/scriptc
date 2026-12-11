// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
// project-gen --electron --native --bundle, built twice with nothing changed: the bundle step moves the executable and
// the page files from <out> into <productName>.app, and the next build empties <out> before it compiles in the app's
// own build folder (build-folder.ts), so nothing the compiler's early executable cache checks has changed and the second
// build runs no frontend, as a bare build's does. Needs the Electron host archive (SCRIPTW_ELECTRON_HOST_LIB) and the
// native toolchain; macOS only (an .app is a macOS bundle).
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test, vi } from "vitest";
import { compile } from "../index.js";
import { nativeCodegenTarget } from "../backend/targets.js";
import { electronNativeGen } from "./electron-native.js";

const hostLib = process.env["SCRIPTW_ELECTRON_HOST_LIB"];
const runs = process.platform === "darwin" && nativeCodegenTarget() !== null && process.env["SCRIPTC_NO_CACHE"] !== "1" &&
  hostLib !== undefined && existsSync(hostLib);
const bundleTest = runs ? test : test.skip;

const scratch: string[] = [];
afterAll(() => { for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function write(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** One `--bundle` build of `app` with the cache in `cache`: how many times the frontend ran, and the .app it wrote. */
async function bundleBuild(app: string, cache: string): Promise<{ frontends: number; bundle: string | undefined }> {
  const timing = process.env["SCRIPTC_TIMING"];
  process.env["SCRIPTC_TIMING"] = "1";
  let frontends = 0;
  const write = process.stderr.write.bind(process.stderr);
  const spy = vi.spyOn(process.stderr, "write").mockImplementation(((chunk: unknown, ...rest: unknown[]) => {
    if (String(chunk).includes('"phase":"frontend-load"')) frontends++;
    return String(chunk).startsWith("scriptc timing") || String(chunk).startsWith("scriptc frontend") ? true : write(chunk as string, ...(rest as []));
  }) as typeof process.stderr.write);
  try {
    const r = await electronNativeGen({ app, electron: 43, hostLib: hostLib!, bundle: true, migrate: false }, (entry, outPath, options) =>
      compile(entry, { ...options, outPath, outDir: dirname(outPath), partial: true, cacheDir: cache } as Parameters<typeof compile>[1]) as never);
    return { frontends, bundle: r.bundle };
  } finally {
    spy.mockRestore();
    if (timing === undefined) delete process.env["SCRIPTC_TIMING"];
    else process.env["SCRIPTC_TIMING"] = timing;
  }
}

bundleTest("an unchanged app's second --bundle build runs no frontend", { timeout: 900_000 }, async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-bundle-rebuild-")));
  scratch.push(root);
  const app = join(root, "app"), cache = join(root, "cache");
  mkdirSync(cache, { mode: 0o700 });
  write(join(app, "package.json"), JSON.stringify({ name: "rebuilt", productName: "Rebuilt", version: "1.0.0", main: "dist/main/index.js", type: "module" }));
  write(join(app, "node_modules/electron/package.json"), JSON.stringify({ name: "electron", version: "43.0.0", types: "electron.d.ts" }));
  write(join(app, "node_modules/electron/electron.d.ts"), 'declare module "electron" {\n  export const app: { whenReady(): Promise<void>; quit(): void };\n}\n');
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(dirname(createRequire(import.meta.url).resolve("@types/node/package.json")), join(app, "node_modules/@types/node"), "dir");
  write(join(app, "src/main/index.js"), 'import { app } from "electron";\napp.whenReady().then(() => app.quit());\n');

  const first = await bundleBuild(app, cache);
  expect(first.bundle).toBe(join(app, ".scriptw/electron-native/Rebuilt.app"));
  expect(first.frontends).toBeGreaterThan(0);
  const second = await bundleBuild(app, cache);
  expect(second).toEqual({ frontends: 0, bundle: first.bundle });
});
