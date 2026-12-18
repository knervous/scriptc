import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { rewriteJsx, setBundlerJsxRuntimes } from "./jsx-rewrite.js";
import { closeSourceParser, parseSourceFile } from "./ts7/source-parser-node.js";
import { FrontendInputTracker } from "./input-tracker.js";
import { withSyntaxRewritten } from "./program.js";
import { setWasmGcLane } from "./browser-target.js";

afterAll(closeSourceParser);

const PRAGMA = "/** @jsxImportSource rt */\n";
const rewrite = (body: string, name = "/virtual/view.tsx"): string | null => rewriteJsx(name, PRAGMA + body, parseSourceFile);
/** The rewritten body without the pragma and the import the rewrite puts after it. */
const body = (out: string | null): string => (out ?? "").slice(PRAGMA.length).replace(/^import \{[^}]*\} from "rt\/jsx-runtime"; /, "");

test("elements become runtime calls: tags, attributes, spreads, keys and children", () => {
  const out = rewrite(`const a = <div class="x" data-id={id} {...rest} hidden key={k}><b>{n}</b> &amp; text</div>;`);
  expect(out?.startsWith(`${PRAGMA}import { jsx as __scriptwJsx, jsxs as __scriptwJsxs } from "rt/jsx-runtime"; `)).toBe(true);
  expect(body(out)).toBe(`const a = __scriptwJsxs("div", { class: "x", "data-id": id, ...rest, hidden: true, children: [__scriptwJsx("b", { children: n }), " & text"] }, k);`);
});

test("the runtime import goes after the file's leading pragmas, which count only there, and keeps every line", () => {
  const imp = `import { jsx as __scriptwJsx, jsxs as __scriptwJsxs } from "rt/jsx-runtime"; `;
  // `// @ts-nocheck` and `/// <reference .../>` must still lead the file for the checker to honour them.
  const src = `// @ts-nocheck\n/// <reference types="node" />\n/** @jsxImportSource rt */\n/** Doc. */\nexport const a = <b />;\n`;
  const out = rewriteJsx("/virtual/view.tsx", src, parseSourceFile) ?? "";
  expect(out.split("\n").length).toBe(src.split("\n").length);
  expect(out.startsWith(`// @ts-nocheck\n/// <reference types="node" />\n/** @jsxImportSource rt */\n${imp}/** Doc. */\n`)).toBe(true);
  // A shebang stays first; a file whose leading comments are not pragmas takes the import at its start.
  expect(rewriteJsx("/virtual/cli.tsx", `#!/usr/bin/env node\n/** @jsxImportSource rt */\nconst a = <b />;`, parseSourceFile))
    .toBe(`#!/usr/bin/env node\n/** @jsxImportSource rt */\n${imp}const a = __scriptwJsx("b", {  });`);
  const dir = mkdtempSync(join(tmpdir(), "scriptc-jsx-lead-"));
  try {
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { jsx: "react-jsx", jsxImportSource: "rt" } }));
    expect(rewriteJsx(join(dir, "v.tsx"), `/* Header. */\nconst a = <b />;`, parseSourceFile))
      .toBe(`${imp}/* Header. */\nconst a = __scriptwJsx("b", {  });`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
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

test("an element or fragment that is itself an attribute's or a child's whole expression becomes its call", () => {
  expect(body(rewrite(`const a = <A icon={<B />} />;`))).toBe(`const a = __scriptwJsx(A, { icon: __scriptwJsx(B, {  }) });`);
  expect(body(rewrite(`const a = <A title={<Button icon={<CloseIcon />} />} />;`)))
    .toBe(`const a = __scriptwJsx(A, { title: __scriptwJsx(Button, { icon: __scriptwJsx(CloseIcon, {  }) }) });`);
  expect(body(rewrite(`const a = <A actions={<><B /><C /></>} />;`)))
    .toBe(`const a = __scriptwJsx(A, { actions: __scriptwJsxs(__scriptwFragment, { children: [__scriptwJsx(B, {  }), __scriptwJsx(C, {  })] }) });`);
  expect(body(rewrite(`const a = <A>{<B />}</A>;`))).toBe(`const a = __scriptwJsx(A, { children: __scriptwJsx(B, {  }) });`);
  expect(body(rewrite(`const a = <A {...<B />} />;`))).toBe(`const a = __scriptwJsx(A, { ...__scriptwJsx(B, {  }) });`);
});

test("a generic component's explicit type arguments stay with its tag, as an instantiation expression", () => {
  expect(body(rewrite(`const a = <Select<Option, Key> value={v} />;`))).toBe(`const a = __scriptwJsx(Select<Option, Key>, { value: v });`);
  expect(body(rewrite(`const a = <Lib.List<Row>>{rows}</Lib.List>;`))).toBe(`const a = __scriptwJsx(Lib.List<Row>, { children: rows });`);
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
    // The rewrite is the WasmGC and browser lanes' (a native build lowers JSX after the checker).
    setWasmGcLane(true);
    const reads = (): string[] => {
      const tracker = new FrontendInputTracker();
      const out = tracker.run(() => withSyntaxRewritten(view, src));
      expect(out).toContain(`from "rt/jsx-runtime"`);
      return tracker.snapshot().probes.filter((p) => p.path === config).map((p) => p.op);
    };
    // The rewrite is made once and kept; the build that takes the kept one reads the config all the same. The read is
    // the file's content (`file`) taken whole by a reader that inspects it (`text`, trackedReadFile).
    expect(reads()).toEqual(["file", "text"]);
    expect(reads()).toEqual(["file", "text"]);
    // And a config naming another runtime is another rewrite.
    writeFileSync(config, `{ "compilerOptions": { "jsx": "react-jsx", "jsxImportSource": "other" } }`);
    expect(withSyntaxRewritten(view, src)).toContain(`from "other/jsx-runtime"`);
  } finally {
    setWasmGcLane(false);
    rmSync(dir, { recursive: true, force: true });
  }
});

