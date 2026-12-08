import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { exampleBody, packageExamples, packageProject, packageTarget } from "./package-program.js";

const root = realpathSync(mkdtempSync(join(tmpdir(), "scriptc-package-program-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));
function files(dir: string, all: Record<string, string>): string {
  for (const [file, text] of Object.entries(all)) { mkdirSync(dirname(join(root, dir, file)), { recursive: true }); writeFileSync(join(root, dir, file), text); }
  return join(root, dir);
}
const json = (v: unknown): string => JSON.stringify(v);

test("an example's imports become the names it needs; another module or a syntax error drops it", () => {
  expect(exampleBody('import { parse as p } from "pkg";\nconsole.log(p("a"));', "pkg")).toEqual({ code: 'const p = parse;\nconsole.log(p("a"));', names: ["p", "parse"] });
  expect(exampleBody("_.chunk([1, 2], 1);\n// => [[1], [2]]", "pkg")?.names).toEqual(["_"]);
  expect(exampleBody("const lib = require('pkg');\nexport const x: number = lib.a;", "pkg")).toMatchObject({ names: ["$package", "lib", "x"] });
  expect(exampleBody('import fs from "node:fs";\nfs.x();', "pkg")).toBeNull();
  expect(exampleBody("const = 1;", "pkg")).toBeNull();
});

test("an installed package: its browser entry, its dependencies compiled in, its README and @example code", () => {
  const dir = files("app", {
    "node_modules/dep/package.json": json({ name: "dep", main: "index.js" }),
    "node_modules/dep/index.js": "exports.n = 1;\n",
    "node_modules/pkg/package.json": json({ name: "pkg", exports: { ".": { types: "./index.d.ts", node: "./node.js", browser: "./web.js", default: "./other.js" } }, dependencies: { dep: "1", absent: "1" } }),
    "node_modules/pkg/web.js": 'export * from "./part.js";\n',
    "node_modules/pkg/part.js": "/**\n * Doubles.\n * @example\n * double(2);\n * // => 4\n * @param {number} x\n */\nexport function double(x) { return x * 2; }\n",
    "node_modules/pkg/README.md": "# pkg\n```js\nimport { double } from 'pkg';\nconst four = double(2);\n```\nThen:\n```js\nconsole.log(double(four));\n```\n```sh\nnpm i pkg\n```\n",
  });
  const target = packageTarget("pkg", dir)!;
  expect(target).toMatchObject({ name: "pkg", entry: join(dir, "node_modules/pkg/web.js"), specifier: "pkg", packages: ["pkg", "dep"], root: dir });
  expect(packageTarget("node_modules/pkg/web.js", dir)).toBeNull();
  expect(packageTarget("missing", dir)).toBeNull();
  const examples = packageExamples(target);
  expect(examples.map((e) => e.at)).toEqual(["README.md:2", "README.md:7", "part.js:1"]);
  // The second block uses the first one's name.
  expect(examples[1]!.code).toContain("const four = double(2);");
  const made = packageProject("pkg", undefined, true, dir)!;
  expect(made).toMatchObject({ package: "pkg", out: join(dir, ".scriptw/packages/pkg"), examples: 3 });
  expect(readFileSync(made.entry, "utf8")).toContain('import * as lib from "pkg";');
});

test("a package's own directory: the source of an entry that is not built, imported by path", () => {
  const dir = files("core", { "package.json": json({ name: "@x/core", exports: { ".": { import: "./dist/index.js" } } }), "src/index.ts": "export const a: number = 1;\n" });
  expect(packageTarget(dir, root)).toMatchObject({ name: "@x/core", entry: join(dir, "src/index.ts"), specifier: null, packages: [], root: dir });
  const made = packageProject(dir, undefined, false, root)!;
  expect(readFileSync(made.entry, "utf8")).toContain('import * as lib from "../../../../../src/index.ts";');
});
