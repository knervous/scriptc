// @native-only: the engine model has no primitive-method dispatch for typed strings (SC2020)
// Typed string calls with no static lowering run the string's own method: substr (negative and NaN starts, missing,
// negative and oversized lengths) and localeCompare with locales and options (numeric collation sorts "item10" after
// "item9"; sensitivity "base" makes case and accents equal).
const word: string = String("abcdef");
const cut = (s: string, a: number, b?: number): string => s.substr(a, b);
console.log([cut(word, 1, 3), cut(word, -2), cut(word, NaN, 2), cut(word, 2, -1), cut(word, 4, 100), cut(word, 9)].join("|"));
const names: string[] = ["item10", "item9", "Item1", "item2"];
const numeric = names.slice().sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
console.log(numeric.join(","));
console.log(["a".localeCompare("A", "en", { sensitivity: "base" }), "a".localeCompare("á", "en", { sensitivity: "base" }), "a".localeCompare("b", "en")].join(","));
