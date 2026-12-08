// @native-only: untyped values
// A method read from an untyped string or number, in a program whose untyped values can also be class instances.
class Shelf {
  items = ["a"];
  trim(): string { return "trimmed shelf"; }
}
const held: any[] = [new Shelf(), "  /books ", 12.5];
const settings: any = JSON.parse('{"base":" /assets "}');
const base = (settings.base ?? "").trim();
console.log(typeof base, base.startsWith("/") && !base.startsWith("//"));
for (const value of held) {
  const { startsWith, toFixed, padStart } = value;
  console.log(typeof startsWith, typeof toFixed, typeof padStart, typeof value.trim, typeof value.items);
}
console.log(held[1].trim().endsWith("books"), held[2].toFixed(2), held[0].trim());
export {};
