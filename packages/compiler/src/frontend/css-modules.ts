/* CSS modules (`import styles from "./panel.module.css"`) where no bundler runs: the native page lane. A bundler
 * answers such an import with the file's class map ({ local name: scoped name }) and puts the file's rules, renamed
 * the same way, in the page's stylesheet. Here the compiler reads the import as that map, a constant in the source
 * (rewriteCssModuleImports), and the generator's stylesheet takes the renamed rules (scopeCssModule, electron/page-styles.ts).
 * Both name a local `x` of a file `_x_<hash>`, the hash of the file's name and text, so they agree without sharing
 * state, and a build of the same files names them the same anywhere.
 *
 * Local names are the classes the file's selectors name, outside `:global(...)` (`:local(...)` is unwrapped), and the
 * animations its `@keyframes` declare, renamed where `animation` and `animation-name` use them. An animation the file
 * does not declare keeps its name (a global one). `composes` is not followed: its value is left as it is. */
import { createHash } from "node:crypto";
import { basename, dirname, resolve } from "node:path";

export const isCssModuleSpecifier = (spec: string): boolean => /\.module\.css$/.test(spec);

const IDENT = /^-?[_a-zA-Z\u00a0-\uffff][\w\u00a0-\uffff-]*/;

export interface CssModule {
  /** The file's text with its local names scoped. */
  css: string;
  /** Local name to scoped name, classes in the order they first appear, then the animations. */
  names: Map<string, string>;
}

/** The scoped form of a file's local name. */
function scoper(file: string, text: string): (local: string) => string {
  const hash = createHash("sha256").update(basename(file)).update("\0").update(text).digest("hex").slice(0, 6);
  return (local) => `_${local}_${hash}`;
}

/** Spans of the text that are not CSS to scan: comments and quoted strings. */
function maskQuoted(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (m) => " ".repeat(m.length));
}

/** A selector's classes scoped: `:global(...)` unwrapped and left alone, `:local(...)` unwrapped and scoped. `seen`:
 * the selector with its comments and strings blanked, where the names are looked for. */
