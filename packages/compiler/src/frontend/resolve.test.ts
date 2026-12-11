import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { clearResolveCaches, projectDtsRuntimeSibling, resolveProjectModule, resolveWorkspaceSourceModule, setProjectPathMappings, setProjectRealm } from "./resolve.js";

const fixturesRoot = join(import.meta.dirname, "../../../..", "tests/fixtures");

test("resolver reset clears the active project package realm", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-resolve-reset-"));
  try {
    const src = join(dir, "src");
    const declaration = join(src, "value.d.ts");
    const runtime = join(src, "value.js");
    await mkdir(src);
    await Promise.all([
      writeFile(join(dir, "package.json"), '{"type":"module"}\n'),
      writeFile(declaration, "export declare const value: number;\n"),
      writeFile(runtime, "export const value = 1;\n"),
    ]);

    clearResolveCaches();
    setProjectRealm(join(src, "main.ts"));
    expect(projectDtsRuntimeSibling(declaration)).toBe(runtime);
    setProjectPathMappings({ "@app/value": [join(src, "value")] });
    expect(resolveProjectModule(join(src, "main.ts"), "@app/value")).toBe(runtime);

    clearResolveCaches();
    expect(projectDtsRuntimeSibling(declaration)).toBeNull();
    expect(resolveProjectModule(join(src, "main.ts"), "@app/value")).toBeNull();
  } finally {
    clearResolveCaches();
    await rm(dir, { recursive: true, force: true });
  }
});

test("source-only workspace packages are project modules while JavaScript packages stay external", () => {
  const sourceEntry = join(fixturesRoot, "workspace-source/main.ts");
  const sourceDir = realpathSync(join(fixturesRoot, "workspace-source/node_modules/wssource"));
  const sourceModule = join(sourceDir, "index.ts");
  const sourceMember = join(sourceDir, "describe.ts");
  const jsEntry = join(fixturesRoot, "npm/cases/workspace-linked/main.ts");

  clearResolveCaches();
  try {
    expect(resolveWorkspaceSourceModule(sourceEntry, "wssource")?.typesFile).toBe(sourceModule);
    expect(resolveProjectModule(sourceEntry, "wssource")).toBe(sourceModule);
    expect(resolveProjectModule(sourceModule, "./describe.js")).toBe(sourceMember);
    expect(resolveWorkspaceSourceModule(jsEntry, "wslinked")).toBeNull();
    expect(resolveProjectModule(jsEntry, "wslinked")).toBeNull();
  } finally {
    clearResolveCaches();
  }
});

test("compile conditions pick a package imports branch, for the resolver and the checker alike", async () => {
  const { analyze } = await import("../index.js");
  const { setCompileConditions } = await import("./resolve.js");
  const dir = await mkdtemp(join(tmpdir(), "scriptc-resolve-conditions-"));
  try {
    const src = join(dir, "src");
    await mkdir(src);
    await Promise.all([
      writeFile(join(dir, "package.json"), JSON.stringify({ type: "module", imports: { "#host": { wasmgc: "./src/host.link.ts", default: "./src/host.page.ts" } } })),
      writeFile(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true } })),
      writeFile(join(src, "host.link.ts"), "export function linked(): number { return 1; }\n"),
      writeFile(join(src, "host.page.ts"), "export function paged(): number { return 2; }\n"),
      writeFile(join(src, "main.ts"), 'import { linked } from "#host";\nconsole.log(linked());\n'),
    ]);
    const main = join(src, "main.ts");

    clearResolveCaches();
    setProjectRealm(main);
    expect(resolveProjectModule(main, "#host")).toBe(join(src, "host.page.ts"));
    setCompileConditions(["wasmgc"]);
    clearResolveCaches();
    setProjectRealm(main);
    expect(resolveProjectModule(main, "#host")).toBe(join(src, "host.link.ts"));
    setCompileConditions([]);

    const messages = (r: ReturnType<typeof analyze>) => (r.coverage.diagnostics ?? []).map((d) => d.message).join("\n");
    expect(messages(analyze(main, {}))).toMatch(/linked/);
    expect(messages(analyze(main, { conditions: ["wasmgc"] }))).not.toMatch(/linked/);
  } finally {
    const { setCompileConditions } = await import("./resolve.js");
    setCompileConditions([]);
    clearResolveCaches();
    await rm(dir, { recursive: true, force: true });
  }
});

