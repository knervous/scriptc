import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { bundlerJsxRuntimes, deferredRefusalLines, electronNativeGen, lazyStylesheets, mainProcessConditions, scaffoldConfig } from "./electron-native.js";

const scratch: string[] = [];
afterEach(() => { for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function write(file: string, text: string): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text);
}

// A layer's tsconfig lists a `types` package that only its own folder's node_modules holds (a renderer's bundler types):
// the scaffold, in another folder, takes the package's declaration file in `include`, as the layer's config resolves it.
// A name the scaffold's folder reaches stays a `types` name.
test("a layer's types the scaffold's folder cannot resolve join as their declaration files", () => {
  const app = realpathSync(mkdtempSync(join(tmpdir(), "scaffold-types-")));
  scratch.push(app);
  write(join(app, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, types: ["shared-env"] }, include: ["src"] }));
  write(join(app, "src/main.ts"), "export {};\n");
  write(join(app, "node_modules/shared-env/package.json"), JSON.stringify({ name: "shared-env", types: "index.d.ts" }));
  write(join(app, "node_modules/shared-env/index.d.ts"), "declare const sharedEnv: string;\n");
  write(join(app, "ui/tsconfig.json"), JSON.stringify({ compilerOptions: { types: ["page-env/client"] }, include: ["."] }));
  write(join(app, "ui/main.ts"), "export {};\n");
  write(join(app, "ui/node_modules/page-env/package.json"), JSON.stringify({ name: "page-env" }));
  write(join(app, "ui/node_modules/page-env/client.d.ts"), "declare module \"*?url\" { const url: string; export default url; }\n");
  const gen = join(app, ".scriptw/native-src");
  mkdirSync(gen, { recursive: true });
  const config = scaffoldConfig(app, gen, [join(app, "src/main.ts"), join(app, "ui/main.ts")], []) as {
    compilerOptions: { types: string[] }; include: string[];
  };
  expect(config.compilerOptions.types).toContain("shared-env");
  expect(config.compilerOptions.types).not.toContain("page-env/client");
  expect(config.include).toContain("../../ui/node_modules/page-env/client.d.ts");
});

// A bundler's output: the HTML links the entry's stylesheet, and each lazily imported chunk has one its JavaScript
// loads by name. A stylesheet another page links is that page's, and one no script names (a theme) is the app's to load.
test("a built page's lazy stylesheets are the ones its scripts load by name", () => {
  const dist = realpathSync(mkdtempSync(join(tmpdir(), "lazy-styles-")));
  scratch.push(dist);
  write(join(dist, "index.html"), `<link rel="stylesheet" crossorigin href="./assets/index-a1.css"><script type="module" src="./assets/index-a1.js"></script>`);
  write(join(dist, "about.html"), `<link href='./assets/about-b2.css' rel='stylesheet'>`);
  for (const f of ["index-a1.css", "about-b2.css", "report-c3.css", "chart-d4.css", "dark.css"]) write(join(dist, "assets", f), "");
  write(join(dist, "assets/index-a1.js"), `m.f=["assets/report-c3.js","assets/report-c3.css","assets/chart-d4.css","assets/about-b2.css"]`);
  expect(lazyStylesheets(join(dist, "index.html")).map((c) => c.href)).toEqual(["./assets/chart-d4.css", "./assets/report-c3.css"]);
  // The entry has no stylesheet of its own; its script names the folder. The bundler's default base is the root.
  write(join(dist, "plain.html"), `<script type="module" crossorigin src="/assets/plain-e5.js"></script>`);
  expect(lazyStylesheets(join(dist, "plain.html")).map((c) => c.href)).toEqual(["/assets/chart-d4.css", "/assets/report-c3.css"]);
  // A page written by hand, its files beside it.
  write(join(dist, "src/index.html"), `<link rel="stylesheet" href="style.css"><script type="module" src="./main.ts"></script>`);
  for (const f of ["style.css", "other.css", "main.ts"]) write(join(dist, "src", f), "");
  expect(lazyStylesheets(join(dist, "src/index.html"))).toEqual([]);
});

// A refusal the compile puts off until run time is no fence, so project-gen names it on its own line, with the file
// relative to the app and the line its offset falls on, once however often the compile reports it.
test("refusals put off until run time each get one line with their file and line", () => {
  const app = "/apps/todo";
  const text = "import x from 'y';\nvar P = class extends (_a = s.V, _a) {};\n";
  const at = text.indexOf("class");
  const lines = deferredRefusalLines(app, [
    { code: "SC1090", message: "extending computed expressions are not supported yet", file: "/apps/todo/node_modules/g/dist/index.js", start: at },
    { code: "SC1090", message: "extending computed expressions are not supported yet", file: "/apps/todo/node_modules/g/dist/index.js", start: at },
    { code: "SC2013", message: "no file" },
  ], (file) => file.endsWith("index.js") ? text : null);
  expect(lines).toEqual([
    "project-gen --electron --native: deferred to run time (node_modules/g/dist/index.js:2): SC1090 extending computed expressions are not supported yet",
    "project-gen --electron --native: deferred to run time: SC2013 no file",
  ]);
});