function scopeSelector(selector: string, seen: string, scope: (local: string) => string, names: Map<string, string>): string {
  const PARTS = /:(global|local)\(|\.(-?[_a-zA-Z\u00a0-\uffff][\w\u00a0-\uffff-]*)|[()]/g;
  const open: string[] = [];
  let out = "", last = 0;
  for (const m of seen.matchAll(PARTS)) {
    const at = m.index;
    if (m[1] !== undefined) {
      out += selector.slice(last, at);
      last = at + m[0].length;
      open.push(m[1]);
    } else if (m[0] === "(") {
      open.push("(");
    } else if (m[0] === ")") {
      if (open.pop() !== "(") { out += selector.slice(last, at); last = at + 1; }
    } else if (!open.includes("global")) {
      const name = m[2]!;
      let scoped = names.get(name);
      if (scoped === undefined) names.set(name, scoped = scope(name));
      out += `${selector.slice(last, at)}.${scoped}`;
      last = at + m[0].length;
    }
  }
  return out + selector.slice(last);
}

/** A CSS module's rules with its local names scoped, and its class map. `source`: the file's own text, which names
 * them, when `text` is that text after other changes (its `@import`s put in place). */
export function scopeCssModule(file: string, text: string, source = text): CssModule {
  const scope = scoper(file, source);
  const names = new Map<string, string>();
  const masked = maskQuoted(text);
  // The animations the file declares.
  const animations = new Map<string, string>();
  for (const m of masked.matchAll(/@(?:-webkit-)?keyframes\s+([^\s{]+)/g)) {
    const name = m[1]!.replace(/^:local\((.*)\)$/, "$1");
    if (IDENT.test(name) && !animations.has(name)) animations.set(name, scope(name));
  }
  // Each prelude (the text before a `{` since the last `{`, `}` or `;`) is a selector or an at-rule's; each declaration
  // (the text before a `;` or `}`) may name an animation.
  let out = "";
  let from = 0;
  for (let i = 0; i < masked.length; i++) {
    const c = masked[i];
    if (c !== "{" && c !== "}" && c !== ";") continue;
    const part = text.slice(from, i), seen = masked.slice(from, i);
    if (c === "{") {
      const head = seen.trimStart();
      if (head.startsWith("@")) {
        const kf = /^(@(?:-webkit-)?keyframes\s+)([^\s{]+)/.exec(head);
        if (kf) {
          const name = kf[2]!.replace(/^:local\((.*)\)$/, "$1");
          const lead = part.length - head.length;
          out += part.slice(0, lead) + kf[1] + (animations.get(name) ?? kf[2]) + part.slice(lead + kf[0].length);
        } else {
          out += part;
        }
      } else {
        out += scopeSelector(part, seen, scope, names);
      }
    } else {
      const decl = /^(\s*)((?:-webkit-)?animation(?:-name)?)(\s*:)([\s\S]*)$/i.exec(part);
      out += decl && animations.size > 0
        ? decl[1]! + decl[2]! + decl[3]! + decl[4]!.replace(/-?[_a-zA-Z][\w-]*/g, (w) => animations.get(w) ?? w)
        : part;
    }
    out += c;
    from = i + 1;
  }
  out += text.slice(from);
  for (const [name, scoped] of animations) if (!names.has(name)) names.set(name, scoped);
  return { css: out, names };
}

/** Matches an import of a CSS module: a default, namespace or named import (`import s from "./a.module.css"`). */
const CSS_MODULE_IMPORT = /\bimport\s+(?:([\w$]+)\s*(?:,\s*\{([^}]*)\})?|\*\s+as\s+([\w$]+)|\{([^}]*)\})\s+from\s*(["'])([^"'\n]+\.module\.css)\5[ \t]*;?/g;

/** A source's imports of CSS modules as constants: `import styles from "./a.module.css"` becomes
 * `const styles = { "local": "scoped", ... };` on the same line, typed as a bundler types the import
 * (`{ readonly [key: string]: string }`, vite/client's CSSModuleClasses). `read` reads a file (null: missing). A
 * specifier that names no file is left as it is. Null when the source imports none. */
export function rewriteCssModuleImports(path: string, text: string, read: (file: string) => string | null): string | null {
  if (!text.includes(".module.css")) return null;
  const js = /\.[cm]?jsx?$/.test(path);
  let changed = false;
  const out = text.replace(CSS_MODULE_IMPORT, (whole, def?: string, defNamed?: string, ns?: string, named?: string, _q?: string, spec?: string) => {
    if (!spec!.startsWith(".")) return whole;
    const file = resolve(dirname(path), spec!);
    const css = read(file);
    if (css === null) return whole;
    changed = true;
    const { names } = scopeCssModule(file, css);
    const map = `{ ${[...names].map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;
    const typed = (name: string) => js
      ? `const ${name} = /** @type {{ readonly [key: string]: string }} */ (${map});`
      : `const ${name}: { readonly [key: string]: string } = ${map};`;
    const bindings = (list: string) => list.split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
      const [local, as] = s.split(/\s+as\s+/);
      return `${as ?? local} = ${JSON.stringify(names.get(local!) ?? "")}`;
    });
    const parts: string[] = [];
    if (def !== undefined) parts.push(typed(def));
    if (ns !== undefined) parts.push(typed(ns));
    const list = defNamed ?? named;
    if (list !== undefined && bindings(list).length > 0) parts.push(`const ${bindings(list).join(", ")};`);
    return parts.join(" ");
  });
  return changed ? out : null;
}

/** Matches a named import from a JSON module (`import { version } from "./package.json"`), with a default beside it. */
const JSON_NAMED_IMPORT = /\bimport\s+(?:([\w$]+)\s*,\s*)?\{([^}]*)\}\s*from\s*(["'])([^"'\n]+\.json)\3[ \t]*;?/g;

/** A source's named imports from JSON modules, which a bundler answers with the document's top-level fields: the
 * default import (the data, which the compiler reads) and its fields destructured, on the same line. Null when the
 * source has none. */
export function rewriteJsonNamedImports(text: string): string | null {
  if (!text.includes(".json")) return null;
  let n = 0;
  const out = text.replace(JSON_NAMED_IMPORT, (_whole, def: string | undefined, list: string, q: string, spec: string) => {
    const name = def ?? `__scriptw_json_${n++}`;
    const fields = list.split(",").map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/^([\w$]+)\s+as\s+([\w$]+)$/, "$1: $2"));
    return `import ${name} from ${q}${spec}${q}; const { ${fields.join(", ")} } = ${name};`;
  });
  return out === text ? null : out;
}

/** Matches `import * as name from "spec"` (with an optional default before it), for a bare specifier. */
const NAMESPACE_IMPORT = /\bimport\s+(?:([\w$]+)\s*,\s*)?\*\s+as\s+([\w$]+)\s+from\s*(["'])([^."'\/][^"'\n]*)\3[ \t]*;?/g;

/** A source's namespace imports of CommonJS packages (`import * as ReactDOM from "react-dom"`), which a bundler answers
 * with the package's `module.exports` and the compiler refuses (a namespace from Node's lexer is a different surface):
 * each becomes the default import, which is that `module.exports`. `isCommonJs(spec)` says whether the specifier's
 * package entry is CommonJS. Null when the source has none. */
export function rewriteCjsNamespaceImports(text: string, isCommonJs: (spec: string) => boolean): string | null {
  if (!text.includes("* as")) return null;
  const out = text.replace(NAMESPACE_IMPORT, (whole, def: string | undefined, name: string, q: string, spec: string) => {
    if (!isCommonJs(spec)) return whole;
    return def === undefined ? `import ${name} from ${q}${spec}${q};` : `import ${name} from ${q}${spec}${q}; const ${def} = ${name};`;
  });
  return out === text ? null : out;
}

/** Matches `require("./x.json")` (a relative JSON module). */
const JSON_REQUIRE = /\brequire\(\s*(["'])(\.{1,2}\/[^"'\n]+\.json)\1\s*\)/g;

/** A source's requires of JSON files beside it, which a bundler answers with the document: each becomes the document
 * in place (an expression, as JSON is), read through `read`, on one line, so the lines after it keep their numbers. A
 * file that is missing or not JSON keeps its require. Each require site gets its own copy of the data, where Node's
 * cache shares one. Null when the source has none. */
export function rewriteJsonRequires(path: string, text: string, read: (file: string) => string | null): string | null {
  if (!text.includes(".json")) return null;
  const dir = path.replace(/[\\/][^\\/]*$/, "");
  const out = text.replace(JSON_REQUIRE, (whole, _q: string, spec: string) => {
    const file = normalizeJoin(dir, spec);
    const json = read(file);
    if (json === null) return whole;
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      return whole;
    }
    return `(${JSON.stringify(data)})`;
  });
  return out === text ? null : out;
}

/** `dir` joined with a relative specifier, `.` and `..` resolved, in `dir`'s separators. */
function normalizeJoin(dir: string, spec: string): string {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  const parts = dir.split(/[\\/]/);
  for (const seg of spec.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join(sep);
}