test("an installed package whose compile-condition entry is TypeScript source is a project module", async () => {
  const { setCompileConditions } = await import("./resolve.js");
  const dir = realpathSync(await mkdtemp(join(tmpdir(), "scriptc-resolve-condition-source-")));
  try {
    const pkg = async (name: string, exports: unknown) => {
      const root = join(dir, "node_modules", name);
      await mkdir(join(root, "src"), { recursive: true });
      await mkdir(join(root, "dist"));
      await Promise.all([
        writeFile(join(root, "src/index.ts"), "export const value: number = 1;\n"),
        writeFile(join(root, "dist/index.js"), "export const value = 1;\n"),
        writeFile(join(root, "dist/index.d.ts"), "export declare const value: number;\n"),
        writeFile(join(root, "package.json"), JSON.stringify({ name, type: "module", exports })),
      ]);
    };
    await Promise.all([
      writeFile(join(dir, "main.ts"), 'import { value } from "condsrc";\nconsole.log(value);\n'),
      pkg("condsrc", { ".": { types: "./src/index.ts", wasmgc: "./src/index.ts", default: "./dist/index.js" } }),
      // The checker's "types" branch answers declarations: the two worlds would load different modules.
      pkg("conddts", { ".": { types: "./dist/index.d.ts", wasmgc: "./src/index.ts", default: "./dist/index.js" } }),
    ]);
    const main = join(dir, "main.ts");
    const source = join(dir, "node_modules/condsrc/src/index.ts");

    clearResolveCaches();
    expect(resolveProjectModule(main, "condsrc")).toBeNull();
    setCompileConditions(["wasmgc"]);
    clearResolveCaches();
    expect(resolveProjectModule(main, "condsrc")).toBe(source);
    expect(resolveProjectModule(main, "conddts")).toBeNull();
  } finally {
    setCompileConditions([]);
    clearResolveCaches();
    await rm(dir, { recursive: true, force: true });
  }
});

test("a project package-imports target with a declaration twin answers the runtime sibling", async () => {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-resolve-imports-runtime-"));
  try {
    const lib = join(dir, "lib");
    await mkdir(lib);
    await Promise.all([
      writeFile(
        join(dir, "package.json"),
        '{"type":"module","imports":{"#meta":"./lib/meta.mjs"}}\n',
      ),
      writeFile(join(lib, "meta.mjs"), 'export const version = "1.2.3";\n'),
      writeFile(join(lib, "meta.d.mts"), "export declare const version: string;\n"),
      writeFile(join(dir, "main.ts"), 'import { version } from "#meta";\nconsole.log(version);\n'),
    ]);
    clearResolveCaches();
    setProjectRealm(join(dir, "main.ts"));
    expect(resolveProjectModule(join(dir, "main.ts"), "#meta")).toBe(join(lib, "meta.mjs"));
    // The declaration alone stays a types-only answer.
    await rm(join(lib, "meta.mjs"));
    clearResolveCaches();
    setProjectRealm(join(dir, "main.ts"));
    expect(resolveProjectModule(join(dir, "main.ts"), "#meta")).toBe(join(lib, "meta.d.mts"));
  } finally {
    clearResolveCaches();
    await rm(dir, { recursive: true, force: true });
  }
});

