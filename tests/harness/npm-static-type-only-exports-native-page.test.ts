// A package compiled from its JavaScript (--npm-static) has its declarations hidden from the checker, which types it
// from the JavaScript instead. A type the package exports only from its .d.ts (`export { type IconNode }`, an
// interface of options) then named nothing, the program's uses of it typed as any, and a cache-filled `let` over it
// (`let parts = cache.get(node); if (parts === undefined) { parts = node.map(...) } return parts.map(...)`) was
// refused (SC2020). The declared types now ride on the package's runtime entry as JSDoc typedefs.
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a type a package exports only from its declarations types the program in a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "npm-static-tuple-narrowing-"));
  mkdirSync(join(dir, "out"));
  mkdirSync(join(dir, "node_modules", "glyphs"), { recursive: true });
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
  writeFileSync(join(dir, "node_modules", "glyphs", "package.json"), JSON.stringify({ name: "glyphs", version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  writeFileSync(join(dir, "node_modules", "glyphs", "index.js"), 'export const Eye = [\n  ["path", { d: "M2 12", "stroke-width": 2 }],\n  ["circle", { cx: 12, r: undefined }],\n]\n');
  writeFileSync(join(dir, "node_modules", "glyphs", "index.d.ts"), [
    "type SVGProps = Record<string, string | number | undefined>;",
    "type IconNode = [tag: string, attrs: SVGProps][];",
    "interface DrawOptions { scale?: number; attrs?: SVGProps }",
    "declare const Eye: IconNode;",
    "export { Eye, type IconNode, type DrawOptions };",
    "",
  ].join("\n"));
  writeFileSync(join(dir, "main.ts"), [
    'import { Eye, type DrawOptions, type IconNode } from "glyphs";',
    "interface Attr { readonly name: string; readonly value: string }",
    "const partsOf = new WeakMap<IconNode, readonly (readonly [string, readonly Attr[]])[]>();",
    "function children(node: IconNode): string[] {",
    "  let parts = partsOf.get(node);",
    "  if (parts === undefined) {",
    "    parts = node.map(([tag, attrs]) => [tag, Object.entries(attrs).map(([name, value]) => ({ name, value: String(value) }))] as const);",
    "    partsOf.set(node, parts);",
    "  }",
    "  return parts.map(([tag, attrs]) => `${tag}(${attrs.map((a) => `${a.name}=${a.value}`).join(\",\")})`);",
    "}",
    'console.log(children(Eye).join(" "));',
    'console.log(children(Eye).join(" "));',
    "const options: DrawOptions = { scale: 2 };",
    "console.log((options.scale ?? 1) * 3);",
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native", npmStatic: "auto",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);

test("the types a package exports only from its declarations carry when only a sibling project installs it", async () => {
  // The program's entry is in one project and imports another's source, which imports a package installed only there
  // (a monorepo's app shell around its UI). The package's declarations resolved from the entry, found nothing, and its
  // types never carried.
  const dir = mkdtempSync(join(tmpdir(), "npm-static-sibling-types-"));
  mkdirSync(join(dir, "shell", "out"), { recursive: true });
  mkdirSync(join(dir, "ui", "node_modules", "glyphs"), { recursive: true });
  writeFileSync(join(dir, "shell", "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
  writeFileSync(join(dir, "ui", "node_modules", "glyphs", "package.json"), JSON.stringify({ name: "glyphs", version: "1.0.0", type: "module", exports: { ".": { types: "./index.d.ts", import: "./index.js" } } }));
  writeFileSync(join(dir, "ui", "node_modules", "glyphs", "index.js"), 'export const Eye = [\n  ["path", { d: "M2 12" }],\n]\n');
  writeFileSync(join(dir, "ui", "node_modules", "glyphs", "index.d.ts"), "type Node = [tag: string, attrs: Record<string, string | undefined>][];\ndeclare const Eye: Node;\nexport { Eye, type Node as GlyphNode };\n");
  writeFileSync(join(dir, "ui", "glyph.ts"), [
    'import { Eye, type GlyphNode } from "glyphs";',
    "const parts = new WeakMap<GlyphNode, readonly string[]>();",
    "export function tags(node: GlyphNode = Eye): readonly string[] {",
    "  let found = parts.get(node);",
    "  if (found === undefined) {",
    "    found = node.map(([tag]) => tag);",
    "    parts.set(node, found);",
    "  }",
    "  return found.map((tag) => tag.toUpperCase());",
    "}",
    "",
  ].join("\n"));
  writeFileSync(join(dir, "shell", "main.ts"), 'import { tags } from "../ui/glyph.js";\nconsole.log(tags().join(" "));\n');
  const r = await compile(join(dir, "shell", "main.ts"), {
    outDir: join(dir, "shell", "out"), outPath: join(dir, "shell", "out/main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native", npmStatic: "auto",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);

test("a package type that names a type of its own sibling declaration file carries with it", async () => {
  // A class-name helper's props type (`VariantProps<typeof button>`) is declared with a helper type from "./types", and an
  // interface extends it. It named nothing, so the interface lost the inherited members and reading one was refused
  // (SC1090, reading 'tone'). With it, the props come from an untyped function's parameter: `Omit<any, "class">`, an
  // object type with string, number and symbol keys, all any, which is now a plain untyped object (it was SC2006). The
  // package's code is an .mjs file, which the projection used to skip.
  // Linked against the host and run, the program printed "base loud wide x", "base soft" and "base soft".
  const dir = mkdtempSync(join(tmpdir(), "npm-static-sibling-file-types-"));
  const pkg = join(dir, "node_modules", "tones");
  mkdirSync(join(dir, "out"));
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "tones", version: "1.0.0", exports: { ".": { types: "./index.d.ts", import: "./index.mjs" } } }));
  writeFileSync(join(pkg, "types.d.ts"), "export type OmitUndefined<T> = T extends undefined ? never : T;\nexport type Extra = { class?: string };\n");
  writeFileSync(join(pkg, "index.d.ts"), [
    'import type { Extra, OmitUndefined } from "./types";',
    "export type VariantProps<C extends (...args: any) => any> = Omit<OmitUndefined<Parameters<C>[0]>, \"class\">;",
    "type Tones<T> = { [K in keyof T]?: keyof T[K] };",
    "export declare const tones: <T>(base: string, config: T) => (props?: Tones<T> & Extra) => string;",
    "",
  ].join("\n"));
  writeFileSync(join(pkg, "index.mjs"), [
    "export const tones = (base, config) => (props) =>",
    "  [base, ...Object.keys(config).map((key) => config[key][props?.[key] ?? \"none\"]), props?.class].filter(Boolean).join(\" \");",
    "",
  ].join("\n"));
  writeFileSync(join(dir, "main.ts"), [
    'import { tones, type VariantProps } from "tones";',
    'const look = tones("base", { tone: { none: "soft", high: "loud" }, size: { none: "", big: "wide" } });',
    "type Look = VariantProps<typeof look>;",
    "const lookClass = (props: Look = {}, extra?: string): string => [look(props), extra].filter(Boolean).join(\" \");",
    "interface Options extends Look { readonly id: number; readonly class?: string }",
    "const draw = (options: Options): string => lookClass({ tone: options.tone, size: options.size }, options.class);",
    'console.log(draw({ id: 1, tone: "high", size: "big", class: "x" }));',
    "console.log(draw({ id: 2 }));",
    "console.log(lookClass());",
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/main.ll"), outputKind: "llvm", backend: "llvm",
    browser: true, dynModel: "native", npmStatic: "auto",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
