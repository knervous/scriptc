import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { moduleSpecifiersOf, NpmGraphBuilder } from "./npm-node.js";
import { setBrowserTarget } from "./browser-target.js";
import { NodePackageResolver } from "./npm.js";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const fixturesRoot = fileURLToPath(new URL("../../../../tests/fixtures/npm/", import.meta.url));
const fixture = (...parts: string[]): string => join(fixturesRoot, ...parts);
const portable = (path: string): string => path.replaceAll("\\", "/");

test("a bare '.' or '..' ESM import inside a package is the directory's index in a browser build, as bundlers read it", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptc-dot-import-"));
  const pkg = join(dir, "node_modules", "dotpkg");
  try {
    mkdirSync(join(pkg, "es", "parts", "deep"), { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "dotpkg", module: "es/index.js", main: "es/index.js" }));
    writeFileSync(join(pkg, "es", "index.js"), "export { twice } from './parts/twice.js';\nexport { thrice } from './parts/deep/thrice.js';\n");
    writeFileSync(join(pkg, "es", "parts", "index.js"), "export const base = 7;\n");
    writeFileSync(join(pkg, "es", "parts", "twice.js"), "import { base } from '.';\nexport const twice = () => base * 2;\n");
    writeFileSync(join(pkg, "es", "parts", "deep", "thrice.js"), "import { base } from '..';\nexport const thrice = () => base * 3;\n");
    writeFileSync(join(dir, "main.ts"), "import { twice } from 'dotpkg';\nconsole.log(twice());\n");
    const graphOf = () => { const b = new NpmGraphBuilder(); b.addImport(join(dir, "main.ts"), "dotpkg"); return b.finish(); };
    // Node's ESM resolver reads '.' as a package name: outside a browser build that stays an error.
    expect(graphOf().errors.map(e => e.message).join("\n")).toMatch(/'\.'/);
    setBrowserTarget(true);
    try {
      const graph = graphOf();
      expect(graph.errors).toEqual([]);
      expect(portable(graph.edges.find(e => e.specifier === ".")?.to ?? "")).toMatch(/dotpkg\/es\/parts\/index\.js$/);
      expect(portable(graph.edges.find(e => e.specifier === "..")?.to ?? "")).toMatch(/dotpkg\/es\/parts\/index\.js$/);
    } finally { setBrowserTarget(false); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("collects import.meta.resolve literals as resolution-only edges", () => {
  const result = moduleSpecifiersOf(
    'export const relative = import.meta.resolve("./asset.js");\n' +
      'export const packageUrl = import.meta.resolve("example-package");\n',
    "/project/index.mjs",
  );
  expect(result.uses).toEqual([
    {
      specifier: "./asset.js",
      static: false,
      require: false,
      requireLocal: false,
      requireViaHelper: false,
      dynamicImport: false,
      importMetaResolve: true,
    },
    {
      specifier: "example-package",
      static: false,
      require: false,
      requireLocal: false,
      requireViaHelper: false,
      dynamicImport: false,
      importMetaResolve: true,
    },
  ]);
});

test("runtime introspection keeps import and require export conditions separate", () => {
  const entry = fixture("cases", "dual-entry", "main.ts");
  const builder = new NodePackageResolver();
  const imported = builder.resolveForIntrospection(entry, "dual", "import");
  const required = builder.resolveForIntrospection(entry, "dual", "require");
  expect(imported).not.toBeNull();
  expect(required).not.toBeNull();
  if (imported === null || required === null) return;
  expect(portable(imported)).toMatch(/\/dual\/index\.mjs$/);
  expect(portable(required)).toMatch(/\/dual\/index\.cjs$/);
});
