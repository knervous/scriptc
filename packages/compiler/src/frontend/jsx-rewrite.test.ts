import { afterAll, expect, test } from "vitest";
import { rewriteJsx } from "./jsx-rewrite.js";
import { closeSourceParser, parseSourceFile } from "./ts7/source-parser-node.js";

afterAll(closeSourceParser);

const PRAGMA = "/** @jsxImportSource rt */\n";
const rewrite = (body: string, name = "/virtual/view.tsx"): string | null => rewriteJsx(name, PRAGMA + body, parseSourceFile);
/** The rewritten body without the import the rewrite puts on the first line. */
const body = (out: string | null): string => (out ?? "").replace(/^import \{[^}]*\} from "rt\/jsx-runtime"; /, "").slice(PRAGMA.length);

test("elements become runtime calls: tags, attributes, spreads, keys and children", () => {
  const out = rewrite(`const a = <div class="x" data-id={id} {...rest} hidden key={k}><b>{n}</b> &amp; text</div>;`);
  expect(out?.startsWith(`import { jsx as __scriptwJsx, jsxs as __scriptwJsxs } from "rt/jsx-runtime"; ${PRAGMA}`)).toBe(true);
  expect(body(out)).toBe(`const a = __scriptwJsxs("div", { class: "x", "data-id": id, ...rest, hidden: true, children: [__scriptwJsx("b", { children: n }), " & text"] }, k);`);
});

test("a capitalised or member tag is the expression it names; namespaced and dashed tags are strings", () => {
  expect(body(rewrite(`const a = <Item.View x={1} />;`))).toBe(`const a = __scriptwJsx(Item.View, { x: 1 });`);
  expect(body(rewrite(`const a = <my-el />;`))).toBe(`const a = __scriptwJsx("my-el", {  });`);
  expect(body(rewrite(`const a = <svg:rect />;`))).toBe(`const a = __scriptwJsx("svg:rect", {  });`);
});

test("children: React's whitespace rules, comments dropped, spread children, nested JSX in expressions", () => {
  expect(body(rewrite(`const a = <p>\n  two\n  lines   here\n</p>;`))).toBe(`const a = __scriptwJsx("p", { children: "two lines   here"\n\n\n });`);
  expect(body(rewrite(`const a = <ul>{/* c */}{xs.map((x) => <li key={x}>{x}</li>)}</ul>;`)))
    .toBe(`const a = __scriptwJsx("ul", { children: xs.map((x) => __scriptwJsx("li", { children: x }, x)) });`);
  expect(body(rewrite(`const a = <ul>{...xs}</ul>;`))).toBe(`const a = __scriptwJsxs("ul", { children: [...xs] });`);
});

test("a fragment imports the runtime's Fragment", () => {
  const out = rewrite(`const a = <><b /></>;`);
  expect(out).toContain(`Fragment as __scriptwFragment } from "rt/jsx-runtime"`);
  expect(body(out)).toBe(`const a = __scriptwJsx(__scriptwFragment, { children: __scriptwJsx("b", {  }) });`);
});

test("every line keeps its number", () => {
  const src = `const a = (\n  <div>\n    <span>\n      x\n    </span>\n  </div>\n);\nconst after = 1;\n`;
  const out = rewrite(src)!;
  const lineOf = (text: string) => text.split("\n").findIndex((l) => l.includes("const after"));
  expect(lineOf(out)).toBe(lineOf(PRAGMA + src));
});

test("nothing to rewrite: no JSX, not a .tsx/.jsx file, classic JSX or no runtime named", () => {
  expect(rewrite(`const a = 1 < 2;`)).toBeNull();
  expect(rewriteJsx("/virtual/view.ts", PRAGMA + "const a = 1;", parseSourceFile)).toBeNull();
  expect(rewriteJsx("/virtual/view.tsx", "/** @jsx h */\nconst a = <b />;", parseSourceFile)).toBeNull();
  expect(rewriteJsx("/virtual/none/view.tsx", "const a = <b />;", parseSourceFile)).toBeNull();
});
