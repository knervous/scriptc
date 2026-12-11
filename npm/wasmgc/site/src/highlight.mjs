// A small TypeScript and TSX highlighter for the examples' source panels, run at build time: the page ships highlighted
// HTML and no highlighter. It colours comments, strings (template strings whole, their ${...} parts included), numbers,
// keywords, type names (capitalised identifiers, and TypeScript's own types where a type goes: after `:`, `|`, `&`,
// `as` or inside a type's `<...>`), called functions and, in JSX, tags and attribute names, with the
// text between tags left plain and each {...} inside JSX highlighted as code again. A `<` starts JSX where an
// expression may start (after an operator, a bracket, `=>`, `return` and the like), never after a name or a closing
// bracket, which is where `<` is a comparison or a type's arguments. It is a scanner, not a parser: regex literals come
// out as plain text, which is fine for these files.

const KEYWORDS = new Set([
  "as", "async", "await", "break", "case", "catch", "class", "const", "continue", "default", "delete", "do", "else",
  "export", "extends", "false", "finally", "for", "from", "function", "if", "import", "in", "instanceof", "interface",
  "let", "new", "null", "of", "readonly", "return", "static", "switch", "this", "throw", "true", "try", "type", "typeof",
  "undefined", "var", "void", "while", "yield", "keyof", "satisfies",
]);
/** TypeScript's own type names: coloured as types where a type goes (string, number... are also plain names in code). */
const TYPE_WORDS = new Set(["string", "number", "boolean", "any", "unknown", "never", "object", "symbol", "bigint"]);
/** Keywords only where TypeScript reads them so: `declare` before a name, `constructor` before its parameters. */
const CONTEXTUAL = { declare: /^\s+[A-Za-z_$]/, constructor: /^\s*\(/, implements: /^\s+[A-Za-z_$]/, abstract: /^\s+(class|[A-Za-z_$])/ };
/** Keywords after which an expression starts (so a `<` there opens JSX). */
const EXPRESSION_KEYWORDS = new Set(["return", "case", "default", "yield", "await", "else", "do", "in", "of", "typeof", "void", "delete", "throw", "new"]);

const TOKEN = new RegExp([
  String.raw`(?<space>\s+)`,
  String.raw`(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)`,
  String.raw`(?<string>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|` + "`(?:[^`\\\\]|\\\\.)*`)",
  String.raw`(?<number>\b(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)`,
  String.raw`(?<word>[A-Za-z_$][\w$]*)`,
  String.raw`(?<arrow>=>)`,
  String.raw`(?<punct>[\s\S])`,
].join("|"), "y");

const esc = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const span = (cls, text) => `<span class="tk-${cls}">${esc(text)}</span>`;

/** The source as HTML: escaped text with `<span class="tk-…">` around each coloured token. */
export function highlightTs(source) {
  let at = 0;

  /** Code from `at` until an unmatched `}` (left unconsumed) or the end. */
  const code = (inBraces) => {
    // typeAt: a type goes next (after `:`, `|`, `&`, `as`, `extends`, `keyof`, or inside a type's `<...>`: angles).
    let out = "", depth = 0, last = "start", typeAt = false, angles = 0;
    while (at < source.length) {
      TOKEN.lastIndex = at;
      const m = TOKEN.exec(source);
      if (!m) break;
      const g = m.groups, text = m[0];
      if (g.space) { out += esc(text); at += text.length; continue; }
      if (g.punct === "<" && last !== "value" && /[A-Za-z>]/.test(source[at + 1] ?? "")) { out += jsx(); last = "value"; continue; }
      // A type's arguments: `<` right after a name (`Record<string, T>`), to its `>`.
      if (g.punct === "<" && last === "value" && /[\w$]/.test(source[at - 1] ?? "") && /^<[A-Za-z_$({\["'`]/.test(source.slice(at))) angles++;
      else if (g.punct === ">" && angles > 0 && source[at - 1] !== "=") angles--;
      if (g.punct === "}" && inBraces && depth === 0) return out;
      at += text.length;
      if (g.comment) { out += span("c", text); continue; }
      if (g.arrow) { out += esc(text); last = "operator"; continue; }
      if (g.string) out += span("s", text);
      else if (g.number) out += span("n", text);
      else if (g.word) {
        if (TYPE_WORDS.has(text) && (typeAt || angles > 0)) { out += span("t", text); last = "value"; typeAt = false; continue; }
        if (Object.hasOwn(CONTEXTUAL, text) && CONTEXTUAL[text].test(source.slice(at))) { out += span("k", text); last = "operator"; typeAt = false; continue; }
        if (KEYWORDS.has(text)) {
          typeAt = text === "as" || text === "extends" || text === "keyof" || text === "implements"; out += span("k", text); last = EXPRESSION_KEYWORDS.has(text) ? "operator" : (text === "this" || text === "true" || text === "false" || text === "null" || text === "undefined" ? "value" : "operator"); continue; }
        out += /^\s*\(/.test(source.slice(at)) ? span("f", text) : /^[A-Z]/.test(text) ? span("t", text) : esc(text);
        last = "value";
        typeAt = false;
        continue;
      } else {
        if (g.punct === "{") depth++;
        else if (g.punct === "}") depth--;
        out += esc(text);
        last = g.punct === ")" || g.punct === "]" || g.punct === "}" ? "value" : "operator";
        // A `:` that types what precedes it (not a `?:` conditional's, nor an object literal's value after a key: either
        // way a plain name follows, which colours the same), a union's `|`, an intersection's `&`.
        typeAt = g.punct === ":" || g.punct === "|" || g.punct === "&" || (typeAt && (g.punct === "(" || g.punct === "["));
        continue;
      }
      last = "value";
    }
    return out;
  };

  /** `{` code `}` inside JSX. */
  const braces = () => {
    at++;
    const inner = code(true);
    at++;
    return `{${inner}}`;
  };

  /** One JSX element (or fragment) from its `<`. */
  const jsx = () => {
    let out = "&lt;";
    at++;
    const name = /^[\w$.:-]*/.exec(source.slice(at))[0];
    out += name ? span("tag", name) : "";
    at += name.length;
    // Attributes, to `/>` or `>`.
    for (;;) {
      const ws = /^\s*/.exec(source.slice(at))[0];
      out += esc(ws);
      at += ws.length;
      if (at >= source.length) return out;
      if (source.startsWith("/>", at)) { at += 2; return out + "/&gt;"; }
      if (source[at] === ">") { at++; out += "&gt;"; break; }
      if (source[at] === "{") { out += braces(); continue; }
      const attr = /^[\w$:-]+/.exec(source.slice(at))?.[0];
      if (!attr) { out += esc(source[at]); at++; continue; }
      out += span("attr", attr);
      at += attr.length;
      if (source[at] === "=") {
        out += "=";
        at++;
        const str = /^("[^"]*"|'[^']*')/.exec(source.slice(at))?.[0];
        if (str) { out += span("s", str); at += str.length; }
        else if (source[at] === "{") out += braces();
      }
    }
    // Children, to the closing tag.
    for (;;) {
      if (at >= source.length) return out;
      if (source.startsWith("</", at)) {
        const close = /^<\/([\w$.:-]*)\s*>/.exec(source.slice(at));
        if (close) { at += close[0].length; return out + "&lt;/" + (close[1] ? span("tag", close[1]) : "") + "&gt;"; }
      }
      if (source[at] === "<") { out += jsx(); continue; }
      if (source[at] === "{") { out += braces(); continue; }
      const text = /^[^<{]+/.exec(source.slice(at))[0];
      out += esc(text);
      at += text.length;
    }
  };

  let out = "";
  while (at < source.length) {
    out += code(false);
    if (at < source.length) { out += esc(source[at]); at++; }
  }
  return out;
}
