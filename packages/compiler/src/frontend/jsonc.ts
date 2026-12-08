/* JSONC (tsconfig's grammar: JSON with comments and trailing commas), read without TypeScript's parser. Comments are
 * found by scanning, so a `/*` or `//` inside a string (a paths key such as "@app/*", a URL) stays text. */

/** The text without its comments (each line comment leaves its line break) and with its trailing commas dropped. */
export function stripJsonc(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"') {
      const from = i;
      i++;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      out += text.slice(from, i + 1);
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const close = text.indexOf("*/", i + 2);
      i = close < 0 ? text.length : close + 1;
      continue;
    }
    out += ch;
  }
  // Trailing commas: `,` followed only by whitespace before } or ].
  return out.replace(/,(\s*[}\]])/g, "$1");
}

/** The JSONC text's value, or null when it does not parse. */
export function parseJsonc(text: string): unknown {
  try { return JSON.parse(stripJsonc(text)); } catch { return null; }
}
