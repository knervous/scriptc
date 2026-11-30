// @options: {"experimentalUndefinedSlots": true}
// @hits(engine,native,native-any): ^\$str\.unitAt$
// With experimentalUndefinedSlots a `string`-typed `s[i]` reads undefined out of range. A character local compared
// only with one-unit literals holds its code unit (NaN for undefined): each operator against an undefined character,
// a two-unit literal (the general path), a surrogate half, and the lexer loop that runs one past the end.
function classify(s: string, i: number): string {
  const c = s[i];
  return [c === "a", c !== "a", c < "m", c <= "m", c > "m", c >= "m", "m" < c, "m" >= c, c === undefined, c !== undefined].map((b) => (b ? 1 : 0)).join("");
}
for (const i of [0, 1, 2, 3, -1, 0.5, NaN, 99]) console.log(i, classify("amz", i));
function twoUnits(s: string, i: number): string {
  const c = s[i];
  return [c === "ab", c !== "ab", c < "ab", c >= "ab", c === "a"].map((b) => (b ? 1 : 0)).join("");
}
console.log("two", twoUnits("abc", 0), twoUnits("abc", 1), twoUnits("abc", 7));
function surrogate(s: string, i: number): string {
  const c = s[i];
  return [c === "\uD83D", c === "\uDE00", c > "\uD800", c < "\uDC00", c >= "￿"].map((b) => (b ? 1 : 0)).join("");
}
const face = "x😀";
console.log("surrogate", surrogate(face, 1), surrogate(face, 2), surrogate(face, 3), face.length);
function lex(src: string): string {
  const out: string[] = [];
  let i = 0, word = "";
  for (;;) {
    const c = src[i++];
    if (c === undefined) { if (word) out.push(word); break; }
    if (c === " " || c === ",") { if (word) out.push(word); word = ""; continue; }
    if (c >= "0" && c <= "9") { word += "#"; continue; }
    word += c >= "a" && c <= "z" ? "w" : "?";
  }
  return out.join("|");
}
console.log("lex", lex("ab 12,x9 Q"), lex(""), lex("   "));
function kind(s: string, i: number): string {
  const c = s[i];
  switch (c) { case "a": return "a"; case "\uD83D": return "high"; case "z": return "z"; default: return "other"; }
}
const w = "a\uD83Dz";
console.log("switch", kind(w, 0), kind(w, 1), kind(w, 2), kind(w, 9), kind(w, -1), kind("", 0));
