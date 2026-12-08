/* TypeScript and esbuild compile a class field with a computed key (`[Symbol.toStringTag] = "Box"`, under
 * `useDefineForClassFields: false`) into an assignment in the constructor, and evaluate the key once, inside the name of
 * the next computed member:
 *
 *   var _a;
 *   class Box { constructor() { this[_a] = "Box"; } [(_a = Symbol.toStringTag, Symbol.iterator)]() { ... } }
 *
 * A well-known symbol reads the same everywhere, so where that is all the temporary holds, its uses are respelled as the
 * symbol and the member keeps its own key: `this[Symbol.toStringTag] = ...; [Symbol.iterator]() { ... }`. Lines keep
 * their numbers. A temporary assigned twice, or used other than as an element key, is left as it is. */
const TEMP_KEY = /\[\(([\w$]+) = (Symbol\.[a-zA-Z]+), ((?:[\w$]+ = Symbol\.[a-zA-Z]+, )+)\1\)\]/g;
const HOIST = /\[\(((?:[\w$]+ = Symbol\.[a-zA-Z]+, )+)(Symbol\.[a-zA-Z]+)\)\]/g;

/** The file's text with its hoisted symbol keys respelled, or null when it has none. */
export function rewriteHoistedMemberKeys(text: string): string | null {
  if (!text.includes(" = Symbol.")) return null;
  // esbuild keeps the member's own key in a temporary too, when it comes before the field's: `(_b = K, _a = F, _b)`.
  text = text.replace(TEMP_KEY, (_all, _temp: string, key: string, hoists: string) => `[(${hoists}${key})]`);
  const symbols = new Map<string, string>();
  for (const m of text.matchAll(HOIST)) {
    for (const [, name, symbol] of m[1]!.matchAll(/([\w$]+) = (Symbol\.[a-zA-Z]+), /g)) symbols.set(name!, symbols.has(name!) ? "" : symbol!);
  }
  for (const [name, symbol] of symbols) {
    const word = `(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`;
    const uses = text.match(new RegExp(word, "g"))?.length ?? 0;
    const keys = text.match(new RegExp(`\\[${word}\\]`, "g"))?.length ?? 0;
    const declared = text.match(new RegExp(`^\\s*(?:var|let) (?:[\\w$]+, )*${word}(?:, [\\w$]+)*;`, "gm"))?.length ?? 0;
    // Its declaration, its one assignment, and element keys: nothing else.
    if (symbol === "" || declared !== 1 || uses !== keys + 2) symbols.delete(name);
  }
  if (symbols.size === 0) return null;
  let out = text.replace(HOIST, (all, hoists: string, key: string) =>
    [...hoists.matchAll(/([\w$]+) = /g)].every(([, name]) => symbols.has(name!)) ? `[${key}]` : all);
  for (const [name, symbol] of symbols) out = out.replaceAll(`[${name}]`, `[${symbol}]`);
  return out === text ? null : out;
}

/* A method keyed by a registry symbol in place (`[Symbol.for("debug.description")]() { ... }`) reads the key from a
 * constant at the top of the file, the form a class layout can name. The registry answers the same symbol for the same
 * text every time, so reading it earlier changes nothing. Lines keep their numbers. */
const REGISTERED = /\[(?:\/\* @__PURE__ \*\/ )?Symbol\.for\(("[^"\\\n]*"|'[^'\\\n]*')\)\](?=\s*\()/g;

/** The file's text with the registry symbols that key its methods named by constants, or null when it has none. */
export function rewriteRegisteredMemberKeys(text: string): string | null {
  if (!text.includes("Symbol.for(") || /\b(?:const|let|var|function|class)\s+Symbol\b/.test(text)) return null;
  const names = new Map<string, string>();
  const out = text.replace(REGISTERED, (_all, quoted: string) => {
    const key = quoted.slice(1, -1);
    if (!names.has(key)) names.set(key, `$registeredKey${names.size}`);
    return `[${names.get(key)!}]`;
  });
  if (names.size === 0) return null;
  const head = /^(?:#![^\n]*\n)?(?:\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/|"use [a-z]+";?|'use [a-z]+';?))*/.exec(out)![0];
  const keys = [...names].map(([key, name]) => `const ${name} = Symbol.for(${JSON.stringify(key)});`).join(" ");
  return `${head}${keys} ${out.slice(head.length)}`;
}