test("a package's declarations resolve past an earlier export condition that has none, as TypeScript resolves them", async () => {
  const { resolveBareModule } = await import("./resolve.js");
  const dir = await mkdtemp(join(tmpdir(), "scriptc-resolve-types-fallback-"));
  try {
    const pkg = join(dir, "node_modules", "variants");
    await mkdir(join(pkg, "dist"), { recursive: true });
    await Promise.all([
      writeFile(join(dir, "main.ts"), 'import { variant } from "variants";\n'),
      writeFile(join(pkg, "package.json"), JSON.stringify({ name: "variants", version: "1.0.0", exports: { ".": { import: "./dist/index.mjs", require: "./dist/index.js", types: "./dist/index.d.ts" } } })),
      writeFile(join(pkg, "dist", "index.mjs"), "export function variant(name) {\n  return name\n}\n"),
      writeFile(join(pkg, "dist", "index.js"), "exports.variant = function (name) {\n  return name\n}\n"),
      writeFile(join(pkg, "dist", "index.d.ts"), "export declare function variant(name: string): string;\n"),
    ]);
    clearResolveCaches();
    const real = realpathSync(pkg);
    expect(resolveBareModule(join(dir, "main.ts"), "variants", "types-only")?.typesFile).toBe(join(real, "dist", "index.d.ts"));
    expect(resolveBareModule(join(dir, "main.ts"), "variants")?.typesFile).toBe(join(real, "dist", "index.d.ts"));
    // The runtime entry is still the first matching condition's.
    expect(resolveBareModule(join(dir, "main.ts"), "variants", "js-only")?.typesFile).toBe(join(real, "dist", "index.mjs"));
  } finally {
    clearResolveCaches();
    await rm(dir, { recursive: true, force: true });
  }
});

