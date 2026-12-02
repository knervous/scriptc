// A union of string tuples of different lengths (a UI renderer's animation: `const names = origin ? ["transform",
// "opacity", "transform-origin"] as const : ["transform", "opacity"] as const`, then `names.some(...)`): array methods
// over whichever tuple it holds. Same output as Node.
const important = new Set(["opacity", "transform-origin"]);
function check(origin: boolean): string {
  const names = origin ? (["transform", "opacity", "transform-origin"] as const) : (["transform", "opacity"] as const);
  return `${names.length} ${names.some((name) => important.has(name))} ${names.filter((name) => important.has(name)).join("+")} ${names.join(",")}`;
}
console.log(check(false));
console.log(check(true));
