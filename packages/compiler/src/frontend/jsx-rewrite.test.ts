import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { rewriteJsx, setBundlerJsxRuntimes } from "./jsx-rewrite.js";
import { closeSourceParser, parseSourceFile } from "./ts7/source-parser-node.js";
import { FrontendInputTracker } from "./input-tracker.js";
import { withSyntaxRewritten } from "./program.js";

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

// A Vite app's JSX: no tsconfig names a runtime, so the runtime is the bundler's (project-gen reads @vitejs/plugin-react
// from the layer's Vite config). It covers the files under its root only, and a tsconfig that names a runtime or
// classic JSX still decides; one that leaves JSX to the bundler ("preserve", or no "jsx") takes the bundler's.
test("a file whose tsconfig names no runtime takes its bundler's automatic runtime", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-jsx-")), src = `const a = <App />;`;
  try {
    const page = join(dir, "renderer", "src", "main.jsx"), other = join(dir, "main", "index.jsx");
    for (const sub of ["renderer/src", "main", "classic", "preserve"]) mkdirSync(join(dir, sub), { recursive: true });
    writeFileSync(join(dir, "classic", "tsconfig.json"), `{ "compilerOptions": { "jsx": "react" } }`);
    writeFileSync(join(dir, "preserve", "tsconfig.json"), `{ "compilerOptions": { "jsx": "preserve" } }`);
    expect(rewriteJsx(page, src, parseSourceFile)).toBeNull();
    setBundlerJsxRuntimes([{ root: join(dir, "renderer"), importSource: "react" }, { root: join(dir, "classic"), importSource: "react" }, { root: join(dir, "preserve"), importSource: "preact" }]);
    expect(rewriteJsx(page, src, parseSourceFile)).toBe(`import { jsx as __scriptwJsx, jsxs as __scriptwJsxs } from "react/jsx-runtime"; const a = __scriptwJsx(App, {  });`);
    expect(rewriteJsx(other, src, parseSourceFile)).toBeNull();
    expect(rewriteJsx(join(dir, "classic", "v.jsx"), src, parseSourceFile)).toBeNull();
    expect(rewriteJsx(join(dir, "preserve", "v.jsx"), src, parseSourceFile)).toContain(`from "preact/jsx-runtime"`);
  } finally {
    setBundlerJsxRuntimes(null);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the tsconfig that names a file's runtime is an input of every build that rewrites the file", () => {
  const dir = mkdtempSync(join(tmpdir(), "scriptw-jsx-input-")), src = "export const a = <App />;\n";
  try {
    const view = join(dir, "view.tsx"), config = join(dir, "tsconfig.json");
    writeFileSync(config, `{ "compilerOptions": { "jsx": "react-jsx", "jsxImportSource": "rt" } }`);
    const reads = (): string[] => {
      const tracker = new FrontendInputTracker();
      const out = tracker.run(() => withSyntaxRewritten(view, src));
      expect(out).toContain(`from "rt/jsx-runtime"`);
      return tracker.snapshot().probes.filter((p) => p.path === config).map((p) => p.op);
    };
    // The rewrite is made once and kept; the build that takes the kept one reads the config all the same.
    expect(reads()).toEqual(["file"]);
    expect(reads()).toEqual(["file"]);
    // And a config naming another runtime is another rewrite.
    writeFileSync(config, `{ "compilerOptions": { "jsx": "react-jsx", "jsxImportSource": "other" } }`);
    expect(withSyntaxRewritten(view, src)).toContain(`from "other/jsx-runtime"`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