// An Electron app compiled whole (nodeResolutionModules): the main process resolves a package's exports as Node does,
// its pages as their bundler does. `split` ships a Node build and a browser build (when-exit's shape); the main process
// reaches it directly and through `shared-dep`, a page directly. The specifier a main-process module names carries the
// world, so the checker and this resolver answer one file: the bare name is the page's build everywhere, its Node world
// subpath Node's. A module both worlds reach keeps the page's answer, and the plan says so.
test("modules the main process reaches resolve package exports with Node's conditions, pages with the page's", async () => {
  const { setBrowserTarget, setNodeResolutionModules } = await import("./browser-target.js");
  const { moduleSpecifierSites, nodeWorldRewrite, resolutionWorldMisses, resolutionWorldNotes, setResolutionWorldEntry } = await import("./resolution-worlds.js");
  const { resolveBareModule } = await import("./resolve.js");
  const dir = realpathSync(await mkdtemp(join(tmpdir(), "scriptc-resolve-worlds-")));
  try {
    const pkg = async (name: string, json: object, files: Record<string, string>) => {
      const root = join(dir, "node_modules", name);
      await mkdir(root, { recursive: true });
      await writeFile(join(root, "package.json"), JSON.stringify({ name, version: "1.0.0", type: "module", ...json }));
      for (const [file, text] of Object.entries(files)) await writeFile(join(root, file), text);
    };
    await pkg("split", { exports: { node: "./node.js", default: "./browser.js" } }, {
      "node.js": 'export const world = "node";\n', "browser.js": 'export const world = "browser";\n',
    });
    await pkg("same", { exports: { ".": { import: "./index.js" } } }, { "index.js": "export const same = 1;\n" });
    await pkg("shared-dep", { exports: "./index.js" }, { "index.js": 'export { world } from "split";\n' });
    await mkdir(join(dir, "src"));
    const file = (name: string, text: string) => writeFile(join(dir, "src", name), text);
    await file("entry.ts", 'import "./page.js";\nimport "./main.js";\n');
    await file("main.js", [
      '// import { world } from "split" (a comment is no import)',
      'import { world } from "split";',
      'import { same } from "same";',
      'import "shared-dep";',
      'import "./both.js";',
      'const late = () => import("split");',
      'const text = `require("split")`;',
      // esbuild's require shim, a createRequire function, a template literal and an escaped name load it too.
      'const viaShim = () => __require("split"), viaCreated = () => createRequire(import.meta.url)("split");',
      'const viaTemplate = () => module.require(`split`), viaEscape = () => import("\\x73plit");',
      "export { world, same, late, text, viaShim, viaCreated, viaTemplate, viaEscape };",
    ].join("\n") + "\n");
    await file("page.js", 'import { world } from "split";\nimport "./both.js";\nexport { world };\n');
    await file("both.js", 'export { world } from "split";\n');
    const at = (name: string) => join(dir, "src", name);
    const split = (build: string) => join(dir, "node_modules/split", build);

    clearResolveCaches();
    setBrowserTarget(true);
    setNodeResolutionModules([at("main.js")]);
    setResolutionWorldEntry(at("entry.ts"));
    expect(resolveBareModule(at("main.js"), "split", "js-only")?.typesFile).toBe(split("browser.js"));
    expect(resolveBareModule(at("main.js"), "split/__scriptw_node__", "js-only")?.typesFile).toBe(split("node.js"));
    expect(resolveBareModule(at("main.js"), "split/__scriptw_node__", "js-only", "require")?.typesFile).toBe(split("node.js"));
    // The main process's own module and the package only it reaches name the Node build; a package whose answer is
    // the same in both worlds keeps its name.
    const main = await import("node:fs").then((fs) => fs.readFileSync(at("main.js"), "utf8"));
    expect(nodeWorldRewrite(at("main.js"), main)).toBe(main
      .replace('import { world } from "split";', 'import { world } from "split/__scriptw_node__";')
      .replace('import("split")', 'import("split/__scriptw_node__")')
      .replace('__require("split")', '__require("split/__scriptw_node__")')
      .replace('createRequire(import.meta.url)("split")', 'createRequire(import.meta.url)("split/__scriptw_node__")')
      .replace("module.require(`split`)", "module.require(`split/__scriptw_node__`)")
      .replace('import("\\x73plit")', 'import("split/__scriptw_node__")'));
    const dep = join(dir, "node_modules/shared-dep/index.js");
    expect(nodeWorldRewrite(dep, 'export { world } from "split";\n')).toBe('export { world } from "split/__scriptw_node__";\n');
    // A page's module, and one both worlds reach, keep the page's answer; the second is noted.
    expect(nodeWorldRewrite(at("page.js"), 'import { world } from "split";\n')).toBeNull();
    expect(nodeWorldRewrite(at("both.js"), 'export { world } from "split";\n')).toBeNull();
    expect(resolutionWorldNotes()).toEqual([expect.stringMatching(/both\.js runs in the main process and in a page, so its import of "split" resolves as the page's \(node_modules\/split\/browser\.js\), not as Node's \(node_modules\/split\/node\.js\)/)]);
    // The loaded program's syntax trees are read for the same sites: one the tokenizer missed fails the build. After an
    // `if (…)` the tokenizer reads `/` as a division, so the regular expression's quote hides the require from it.
    const hidden = 'if (globalThis.flag) /re"/.test("") || require("split");\n';
    expect(moduleSpecifierSites(hidden)).toEqual([]);
    const { parseSourceFile } = await import("./ts7/source-parser-node.js");
    const misses = resolutionWorldMisses([parseSourceFile(at("main.js"), main + hidden, "js")]);
    expect(misses.map((d) => [d.code, d.loc.start])).toEqual([["SC9001", (main + hidden).lastIndexOf('"split"')]]);
    expect(misses[0]!.message).toMatch(/did not see this require of "split"/);
    expect(resolutionWorldMisses([parseSourceFile(at("main.js"), main, "js")])).toEqual([]);

    // One world: no Node subpaths, nothing rewritten.
    clearResolveCaches();
    setNodeResolutionModules(null);
    setResolutionWorldEntry(at("entry.ts"));
    expect(resolveBareModule(at("main.js"), "split/__scriptw_node__", "js-only")).toBeNull();
    expect(nodeWorldRewrite(at("main.js"), main)).toBeNull();

    // The tokenizer: comments, strings, templates and regular expressions hold no imports; type-only ones are none.
    const specs = (text: string) => moduleSpecifierSites(text).map((s) => `${s.kind}:${s.spec}`);
    expect(specs([
      "#!/usr/bin/env node",
      'import a, { b as c } from "a"; import * as d from \'d\'; import "side";',
      'import type { T } from "types-only"; import type from "named-type"; import { type U, v } from "mixed";',
      'export * from "star"; export { e } from "named"; export type { F } from "export-type";',
      'const r = require("req"), q = require.resolve("not"), m = module.require("modreq"), o = other.require("not");',
      'const e = __require("esbuild-shim"), c = createRequire(import.meta.url)("created"), k = module.createRequire(__filename)("created2");',
      'const tl = require(`template`), td = import(`template-dyn`), ts = require(`not-${x}`), esc = require("\\x65scaped\\u{2d}name");',
      'const s = "import x from \'not\'"; const t = `${require("in-template")} require("not")`;',
      "const re = /import x from 'not'/g, div = 4 / 2 / 1; /* require('not') */",
      'if (x) { await import("dyn"); } const meta = import.meta.url;',
      'import fs = require("fs-ts");',
    ].join("\n"))).toEqual([
      "import:a", "import:d", "import:side", "import:named-type", "import:mixed", "import:star", "import:named",
      "require:req", "require:modreq", "require:esbuild-shim", "require:created", "require:created2",
      "require:template", "import:template-dyn", "require:escaped-name",
      "require:in-template", "import:dyn", "require:fs-ts",
    ]);
  } finally {
    const { setBrowserTarget, setNodeResolutionModules } = await import("./browser-target.js");
    setBrowserTarget(false);
    setNodeResolutionModules(null);
    clearResolveCaches();
    await rm(dir, { recursive: true, force: true });
  }
});

