import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, expect, test } from "vitest";
import { rewriteJsx } from "../jsx-rewrite.js";
import { setJsxLowering } from "../browser-target.js";
import { closeSourceParser, parseSourceFile } from "../ts7/source-parser-node.js";

afterAll(closeSourceParser);
afterEach(() => setJsxLowering(false));

// experimentalJsxLowering: the rewrite only adds the runtime's import (after the leading pragmas, on their line), and the
// JSX stays for the checker; `Fragment` is imported only where a fragment is. A runtime only a bundler names keeps the
// rewrite, since the checker would not know it.
test("with JSX lowering the rewrite only adds the runtime's import", () => {
  setJsxLowering(true);
  const src = "/** @jsxImportSource rt */\nconst a = <A x={1}><b /></A>;\n";
  expect(rewriteJsx("/virtual/view.tsx", src, parseSourceFile))
    .toBe(`/** @jsxImportSource rt */\nimport { jsx as __scriptwJsx, jsxs as __scriptwJsxs } from "rt/jsx-runtime"; const a = <A x={1}><b /></A>;\n`);
  expect(rewriteJsx("/virtual/frag.tsx", "/** @jsxImportSource rt */\nconst a = <><b /></>;\n", parseSourceFile))
    .toContain(`Fragment as __scriptwFragment } from "rt/jsx-runtime"; const a = <><b /></>;`);
});

/** A page JSX runtime (JavaScript with declarations, as React is) and a view with a component taking a callback. */
function project(): string {
  const dir = mkdtempSync(join(tmpdir(), "scriptc-jsx-lowered-"));
  const rt = join(dir, "node_modules", "rt");
  mkdirSync(rt, { recursive: true });
  writeFileSync(join(rt, "package.json"), JSON.stringify({ name: "rt", version: "1.0.0", type: "module" }));
  writeFileSync(join(rt, "jsx-runtime.js"), "export const Fragment = '#';\nexport function jsx(type, props) { return typeof type === 'function' ? type(props) : { type, props }; }\nexport const jsxs = jsx;\n");
  writeFileSync(join(rt, "jsx-runtime.d.ts"), [
    "export declare const Fragment: unique symbol;",
    "export declare function jsx(type: unknown, props: unknown, key?: string | number): unknown;",
    "export declare function jsxs(type: unknown, props: unknown, key?: string | number): unknown;",
    "export declare namespace JSX { type Element = unknown; interface ElementChildrenAttribute { children: {} } interface IntrinsicElements { button: { onClick?: (event: { detail: number }) => void; children?: unknown } } }",
  ].join("\n"));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, noImplicitAny: true, jsx: "react-jsx", jsxImportSource: "rt" } }));
  writeFileSync(join(dir, "view.tsx"), [
    "function Picker(props: { values: readonly number[]; onPick: (value: number) => string }): unknown { return props.values.map(props.onPick); }",
    "export const a = <Picker values={[1, 2]} onPick={(value) => `${value * 2}`} />;",
    "export const b = <button onClick={(event) => console.log(event.detail)}>go</button>;",
  ].join("\n"));
  writeFileSync(join(dir, "main.ts"), "import { a, b } from './view.tsx';\nconsole.log(a, b);\n");
  return dir;
}

// The rewrite hands `props: unknown` to the runtime, so a callback attribute's parameters are implicit any; read as JSX
// they take their types from the component's props and the element's declaration, as in tsc.
test("a callback attribute's parameters take their types when JSX is lowered, not when it is rewritten", async () => {
  const { compile } = await import("../../index.js");
  const dir = project();
  try {
    const build = async (lowering: boolean) => (await compile(join(dir, "main.ts"), {
      outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main.wasm"),
      objectIrSink: () => {}, experimentalJsxLowering: lowering,
    } as never) as unknown as { ok: boolean; diagnostics?: { code: string; message: string }[] });
    const rewritten = await build(false);
    expect(rewritten.diagnostics?.map((d) => d.message)).toEqual(["Parameter 'value' implicitly has an 'any' type.", "Parameter 'event' implicitly has an 'any' type."]);
    const lowered = await build(true);
    expect(lowered.diagnostics ?? []).toEqual([]);
    expect(lowered.ok).toBe(true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 180_000);

// A partial build writes its fences into the text the checker reads and hands that text back, which the rewrite reads
// again: the runtime's import is added once. (Added each round, the second import broke the file's own imports, and
// a whole-app partial build never converged; the rewrite into calls had the same fault where JSX survived a round.)
test("the rewrite adds the runtime's import once, on a text it already rewrote too", () => {
  const src = "/** @jsxImportSource rt */\nconst a = <A x={1}><b /></A>;\n";
  setJsxLowering(true);
  const once = rewriteJsx("/virtual/view.tsx", src, parseSourceFile)!;
  expect(rewriteJsx("/virtual/view.tsx", once, parseSourceFile) ?? once).toBe(once);
  setJsxLowering(false);
  const called = rewriteJsx("/virtual/view.tsx", src.replace("<b />", "{<i />}"), parseSourceFile)!;
  const again = rewriteJsx("/virtual/view.tsx", called, parseSourceFile) ?? called;
  expect(again.match(/from "rt\/jsx-runtime"/g)?.length).toBe(1);
});

// The same through a partial build: a refusal inside a component is fenced, the fenced text is read again, and the
// build passes (it stopped on the doubled import before).
test("a partial build fences a refusal in a component of a lowered JSX file and passes", async () => {
  const { compile } = await import("../../index.js");
  const dir = project();
  try {
    writeFileSync(join(dir, "view.tsx"), [
      "function Picker(props: { values: readonly number[]; onPick: (value: number) => string }): unknown { const test = props.values.some; return test === undefined ? null : props.values.map(props.onPick); }",
      "export const a = <Picker values={[1, 2]} onPick={(value) => `${value * 2}`} />;",
    ].join("\n"));
    writeFileSync(join(dir, "main.ts"), "import { a } from './view.tsx';\nconsole.log(a);\n");
    const r = await compile(join(dir, "main.ts"), {
      outputKind: "wasmgc", browser: true, dynModel: "native", experimentalTsNativeAny: true, outDir: dir, outPath: join(dir, "main.wasm"),
      objectIrSink: () => {}, experimentalJsxLowering: true, partial: true,
    } as never) as unknown as { ok: boolean; diagnostics?: { code: string; message: string }[]; partial?: { code: string }[] };
    expect(r.diagnostics ?? []).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.partial!.map((f) => f.code)).toEqual(["SC1090"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 180_000);