// A layer's JSX runtime is its Vite config's: the config nearest the layer's source (todometer's src/renderer/vite.config.js
// with `plugins: [react()]`), over that config's folder. A layer whose config has no React plugin, or the classic runtime,
// has none; an electron-vite config at the app's root covers the app.
test("a layer's JSX runtime comes from the React plugin in its nearest Vite config", () => {
  const app = "/apps/todo";
  const files: Record<string, string> = {
    "/apps/todo/src/renderer/vite.config.js": `import react from "@vitejs/plugin-react";\nexport default defineConfig({ plugins: [react()] });`,
    "/apps/todo/src/main/vite.config.js": `export default defineConfig({ build: {} });`,
    "/apps/todo/src/classic/vite.config.ts": `import react from '@vitejs/plugin-react'; export default { plugins: [react({ jsxRuntime: 'classic' })] };`,
    "/apps/todo/src/swc/vite.config.mjs": `import react from "@vitejs/plugin-react-swc"; export default { plugins: [react({ jsxImportSource: "@emotion/react" })] };`,
  };
  const read = (file: string) => files[file] ?? null;
  expect(bundlerJsxRuntimes(app, ["/apps/todo/src/renderer/src/main.jsx", "/apps/todo/src/main/index.js", "/apps/todo/src/classic/a.jsx", "/apps/todo/src/swc/b.tsx"], read)).toEqual([
    { root: "/apps/todo/src/renderer", importSource: "react", config: "/apps/todo/src/renderer/vite.config.js" },
    { root: "/apps/todo/src/swc", importSource: "@emotion/react", config: "/apps/todo/src/swc/vite.config.mjs" },
  ]);
  const ev = (file: string) => file === "/apps/ev/electron.vite.config.ts" ? `import react from "@vitejs/plugin-react"; export default { renderer: { plugins: [react()] } };` : null;
  expect(bundlerJsxRuntimes("/apps/ev", ["/apps/ev/src/renderer/src/main.tsx"], ev)).toEqual([
    { root: "/apps/ev", importSource: "react", config: "/apps/ev/electron.vite.config.ts" },
  ]);
});

