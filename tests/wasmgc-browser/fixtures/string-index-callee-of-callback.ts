// A function that reads `s[i]` into a character local, reached four ways: a direct call, from an arrow passed to
// `.map`, from a callback held in a variable, and from `forEach`. The read is the same in each: the code unit, or
// undefined past the end.
function kind(s: string, i: number): string {
  const c = s[i];
  switch (c) { case "a": return "a"; case "z": return "z"; default: return c === undefined ? "none" : "other"; }
}
const text = "abz";
console.log("direct", kind(text, 0), kind(text, 2), kind(text, 9));
console.log("map", [0, 1, 2, 9].map((i) => kind(text, i)).join(","));
const viaVar = (i: number): string => kind(text, i);
console.log("variable", viaVar(1), viaVar(-1));
const seen: string[] = [];
[2, 0, 5].forEach((i) => { seen.push(kind(text, i)); });
console.log("forEach", seen.join(","));
const at: number[] = [1];
console.log("undefined index", kind(text, at[0]!), kind(text, at[3]!), kind(text, at[0]! + 1));