// A main process its app builds with Vite (electron-vite, or a layer's Vite config building for the server) resolves
// as Vite's server-side build does: `module` and `node` at their keys' positions in a package's exports. Without a
// bundler it resolves as Node does, `node` alone.
test("the main process's conditions are its bundler's: module and node under Vite, node under Node", async () => {
  const { setBrowserTarget, setNodeResolutionConditions, setNodeResolutionModules } = await import("./browser-target.js");
  const { resolveBareModule } = await import("./resolve.js");
  const dir = realpathSync(await mkdtemp(join(tmpdir(), "scriptc-resolve-world-conditions-")));
  try {
    const root = join(dir, "node_modules/three-way");
    await mkdir(root, { recursive: true });
    await writeFile(join(root, "package.json"), JSON.stringify({ name: "three-way", version: "1.0.0", exports: {
      ".": { module: "./esm.js", node: "./node.js", default: "./browser.js" },
      "./nested": { import: { module: "./esm.js", node: "./node.js" }, default: "./browser.js" },
    } }));
    for (const f of ["esm.js", "node.js", "browser.js"]) await writeFile(join(root, f), "export {};\n");
    await mkdir(join(dir, "src"));
    const main = join(dir, "src/main.js");
    await writeFile(main, 'import "three-way";\n');
    const at = (spec: string) => resolveBareModule(main, spec, "js-only")?.typesFile.slice(root.length + 1);
    setBrowserTarget(true);
    setNodeResolutionModules([main]);
    clearResolveCaches();
    expect([at("three-way"), at("three-way/__scriptw_node__"), at("three-way/__scriptw_node__/nested")]).toEqual(["esm.js", "node.js", "node.js"]);
    setNodeResolutionConditions(["module", "node"]);
    clearResolveCaches();
    expect([at("three-way"), at("three-way/__scriptw_node__"), at("three-way/__scriptw_node__/nested")]).toEqual(["esm.js", "esm.js", "esm.js"]);
  } finally {
    const { setBrowserTarget, setNodeResolutionConditions, setNodeResolutionModules } = await import("./browser-target.js");
    setBrowserTarget(false);
    setNodeResolutionModules(null);
    setNodeResolutionConditions(null);
    clearResolveCaches();
    await rm(dir, { recursive: true, force: true });
  }
});
