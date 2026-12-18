/* JSX in compiled programs: a .tsx or .jsx file's JSX expressions are rewritten into calls of its JSX runtime before
 * the checker reads the file, and the rest of the file is left byte for byte, types included. The checker, the lowering
 * and the backends then see ordinary calls; nothing downstream knows JSX existed.
 *
 * The rewrite is TypeScript's automatic runtime (`"jsx": "react-jsx"`), for a file that names its runtime with a
 * `@jsxImportSource <package>` pragma, or whose nearest tsconfig.json sets `"jsx": "react-jsx"` (or `react-jsxdev`),
 * with its `jsxImportSource` (React's when unset):
 *   <div class="x" key={k} {...rest}>a {b}</div>   ->  __scriptwJsxs("div", { class: "x", ...rest, children: ["a ", b] }, k)
 * - a lowercase tag (or one with a dash or a namespace) is a string; any other tag is the expression it names;
 * - an attribute with no value is `true`; a string attribute is its text with HTML entities decoded; `key` is the
 *   call's third argument; spreads keep their place among the attributes;
 * - children follow React's whitespace rules (a line's leading and trailing whitespace dropped, blank lines dropped,
 *   lines joined by one space); `{/* comments *\/}` vanish; one child is `children: c` through `jsx`, two or more an
 *   array through `jsxs`; a fragment `<>...</>` is the runtime's `Fragment`.
 * The import (`jsx`, `jsxs` and, if a fragment needs it, `Fragment`, under `__scriptw` names) goes before what is on
 * the file's first line, or, when the file's leading comments hold pragmas (`// @ts-nocheck`, `/// <reference …/>`,
 * `@jsx…`), at the start of the line after the last of them, which the checker reads only while they lead the file; either
 * way every line keeps its number. A rewritten element that spanned more lines than its
 * call pads the call with line breaks inside its props, so the code after it keeps its lines too.
 *
 * A file whose tsconfig names no runtime (no "jsx", "preserve", or no tsconfig) takes its bundler's automatic runtime
 * when the build names one for its folder (setBundlerJsxRuntimes, the compile option `jsxRuntimes`). Classic JSX
 * (`"jsx": "react"`, a `@jsx` pragma) and files with no runtime are left as they are. */
import { dirname, join, resolve, sep } from "node:path";
import { trackedExists, trackedReadFile } from "./input-tracker.js";
import type * as ts from "./ts7/adapter.js";
import { walkPreorder } from "./ts7/ast.js";
import { SyntaxKind } from "./ts7/enums.js";
import { jsxLoweringEnabled, llvmLaneTarget } from "./browser-target.js";

type Parse = (fileName: string, source: string, kind: "ts" | "tsx" | "js" | "jsx") => ts.SourceFile;
/** The node fields the rewrite reads, loosely: JSX nodes, their tags, attributes and children. */
interface AnyNode { readonly kind: number; readonly pos: number; readonly end: number; getStart(): number; getText(): string; readonly [field: string]: any }

const JSX_ROOTS = new Set<number>([SyntaxKind.JsxElement, SyntaxKind.JsxSelfClosingElement, SyntaxKind.JsxFragment]);
const NAMES = { jsx: "__scriptwJsx", jsxs: "__scriptwJsxs", fragment: "__scriptwFragment" } as const;

/** The file's text with its JSX rewritten, or null when there is nothing to rewrite (not a .tsx/.jsx file, no JSX,
 * classic JSX, or no runtime named). */
