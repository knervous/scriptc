import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { planElectronApp } from "./electron-gen.js";

const scratch: string[] = [];
afterEach(() => { for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function write(file: string, text: string): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
}

// An app built by a Vite config per layer (src/main, src/preload, src/renderer each build into dist/): JavaScript
// sources, package.json's main naming the main bundle, the page loaded by a file URL built from __dirname (a dev server
// in development), and a page entry named from the Vite root (/src/main.jsx). project-gen finds every layer and the page.
test.each([
  ['isDev ? "http://localhost:5173" : new URL("../dist/renderer/index.html", "file://" + __dirname).toString()'],
  ['new URL("../renderer/index.html", "file://" + __dirname + "/").href'],
  ['"file://" + path.join(__dirname, "../renderer/index.html")'],
])("a Vite-per-layer app's layers and page: loadURL(%s)", (url) => {
  const app = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-egen-plan-")));
  scratch.push(app);
  write(join(app, "package.json"), JSON.stringify({ name: "plan", main: "dist/main/index.cjs", type: "module" }));
  write(join(app, "src/main/index.js"), [
    'import path from "node:path";',
    'import { app, BrowserWindow } from "electron";',
    "const isDev = !app.isPackaged;",
    'const win = new BrowserWindow({ webPreferences: { preload: path.join(app.getAppPath(), "dist/preload/index.cjs") } });',
    `win.loadURL(${url});`,
  ].join("\n"));
  write(join(app, "src/preload/index.js"), 'import { contextBridge } from "electron";\ncontextBridge.exposeInMainWorld("api", {});\n');
  write(join(app, "src/renderer/index.html"), '<!doctype html><div id="root"></div><script type="module" src="/src/main.jsx"></script>\n');
  write(join(app, "src/renderer/src/main.jsx"), 'document.getElementById("root").textContent = "hi";\n');

  const plan = planElectronApp({ app, electron: 43 }, ".scriptw/electron");
  expect(plan.notes).toEqual([]);
  expect(plan.layers).toEqual([
    { kind: "main", source: "src/main/index.js", output: "dist/main/index.cjs" },
    { kind: "preload", source: "src/preload/index.js", output: "dist/preload/index.cjs" },
    { kind: "renderer", source: "src/renderer/src/main.jsx", output: "dist/renderer/src/main.js", page: "dist/renderer/index.html" },
  ]);
  expect([...plan.pageSourceFiles]).toEqual([["dist/renderer/index.html", join(app, "src/renderer/index.html")]]);
});

// Electron's main process is Node: no window, no document. project-gen --electron compiles it as its own layer with
// `nodeWorld` (a preload or a page without), where every module reads them as absent: `typeof` is "undefined" (so
// shared/early.js, which a page would also import, takes its "none" branch and never reads `window`), and a read throws
// its ReferenceError (the lowering's `global.undefRead`). The same modules compiled as a page keep them. Lowered to
// WasmGC here.
test("a main process layer (nodeWorld) has no window or document; the same modules as a page keep them", async () => {
  const app = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-egen-world-")));
  scratch.push(app);
  write(join(app, "package.json"), JSON.stringify({ name: "worlds", version: "1.0.0", type: "module" }));
  write(join(app, "node_modules/electron/package.json"), JSON.stringify({ name: "electron", version: "43.0.0", types: "electron.d.ts" }));
  write(join(app, "node_modules/electron/electron.d.ts"), 'declare module "electron" {\n  export const app: { whenReady(): Promise<void> };\n}\n');
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(dirname(createRequire(import.meta.url).resolve("@types/node/package.json")), join(app, "node_modules/@types/node"), "dir");
  write(join(app, "src/shared/early.js"), 'export const early = typeof window !== "undefined" ? window.location.href : "none";\n');
  write(join(app, "src/main/index.js"), [
    'import { app } from "electron";',
    'import { early } from "../shared/early.js";',
    'let title = "";',
    "try { title = document.title; } catch (e) { title = e.name; }",
    "app.whenReady().then(() => console.log(typeof window, typeof document, title, early));",
  ].join("\n") + "\n");

  const { compile } = await import("../index.js");
  const absentReads = async (nodeWorld: boolean): Promise<string[]> => {
    const seen = new Set<string>();
    const out = join(app, nodeWorld ? "main.wasm" : "page.wasm");
    const r = await compile(join(app, "src/main/index.js"), {
      outputKind: "wasmgc", browser: true, dynModel: "native", nodeHost: true, hostModules: ["electron"], outPath: out, outDir: app,
      ...(nodeWorld ? { nodeWorld: true } : {}),
      // Each absent read of window or document in the lowered program: the global it names and its source file.
      onLowered: (module: { functions: unknown[] }) => JSON.stringify(module.functions, (_key, value: unknown) => {
        const node = value as { kind?: string; fn?: string; args?: { kind?: string; value?: unknown }[]; loc?: { file?: string } } | null;
        if (node?.kind === "libCall" && node.fn === "global.undefRead" && node.args?.[0]?.kind === "strLit" && ["window", "document"].includes(String(node.args[0].value))) {
          seen.add(`${String(node.args[0].value)} ${node.loc?.file?.slice(app.length + 1)}`);
        }
        return value;
      }),
    } as never);
    expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code}: ${d.message} (${d.loc?.file ?? ""})`)).toEqual([]);
    return [...seen].sort();
  };
  expect(await absentReads(true)).toEqual(["document src/main/index.js"]);
  expect(await absentReads(false)).toEqual([]);
}, 300_000);
