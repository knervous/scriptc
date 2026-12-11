import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { packageWorkers, pageModules, pageStyles, sheetReferences } from "./page-styles.js";
import { scopeCssModule } from "../frontend/css-modules.js";

const roots: string[] = [];
afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); });
function project(files: Record<string, string>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "scriptw-page-styles-")));
  roots.push(root);
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), text); }
  return root;
}
const stylesOf = (root: string) => pageStyles(pageModules([join(root, "main.ts")]), root);

test("a page's imported stylesheets join one sheet in the order its modules run", () => {
  const root = project({
    "main.ts": `import { a } from "./a.ts";\nimport "./main.css";\nimport "./a.css";\nvoid import("./later.ts");\n// import "./no.css";\na();`,
    "a.ts": `import "./a.css";\nimport"widgets";\nexport const a = () => {};`,
    "later.ts": `import "./later.css";`,
    "main.css": ".main {}", "a.css": ".a {}", "later.css": ".later {}", "no.css": ".no {}",
    "node_modules/widgets/package.json": `{ "name": "widgets", "main": "index.js" }`,
    "node_modules/widgets/index.js": `import "./w.css"; import "shared/dist/all.css"; export {};`,
    "node_modules/widgets/w.css": ".widget {}",
    "node_modules/shared/package.json": `{ "name": "shared", "exports": { "./dist/*": "./build/*" } }`,
    "node_modules/shared/build/all.css": ".shared {}",
  });
  const { css, notes } = stylesOf(root);
  expect([...css.matchAll(/\.(\w+) \{\}/g)].map((m) => m[1])).toEqual(["a", "widget", "shared", "main", "later"]);
  expect(notes).toEqual([]);
});

test("a sheet's @imports go in its place, and the files it names ship beside it", () => {
  const root = project({
    "main.ts": `import "./css/main.css";`,
    "css/main.css": `@charset "utf-8";\n@import "./base.css";\n@import url("wide.css") (min-width: 9px);\n@import url(https://fonts.example/f.css);\n.x { background: url(../img/dot.png#a) url("data:image/png;base64,AA") }`,
    "css/base.css": `@font-face { src: url('font.ttf?v=1') }`, "css/wide.css": ".wide {}", "css/font.ttf": "font", "img/dot.png": "dot",
  });
  const { css, files, notes } = stylesOf(root);
  expect(css.startsWith("@import url(https://fonts.example/f.css);")).toBe(true);
  expect(css).toMatch(/src: url\("font-[0-9a-f]{8}\.ttf\?v=1"\)/);
  expect(css).toMatch(/@media \(min-width: 9px\) \{\n\.wide \{\}\n\}/);
  expect(css).toMatch(/url\("dot-[0-9a-f]{8}\.png#a"\) url\("data:image\/png;base64,AA"\)/);
  expect(files.map((f) => readFileSync(f.source, "utf8")).sort()).toEqual(["dot", "font"]);
  expect(notes).toEqual([]);
  expect(sheetReferences(join(root, "css/main.css")).sort()).toEqual(["../img/dot.png", "base.css", "font.ttf", "wide.css"]);
});

test("what it can't do is a note", () => {
  const root = project({
    "main.ts": `import names from "./x.css";\nimport "./y.scss";\nimport "./gone.css";\nimport "./z.css";`,
    "x.css": ".x {}", "y.scss": "", "z.css": ".z { src: url(icons.ttf) }",
  });
  expect(stylesOf(root).notes).toEqual([
    "main.ts imports names from ./x.css, which is not a CSS module (.module.css): class maps are not supported natively",
    "main.ts imports ./y.scss, which needs its preprocessor: import the CSS it makes",
    "main.ts imports ./gone.css, which is missing",
    "z.css names icons.ttf, which is missing (an asset the package's build copies in?)",
  ]);
});

test("a CSS module joins with its local names scoped as the compiler's class map names them", () => {
  const root = project({
    "main.ts": `import styles from "./panel.module.css";\nimport "./plain.css";`,
    "panel.module.css": ".panel { animation: fade 1s; }\n.panel > .title:hover, :global(.app) .panel {}\n@keyframes fade { from { opacity: 0 } }",
    "plain.css": ".plain {}",
  });
  const { css, notes } = stylesOf(root);
  const { names } = scopeCssModule(join(root, "panel.module.css"), readFileSync(join(root, "panel.module.css"), "utf8"));
  const [panel, title, fade] = [names.get("panel")!, names.get("title")!, names.get("fade")!];
  expect(panel).toMatch(/^_panel_[0-9a-f]{6}$/);
  expect(css).toContain(`.${panel} { animation: ${fade} 1s; }`);
  expect(css).toContain(`.${panel} > .${title}:hover, .app .${panel} {}`);
  expect(css).toContain(`@keyframes ${fade} {`);
  expect(css).toContain(".plain {}");
  expect(notes).toEqual([]);
});

test("the workers packages start themselves are found, and the ones made from a blob", () => {
  const root = project({
    "main.ts": `import "lib";\nnew Worker(new URL("./own.ts", import.meta.url));`, "own.ts": "",
    "node_modules/lib/package.json": `{ "name": "lib", "main": "index.js" }`,
    "node_modules/lib/index.js": `import "./blob.js";\nexport const start = () => new Worker(new URL("json.worker.js", import.meta.url), { type: "module" });\n`,
    "node_modules/lib/json.worker.js": "",
    "node_modules/lib/blob.js": `const start = (text) => {\n  const url = URL.createObjectURL(new Blob([text]));\n  return new Worker(url);\n};`,
  });
  const lib = join(root, "node_modules/lib");
  expect(packageWorkers(pageModules([join(root, "main.ts")]))).toEqual({
    workers: [{ source: join(lib, "json.worker.js"), file: join(lib, "index.js"), line: 2 }],
    blobs: [{ file: join(lib, "blob.js"), line: 2 }],
  });
});