export function rewriteJsx(fileName: string, text: string, parse: Parse): string | null {
  const ext = /\.(tsx|jsx)$/.exec(fileName)?.[1] as "tsx" | "jsx" | undefined;
  if (ext === undefined || !text.includes("<")) return null;
  const origin = importSourceOrigin(fileName, text);
  if (origin === null) return null;
  const source = origin.source;
  const file = parse(fileName, text, ext);
  const roots: AnyNode[] = [];
  walkPreorder(file, (node) => {
    if (JSX_ROOTS.has(node.kind)) { roots.push(node as unknown as AnyNode); return "skip"; }
    return undefined;
  });
  if (roots.length === 0) return null;
  // A text this rewrite already made (a partial build hands its fenced text back): the import is there once.
  const imported = text.includes(`jsx as ${NAMES.jsx}`);
  // experimentalJsxLowering: the checker reads the JSX as tsc does, with the runtime the pragma or the tsconfig names,
  // and the lowering calls the runtime through these bindings (lowering/lower-jsx.ts). Only the import is added. A
  // runtime only a bundler names is not one the checker knows, so such a file keeps the rewrite.
  if (jsxLoweredFile(origin)) {
    if (imported) return null;
    let fragment = false;
    for (const root of roots) walkPreorder(root as unknown as ts.Node, (n) => { if (n.kind === SyntaxKind.JsxFragment) fragment = true; return undefined; });
    const line = `import { jsx as ${NAMES.jsx}, jsxs as ${NAMES.jsxs}${fragment ? `, Fragment as ${NAMES.fragment}` : ""} } from ${JSON.stringify(`${source}/jsx-runtime`)}; `;
    const at = importAt(text);
    return text.slice(0, at) + line + text.slice(at);
  }
  const state = { fragment: false };
  const body = splice(text, 0, text.length, roots, state);
  if (imported) {
    // Only the Fragment this round's JSX needs, if the first round's import lacks it.
    if (!state.fragment || text.includes(`Fragment as ${NAMES.fragment}`)) return body;
    const at = importAt(body);
    return body.slice(0, at) + `import { Fragment as ${NAMES.fragment} } from ${JSON.stringify(`${source}/jsx-runtime`)}; ` + body.slice(at);
  }
  const names = `jsx as ${NAMES.jsx}, jsxs as ${NAMES.jsxs}${state.fragment ? `, Fragment as ${NAMES.fragment}` : ""}`;
  const importLine = `import { ${names} } from ${JSON.stringify(`${source}/jsx-runtime`)}; `;
  const at = importAt(body);
  return body.slice(0, at) + importLine + body.slice(at);
}

/** A leading comment the checker reads as a pragma (only while it leads the file): `// @ts-nocheck`, `// @ts-check`,
 * `/// <reference …/>` and `/// <amd-…/>`, the `@jsx…` pragmas. */
const LEADING_PRAGMA = /@ts-(?:nocheck|check)\b|^\/\/\/\s*<(?:reference|amd-)|@jsx/;

/** Where the runtime import goes: after a shebang, which must stay first, and after the last of the file's leading
 * comments that is a pragma, at the start of its next line, so the pragmas still lead the file and every line keeps its
 * number. Other leading comments (a header, the first declaration's JSDoc) stay after the import, with what they
 * document. Without a pragma, the file's very start. */
function importAt(text: string): number {
  let i = 0, at = 0;
  if (text.startsWith("#!")) {
    const nl = text.indexOf("\n");
    if (nl < 0) return text.length;
    i = at = nl + 1;
  }
  for (;;) {
    while (i < text.length && /\s/.test(text[i]!)) i++;
    let end: number;
    if (text.startsWith("//", i)) { const nl = text.indexOf("\n", i); end = nl < 0 ? text.length : nl; }
    else if (text.startsWith("/*", i)) { const close = text.indexOf("*/", i + 2); if (close < 0) return at; end = close + 2; }
    else return at;
    if (LEADING_PRAGMA.test(text.slice(i, end))) {
      at = end;
      if (text[at] === "\r") at++;
      if (text[at] === "\n") at++;
    }
    i = end;
  }
}

/** text[start, end) with each of `nodes` (outermost JSX inside it, in order) replaced by its call. */
function splice(text: string, start: number, end: number, nodes: readonly AnyNode[], state: { fragment: boolean }): string {
  let out = "", at = start;
  for (const node of nodes) {
    const from = node.getStart();
    out += text.slice(at, from) + element(text, node, state);
    at = node.end;
  }
  return out + text.slice(at, end);
}

/** An expression's source text with the JSX inside it rewritten. An expression that is itself an element or a fragment
 * (`icon={<CloseIcon />}`, `{<b />}` as a child) is its call. */
function expressionText(text: string, node: AnyNode, state: { fragment: boolean }): string {
  if (JSX_ROOTS.has(node.kind)) return element(text, node, state);
  const inner: AnyNode[] = [];
  walkPreorder(node as unknown as ts.Node, (child) => {
    if ((child as unknown) !== node && JSX_ROOTS.has(child.kind)) { inner.push(child as unknown as AnyNode); return "skip"; }
    return undefined;
  });
  return splice(text, node.getStart(), node.end, inner, state);
}