// An app whose main process and page import packages that ship a Node build and a browser build (`{ "node": ...,
// "default": ... }`, when-exit's exports): the main process takes the Node build, as Node and electron-vite's main build
// do, and the page the browser build, as its bundler does. `both-w` is imported by each, so the program has both of its
// builds, one module each; `main-w` only by the main process and `page-w` only by the page. The program is built to LLVM
// IR here, and its string constants say which builds it holds.
test("the main process takes a package's Node build and a page its browser build", async () => {
  const app = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-egen-worlds-")));
  scratch.push(app);
  write(join(app, "package.json"), JSON.stringify({ name: "worlds", version: "1.0.0", main: "dist/main/index.cjs", type: "module" }));
  for (const name of ["both-w", "main-w", "page-w"]) {
    write(join(app, "node_modules", name, "package.json"), JSON.stringify({ name, version: "1.0.0", type: "module", exports: { node: "./node.js", default: "./browser.js" } }));
    for (const build of ["node", "browser"]) write(join(app, "node_modules", name, `${build}.js`), `export const where = "${name}:${build}-build";\n`);
  }
  write(join(app, "node_modules/electron/package.json"), JSON.stringify({ name: "electron", version: "43.0.0", types: "electron.d.ts" }));
  write(join(app, "node_modules/electron/electron.d.ts"), [
    'declare module "electron" {',
    "  export const app: { whenReady(): Promise<void>; isPackaged: boolean; getAppPath(): string };",
    "  export class BrowserWindow { constructor(options?: object); loadFile(file: string): Promise<void>; }",
    "}",
  ].join("\n") + "\n");
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(dirname(createRequire(import.meta.url).resolve("@types/node/package.json")), join(app, "node_modules/@types/node"), "dir");
  write(join(app, "src/main/index.js"), [
    'import path from "node:path";',
    'import { app, BrowserWindow } from "electron";',
    'import { where as both } from "both-w";',
    'import { where as main } from "main-w";',
    "console.log(both, main);",
    "app.whenReady().then(() => {",
    '  const win = new BrowserWindow({ webPreferences: { preload: path.join(app.getAppPath(), "dist/preload/index.cjs") } });',
    '  win.loadFile(path.join(app.getAppPath(), "dist/renderer/index.html"));',
    "});",
  ].join("\n") + "\n");
  write(join(app, "src/preload/index.js"), 'import { contextBridge } from "electron";\ncontextBridge.exposeInMainWorld("api", {});\n');
  write(join(app, "src/renderer/index.html"), '<!doctype html><div id="root"></div><script type="module" src="/src/main.js"></script>\n');
  write(join(app, "src/renderer/src/main.js"), 'import { where as both } from "both-w";\nimport { where as page } from "page-w";\ndocument.getElementById("root").textContent = both + page;\n');
  write(join(app, "host.a"), "");

  const { compile } = await import("../index.js");
  let ir = "";
  const built = electronNativeGen({ app, electron: 43, hostLib: join(app, "host.a"), migrate: false }, async (entry, outPath, options) => {
    const r = await compile(entry, { ...options, outputKind: "llvm", optimization: "dev", outDir: dirname(outPath), outPath: `${outPath}.ll` } as never);
    expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code}: ${d.message} (${d.loc?.file ?? ""})`)).toEqual([]);
    ir = readFileSync(`${outPath}.ll`, "utf8");
    throw new Error("built");
  });
  await expect(built).rejects.toThrow("built");
  const builds = ["both-w", "main-w", "page-w"].flatMap((name) => ["node", "browser"].map((build) => `${name}:${build}-build`));
  expect(builds.filter((b) => ir.includes(b))).toEqual(["both-w:node-build", "both-w:browser-build", "main-w:node-build", "page-w:browser-build"]);
}, 300_000);

// The main process's packages resolve as its bundler resolves them: a Vite config nearest its source that builds for the
// server (todometer's src/main/vite.config.js, `build: { ssr: true }`), or electron-vite's at the app's root, take Vite's
// server-side conditions, `module` and `node`. A Vite config that builds the page (no `ssr`), or none, leaves Node's.
test("the main process takes its Vite build's conditions, else Node's", () => {
  const files: Record<string, string> = {
    "/apps/todo/src/main/vite.config.js": `export default defineConfig({ build: { ssr: true, lib: { entry: "./index.js" } } });`,
    "/apps/todo/src/renderer/vite.config.js": `export default defineConfig({ plugins: [react()] });`,
    "/apps/ev/electron.vite.config.ts": `export default { main: {}, preload: {}, renderer: {} };`,
    "/apps/page/vite.config.ts": `export default defineConfig({ build: { outDir: "dist" } });`,
  };
  const read = (file: string) => files[file] ?? null;
  expect(mainProcessConditions("/apps/todo", "/apps/todo/src/main/index.js", read)).toEqual({ conditions: ["module", "node"], config: "/apps/todo/src/main/vite.config.js" });
  expect(mainProcessConditions("/apps/ev", "/apps/ev/src/main/index.ts", read)).toEqual({ conditions: ["module", "node"], config: "/apps/ev/electron.vite.config.ts" });
  expect(mainProcessConditions("/apps/page", "/apps/page/electron/main.ts", read)).toEqual({ conditions: ["node"], config: null });
  expect(mainProcessConditions("/apps/plain", "/apps/plain/main.js", read)).toEqual({ conditions: ["node"], config: null });
});

// Electron's main process is Node: no window, no document. In the program, the modules only the main process reaches
// read them as absent (`typeof` is "undefined", a read throws its ReferenceError: the lowering's `global.undefRead`),
// while a module the page also reaches (shared/early.js) and the page's own keep them. Built to the IR here.
test("the main process's own modules have no window or document; modules the page reaches keep them", async () => {
  const app = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-egen-window-")));
  scratch.push(app);
  write(join(app, "package.json"), JSON.stringify({ name: "worlds", version: "1.0.0", main: "dist/main/index.cjs", type: "module" }));
  write(join(app, "node_modules/electron/package.json"), JSON.stringify({ name: "electron", version: "43.0.0", types: "electron.d.ts" }));
  write(join(app, "node_modules/electron/electron.d.ts"), [
    'declare module "electron" {',
    "  export const app: { whenReady(): Promise<void>; getAppPath(): string };",
    "  export class BrowserWindow { constructor(options?: object); loadFile(file: string): Promise<void>; }",
    "}",
  ].join("\n") + "\n");
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(dirname(createRequire(import.meta.url).resolve("@types/node/package.json")), join(app, "node_modules/@types/node"), "dir");
  write(join(app, "src/shared/early.js"), 'export const early = typeof window !== "undefined" ? window.location.href : "none";\n');
  write(join(app, "src/main/index.js"), [
    'import path from "node:path";',
    'import { app, BrowserWindow } from "electron";',
    'import { early } from "../shared/early.js";',
    "let title = \"\";",
    "try { title = document.title; } catch (e) { title = e.name; }",
    "console.log(typeof window, title, early);",
    'app.whenReady().then(() => new BrowserWindow({}).loadFile(path.join(app.getAppPath(), "dist/renderer/index.html")));',
  ].join("\n") + "\n");
  write(join(app, "src/renderer/index.html"), '<!doctype html><div id="root"></div><script type="module" src="/src/main.js"></script>\n');
  write(join(app, "src/renderer/src/main.js"), 'import { early } from "../../shared/early.js";\ndocument.getElementById("root").textContent = typeof window + early;\n');
  write(join(app, "host.a"), "");

  const { compile } = await import("../index.js");
  let absent: string[] = [];
  const built = electronNativeGen({ app, electron: 43, hostLib: join(app, "host.a"), migrate: false }, async (entry, outPath, options) => {
    const r = await compile(entry, {
      ...options, outputKind: "llvm", optimization: "dev", outDir: dirname(outPath), outPath: `${outPath}.ll`,
      // Each absent read in the lowered program: the global it names and the source file it is in.
      onLowered: (module: { functions: unknown[] }) => JSON.stringify(module.functions, (_key, value: unknown) => {
        const node = value as { kind?: string; fn?: string; args?: { kind?: string; value?: unknown }[]; loc?: { file?: string } } | null;
        if (node?.kind === "libCall" && node.fn === "global.undefRead" && node.args?.[0]?.kind === "strLit") absent.push(`${String(node.args[0].value)} ${node.loc?.file?.slice(app.length + 1)}`);
        return value;
      }),
    } as never);
    expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code}: ${d.message} (${d.loc?.file ?? ""})`)).toEqual([]);
    throw new Error("built");
  });
  await expect(built).rejects.toThrow("built");
  absent = [...new Set(absent)].filter((a) => a.startsWith("window ") || a.startsWith("document "));
  expect(absent).toEqual(["document src/main/index.js"]);
}, 300_000);

