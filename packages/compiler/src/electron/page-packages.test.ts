import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { pagePackages } from "./page-packages.js";

let dir = "";
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("a page's packages: static and lazy imports, what packages require, and no import that only names types", () => {
  dir = mkdtempSync(join(tmpdir(), "scriptw-page-packages-"));
  const files: Record<string, string> = {
    "package.json": "{}",
    "src/page.ts": `import { draw } from "paint";\nimport { Options } from "only-types";\nimport type { Other } from "only-types";\nimport "./panel";\nconst o: Options & Other = {};\ndraw(o);\n`,
    "src/panel.ts": `// import "commented";\nexport const later = () => import("@scope/lazy/part");\n`,
    "node_modules/paint/package.json": `{"name":"paint","main":"index.js"}`,
    "node_modules/paint/index.js": `const { mix } = require("colors");\nexports.draw = (o) => mix(o);\n`,
    "node_modules/colors/package.json": `{"name":"colors","main":"index.js"}`,
    "node_modules/colors/index.js": `exports.mix = (o) => o;\n`,
    "node_modules/commented/package.json": `{"name":"commented","main":"index.js"}`,
    "node_modules/commented/index.js": ``,
    "node_modules/only-types/package.json": `{"name":"only-types","main":"index.js","types":"index.d.ts"}`,
    "node_modules/only-types/index.js": ``,
    "node_modules/only-types/index.d.ts": `export interface Options {}\nexport interface Other {}\n`,
    "node_modules/@scope/lazy/package.json": `{"name":"@scope/lazy","exports":{"./part":"./part.mjs"}}`,
    "node_modules/@scope/lazy/part.mjs": `export const part = 1;\n`,
  };
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
  expect(pagePackages(join(dir, "src/page.ts"))).toEqual(["@scope/lazy", "colors", "paint"]);
});