/** One JSX element or fragment as its runtime call. */
function element(text: string, node: AnyNode, state: { fragment: boolean }): string {
  let tag: string, attributes: readonly AnyNode[] = [], children: readonly AnyNode[] = [];
  if (node.kind === SyntaxKind.JsxFragment) {
    state.fragment = true;
    tag = NAMES.fragment;
    children = node.children.nodes;
  } else {
    const opening = node.kind === SyntaxKind.JsxElement ? node.openingElement : node;
    tag = tagOf(opening.tagName);
    // A generic component's explicit type arguments (`<Select<Option> …>`) stay with it, as an instantiation expression
    // (`Select<Option>`): the call passes one concrete signature, where the bare generic function is no value to compile.
    const typeArguments = opening.typeArguments?.nodes as readonly AnyNode[] | undefined;
    if (typeArguments !== undefined && typeArguments.length > 0 && !tag.startsWith('"')) tag += `<${typeArguments.map((t) => t.getText()).join(", ")}>`;
    attributes = opening.attributes.properties.nodes;
    if (node.kind === SyntaxKind.JsxElement) children = node.children.nodes;
  }
  const props: string[] = [];
  let key: string | null = null;
  for (const attribute of attributes) {
    if (attribute.kind === SyntaxKind.JsxSpreadAttribute) { props.push(`...${expressionText(text, attribute.expression, state)}`); continue; }
    const name = attributeName(attribute.name);
    const init = attribute.initializer as AnyNode | undefined;
    const value = init === undefined ? "true"
      : init.kind === SyntaxKind.StringLiteral ? JSON.stringify(decodeEntities(init.text))
      : init.kind === SyntaxKind.JsxExpression ? (init.expression ? expressionText(text, init.expression, state) : "undefined")
      : element(text, init, state);
    if (name === "key") { key = value; continue; }
    props.push(`${/^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name)}: ${value}`);
  }
  const kids: string[] = [];
  let spreadChild = false;
  for (const child of children) {
    if (child.kind === SyntaxKind.JsxText || child.kind === SyntaxKind.JsxTextAllWhiteSpaces) {
      const cleaned = cleanText(child.text ?? text.slice(child.pos, child.end));
      if (cleaned !== "") kids.push(JSON.stringify(decodeEntities(cleaned)));
    } else if (child.kind === SyntaxKind.JsxExpression) {
      if (child.expression === undefined) continue;
      if (child.dotDotDotToken) spreadChild = true;
      kids.push(`${child.dotDotDotToken ? "..." : ""}${expressionText(text, child.expression, state)}`);
    } else kids.push(element(text, child, state));
  }
  const many = kids.length > 1 || spreadChild;
  if (kids.length === 1 && !spreadChild) props.push(`children: ${kids[0]}`);
  else if (many) props.push(`children: [${kids.join(", ")}]`);
  // Pad the props with the line breaks the call lost, so the code after the element keeps its line numbers.
  const call = (pad: string) => `${many ? NAMES.jsxs : NAMES.jsx}(${tag}, { ${props.join(", ")}${pad} }${key === null ? "" : `, ${key}`})`;
  const lost = lines(text.slice(node.getStart(), node.end)) - lines(call(""));
  return call(lost > 0 ? "\n".repeat(lost) : "");
}

const lines = (s: string): number => s.split("\n").length;

/** The names the rewrite imports the runtime's functions under (lowering/lower-jsx.ts finds the bindings by them). */
export const JSX_RUNTIME_NAMES = NAMES;

/** Whether a file's JSX is left for the checker and lowered (experimentalJsxLowering on a WasmGC browser build, and a
 * runtime the checker knows: a pragma's or a tsconfig's). */
export function jsxLoweredFile(origin: { from: "pragma" | "tsconfig" | "bundler" }): boolean {
  return jsxLoweringEnabled() && !llvmLaneTarget() && origin.from !== "bundler";
}

/** A tag: an intrinsic element's name as a string, any other tag the expression it names. */
function tagOf(name: AnyNode): string {
  if (name.kind === SyntaxKind.JsxNamespacedName) return JSON.stringify(`${name.namespace.text}:${name.name.text}`);
  if (name.kind === SyntaxKind.Identifier) {
    const t = name.text as string;
    return /^[a-z]/.test(t) || t.includes("-") ? JSON.stringify(t) : t;
  }
  return name.getText();
}

