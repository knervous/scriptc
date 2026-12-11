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
 * The import (`jsx`, `jsxs` and, if a fragment needs it, `Fragment`, under `__scriptw` names) goes on the file's first
 * line, before what is there, so every line keeps its number; a rewritten element that spanned more lines than its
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
  const source = importSourceOf(fileName, text);
  if (source === null) return null;
  const file = parse(fileName, text, ext);
  const roots: AnyNode[] = [];
  walkPreorder(file, (node) => {
    if (JSX_ROOTS.has(node.kind)) { roots.push(node as unknown as AnyNode); return "skip"; }
    return undefined;
  });
  if (roots.length === 0) return null;
  const state = { fragment: false };
  const body = splice(text, 0, text.length, roots, state);
  const names = `jsx as ${NAMES.jsx}, jsxs as ${NAMES.jsxs}${state.fragment ? `, Fragment as ${NAMES.fragment}` : ""}`;
  const importLine = `import { ${names} } from ${JSON.stringify(`${source}/jsx-runtime`)}; `;
  // After a shebang, which must stay first: at the start of the second line.
  if (body.startsWith("#!")) {
    const nl = body.indexOf("\n");
    return nl < 0 ? body : body.slice(0, nl + 1) + importLine + body.slice(nl + 1);
  }
  return importLine + body;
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

/** An expression's source text with the JSX inside it rewritten. */
function expressionText(text: string, node: AnyNode, state: { fragment: boolean }): string {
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
    children = node.children;
  } else {
    const opening = node.kind === SyntaxKind.JsxElement ? node.openingElement : node;
    tag = tagOf(opening.tagName);
    attributes = opening.attributes.properties;
    if (node.kind === SyntaxKind.JsxElement) children = node.children;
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
function cleanText(raw: string): string {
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
function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|([A-Za-z]+));/g, (all, dec, hex, name) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[name] ?? all);
}

/** The runtime package a file's JSX calls: its `@jsxImportSource` pragma, else the nearest tsconfig.json's automatic
 * runtime (`jsx` react-jsx or react-jsxdev, with `jsxImportSource`, "react" when unset); null for classic JSX or
 * none named. */
export function importSourceOf(fileName: string, text: string): string | null {
  const pragma = /@jsxImportSource\s+(\S+)/.exec(text);
  if (pragma) return pragma[1]!.replace(/\*\/$/, "");
  if (/@jsx\s+\S/.test(text)) return null;
  for (let dir = dirname(fileName); ; dir = dirname(dir)) {
    const config = join(dir, "tsconfig.json");
    // Tracked: the config's runtime decides the calls the JSX becomes (the executable cache's frontend inputs).
    const raw = trackedExists(config) ? trackedReadFile(config) : null;
    if (raw !== null) {
      const jsx = /"jsx"\s*:\s*"([^"]+)"/.exec(raw)?.[1];
      if (jsx === "react-jsx" || jsx === "react-jsxdev") return /"jsxImportSource"\s*:\s*"([^"]+)"/.exec(raw)?.[1] ?? "react";
      // A config that leaves JSX to the bundler (no "jsx", or "preserve") takes the bundler's runtime.
      return jsx === undefined || jsx === "preserve" ? bundlerImportSourceOf(fileName) : null;
    }
    if (dirname(dir) === dir) return bundlerImportSourceOf(fileName);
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
