import { expect, test } from "vitest";
import { rewriteCjsNamespaceImports, rewriteCssModuleImports, rewriteJsonNamedImports, rewriteJsonRequires, scopeCssModule } from "./css-modules.js";

const SHEET = `/* .commented {} */
.card { color: red; animation: pop 1s, global-spin 2s; }
.card:hover .title, :global(.dark) .card, :local(.badge) {}
@media (min-width: 10.5px) { .title { content: ".notAClass"; } }
@keyframes pop { 50% { transform: scale(1.2); } }
.row { & .cell {} }`;

test("a CSS module's classes and declared animations are scoped; globals, strings and comments are not", () => {
  const { css, names } = scopeCssModule("/app/card.module.css", SHEET);
  expect([...names.keys()]).toEqual(["card", "title", "badge", "row", "cell", "pop"]);
  const n = (k: string) => names.get(k)!;
  expect(n("card")).toMatch(/^_card_[0-9a-f]{6}$/);
  expect(css).toContain(`.${n("card")} { color: red; animation: ${n("pop")} 1s, global-spin 2s; }`);
  expect(css).toContain(`.${n("card")}:hover .${n("title")}, .dark .${n("card")}, .${n("badge")} {}`);
  expect(css).toContain(`@media (min-width: 10.5px) { .${n("title")} { content: ".notAClass"; } }`);
  expect(css).toContain(`@keyframes ${n("pop")} {`);
  expect(css).toContain(`.${n("row")} { & .${n("cell")} {} }`);
  expect(css).toContain("/* .commented {} */");
});

test("the names depend on the file's name and text only", () => {
  const a = scopeCssModule("/one/card.module.css", SHEET).names.get("card");
  expect(scopeCssModule("/two/card.module.css", SHEET).names.get("card")).toBe(a);
  expect(scopeCssModule("/one/other.module.css", SHEET).names.get("card")).not.toBe(a);
  expect(scopeCssModule("/one/card.module.css", SHEET + "\n.x {}").names.get("card")).not.toBe(a);
});

test("an import of a CSS module becomes its class map, on the same line", () => {
  const files: Record<string, string> = { "/app/src/card.module.css": ".card {} .title {}" };
  const read = (f: string) => files[f] ?? null;
  const names = scopeCssModule("/app/src/card.module.css", files["/app/src/card.module.css"]!).names;
  const map = `{ "card": ${JSON.stringify(names.get("card"))}, "title": ${JSON.stringify(names.get("title"))} }`;
  const ts = rewriteCssModuleImports("/app/src/view.tsx", `import x from "y";\nimport styles from "./card.module.css";\nuse(styles.card);`, read);
  expect(ts).toBe(`import x from "y";\nconst styles: { readonly [key: string]: string } = ${map};\nuse(styles.card);`);
  const js = rewriteCssModuleImports("/app/src/view.jsx", `import * as s from './card.module.css'\nimport { card, title as t } from "./card.module.css";`, read);
  expect(js).toBe(`const s = /** @type {{ readonly [key: string]: string }} */ (${map});\nconst card = ${JSON.stringify(names.get("card"))}, t = ${JSON.stringify(names.get("title"))};`);
  expect(rewriteCssModuleImports("/app/src/view.tsx", `import styles from "./missing.module.css";`, read)).toBeNull();
  expect(rewriteCssModuleImports("/app/src/view.tsx", `import "./plain.css";`, read)).toBeNull();
});

test("a named import from a JSON module becomes its default import, destructured on the same line", () => {
  expect(rewriteJsonNamedImports(`import { version, name as title } from "../package.json";\nuse(version);`))
    .toBe(`import __scriptw_json_0 from "../package.json"; const { version, name: title } = __scriptw_json_0;\nuse(version);`);
  expect(rewriteJsonNamedImports(`import pkg, { version } from './p.json'`)).toBe(`import pkg from './p.json'; const { version } = pkg;`);
  expect(rewriteJsonNamedImports(`import data from "./d.json";`)).toBeNull();
});

test("a namespace import of a CommonJS package becomes its default import; an ES module's stays", () => {
  const cjs = (spec: string) => spec === "react-dom" || spec === "cjs-pkg/sub";
  expect(rewriteCjsNamespaceImports(`import * as ReactDOM from "react-dom";\nimport * as React from "react";\nimport D, * as Sub from 'cjs-pkg/sub'`, cjs))
    .toBe(`import ReactDOM from "react-dom";\nimport * as React from "react";\nimport Sub from 'cjs-pkg/sub'; const D = Sub;`);
  expect(rewriteCjsNamespaceImports(`import * as local from "./local.js";`, () => true)).toBeNull();
});

test("a CommonJS require of a JSON file beside it becomes the document in place", () => {
  const files: Record<string, string> = { "/p/lib/refs/schema.json": ` {"$id": "s", "n": [1, 2]}\n`, "/p/bad.json": "{nope" };
  const read = (f: string) => files[f] ?? null;
  expect(rewriteJsonRequires("/p/lib/core.js", `const s = require("./refs/schema.json"), b = require('../bad.json'), m = require("./missing.json");`, read))
    .toBe(`const s = ({"$id":"s","n":[1,2]}), b = require('../bad.json'), m = require("./missing.json");`);
  expect(rewriteJsonRequires("/p/a.js", `require("pkg")`, read)).toBeNull();
  // A document on several lines is put on one, so the lines after the require keep their numbers.
  files["/p/list.json"] = `[\n  { "code": "USD" },\n  { "code": "EUR" }\n]\n`;
  expect(rewriteJsonRequires("/p/currency.js", `const list = require('./list.json');\nexport default list;`, read))
    .toBe(`const list = ([{"code":"USD"},{"code":"EUR"}]);\nexport default list;`);
});