function attributeName(name: AnyNode): string {
  return name.kind === SyntaxKind.JsxNamespacedName ? `${name.namespace.text}:${name.name.text}` : name.text;
}

/** React's JSX text rule: each line's leading (but the first's) and trailing (but the last's) whitespace dropped,
 * blank lines dropped, the rest joined by one space. */
export function cleanText(raw: string): string {
  const parts = raw.split(/\r\n|\n|\r/);
  let lastNonEmpty = -1;
  parts.forEach((line, i) => { if (/[^ \t]/.test(line)) lastNonEmpty = i; });
  let out = "";
  parts.forEach((line, i) => {
    let trimmed = line.replace(/\t/g, " ");
    if (i !== 0) trimmed = trimmed.replace(/^ +/, "");
    if (i !== parts.length - 1) trimmed = trimmed.replace(/ +$/, "");
    if (trimmed) out += i === lastNonEmpty ? trimmed : `${trimmed} `;
  });
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", times: "×", middot: "·", hellip: "…", mdash: "—", ndash: "–", larr: "←", rarr: "→" };
/** HTML character references, as JSX text and string attributes decode them. */
export function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|([A-Za-z]+));/g, (all, dec, hex, name) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[name] ?? all);
}

/** The runtime package a file's JSX calls: its `@jsxImportSource` pragma, else the nearest tsconfig.json's automatic
 * runtime (`jsx` react-jsx or react-jsxdev, with `jsxImportSource`, "react" when unset); null for classic JSX or
 * none named. */
export function importSourceOf(fileName: string, text: string): string | null {
  return importSourceOrigin(fileName, text)?.source ?? null;
}

/** importSourceOf, and what named the runtime: the file's pragma, its nearest tsconfig, or only the bundler. */
export function importSourceOrigin(fileName: string, text: string): { source: string; from: "pragma" | "tsconfig" | "bundler" } | null {
  const pragma = /@jsxImportSource\s+(\S+)/.exec(text);
  if (pragma) return { source: pragma[1]!.replace(/\*\/$/, ""), from: "pragma" };
  if (/@jsx\s+\S/.test(text)) return null;
  const bundler = (): { source: string; from: "bundler" } | null => { const source = bundlerImportSourceOf(fileName); return source === null ? null : { source, from: "bundler" }; };
  for (let dir = dirname(fileName); ; dir = dirname(dir)) {
    const config = join(dir, "tsconfig.json");
    // Tracked: the config's runtime decides the calls the JSX becomes (the executable cache's frontend inputs).
    const raw = trackedExists(config) ? trackedReadFile(config) : null;
    if (raw !== null) {
      const jsx = /"jsx"\s*:\s*"([^"]+)"/.exec(raw)?.[1];
      if (jsx === "react-jsx" || jsx === "react-jsxdev") return { source: /"jsxImportSource"\s*:\s*"([^"]+)"/.exec(raw)?.[1] ?? "react", from: "tsconfig" };
      // A config that leaves JSX to the bundler (no "jsx", or "preserve") takes the bundler's runtime.
      return jsx === undefined || jsx === "preserve" ? bundler() : null;
    }
    if (dirname(dir) === dir) return bundler();
  }
}

/** The automatic JSX runtimes the app's bundler applies, each to the files under its root (project-gen reads them from
 * a layer's Vite config: @vitejs/plugin-react's default is React's). A file whose tsconfig names no runtime takes the
 * runtime of the innermost root it is under. */
let bundlerRuntimes: readonly { readonly root: string; readonly importSource: string }[] = [];
export function setBundlerJsxRuntimes(runtimes: readonly { readonly root: string; readonly importSource: string }[] | null): void {
  bundlerRuntimes = (runtimes ?? []).map((r) => ({ root: resolve(r.root), importSource: r.importSource })).sort((x, y) => y.root.length - x.root.length);
}
/** What the rewrite's answers depend on besides the file (a cache of rewritten files keys on it). */
export function bundlerJsxRuntimesKey(): string {
  return bundlerRuntimes.map((r) => `${r.root}=${r.importSource}`).join(";");
}
function bundlerImportSourceOf(fileName: string): string | null {
  const file = resolve(fileName);
  return bundlerRuntimes.find((r) => file.startsWith(r.root + sep))?.importSource ?? null;
}