// The instantiation expression compiles where the bare generic component was refused (SC1090 "generic functions as
// values without a pinned concrete signature").
test("a generic component with explicit type arguments compiles as a JSX tag", async () => {
  const { compile } = await import("../index.js");
  const dir = mkdtempSync(join(tmpdir(), "scriptc-jsx-generic-"));
  try {
    mkdirSync(join(dir, "node_modules", "rt"), { recursive: true });
    writeFileSync(join(dir, "node_modules", "rt", "package.json"), JSON.stringify({ name: "rt", version: "1.0.0" }));
    writeFileSync(join(dir, "node_modules", "rt", "jsx-runtime.js"), "export function jsx(type, props) { return typeof type === 'function' ? type(props) : type; }\nexport const jsxs = jsx;\nexport const Fragment = 'fragment';\n");
    writeFileSync(join(dir, "node_modules", "rt", "jsx-runtime.d.ts"), "export function jsx(type: unknown, props: unknown, key?: unknown): unknown;\nexport function jsxs(type: unknown, props: unknown, key?: unknown): unknown;\nexport const Fragment: unknown;\n");
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, jsx: "react-jsx", jsxImportSource: "rt", moduleResolution: "bundler", module: "esnext" } }));
    writeFileSync(join(dir, "view.tsx"), "export function Select<T>(props: { value: T; render: (v: T) => string }): string { return props.render(props.value); }\nexport const out = <Select<number> value={2} render={(v: number) => `n${v}`} />;\n");
    writeFileSync(join(dir, "main.ts"), "import { out } from './view.tsx';\nconsole.log(String(out));\n");
    const r = await compile(join(dir, "main.ts"), {
      outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main.wasm"), objectIrSink: () => {},
    } as never) as unknown as { ok: boolean; diagnostics?: { code: string; message: string }[] };
    expect((r.diagnostics ?? []).map((d) => `${d.code} ${d.message}`)).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 120_000);