// A require of a module the host serves (`electron`) inside a function, as todometer's token copy reads the clipboard in
// its IPC handler (`const { clipboard } = require("electron")`): an ordinary declaration over the module's value, where
// it stands. A relative module's nested require is still refused (its module would run there).
test("a require of the host's module inside a function compiles", async () => {
  const app = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-egen-nested-")));
  scratch.push(app);
  write(join(app, "package.json"), JSON.stringify({ name: "nested", version: "1.0.0", main: "dist/main/index.cjs", type: "module" }));
  write(join(app, "node_modules/electron/package.json"), JSON.stringify({ name: "electron", version: "43.0.0", types: "electron.d.ts" }));
  write(join(app, "node_modules/electron/electron.d.ts"), [
    'declare module "electron" {',
    "  export const app: { whenReady(): Promise<void>; getAppPath(): string; getName(): string };",
    "  export const clipboard: { writeText(text: string): void; readText(): string };",
    "  export class BrowserWindow { constructor(options?: object); loadFile(file: string): Promise<void>; }",
    "}",
  ].join("\n") + "\n");
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(dirname(createRequire(import.meta.url).resolve("@types/node/package.json")), join(app, "node_modules/@types/node"), "dir");
  write(join(app, "src/main/index.js"), [
    'import path from "node:path";',
    'import { app, BrowserWindow } from "electron";',
    "function copyToken(token) {",
    '  const { clipboard } = require("electron");',
    "  clipboard.writeText(token);",
    "  return clipboard.readText();",
    "}",
    "function name() {",
    '  const electron = require("electron");',
    "  return electron.app.getName();",
    "}",
    'console.log(copyToken("t"), name());',
    'app.whenReady().then(() => new BrowserWindow({}).loadFile(path.join(app.getAppPath(), "dist/renderer/index.html")));',
  ].join("\n") + "\n");
  write(join(app, "src/renderer/index.html"), '<!doctype html><div id="root"></div><script type="module" src="/src/main.js"></script>\n');
  write(join(app, "src/renderer/src/main.js"), 'document.getElementById("root").textContent = "page";\n');
  write(join(app, "host.a"), "");

  const { compile } = await import("../index.js");
  const deferred: string[] = [];
  const built = electronNativeGen({ app, electron: 43, hostLib: join(app, "host.a"), migrate: false, compile: { partial: true } }, async (entry, outPath, options) => {
    const r = await compile(entry, {
      ...options, outputKind: "llvm", optimization: "dev", outDir: dirname(outPath), outPath: `${outPath}.ll`,
      onDeferred: (d: { code: string; message: string }[]) => deferred.push(...d.map((x) => `${x.code}: ${x.message}`)),
    } as never);
    expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code}: ${d.message} (${d.loc?.file ?? ""})`)).toEqual([]);
    throw new Error("built");
  });
  await expect(built).rejects.toThrow("built");
  expect(deferred).toEqual([]);
}, 300_000);
