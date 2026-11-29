// Integer keys of untyped objects beyond plain data: a getter at an integer key, keys inherited through a prototype
// (one added to the prototype later), a null-prototype object, a frozen object, and a class instance.
export class Slots { constructor() { this[3] = "three"; } }
export function run() {
  const out = [];
  let gets = 0;
  const withGetter = Object.defineProperty({}, "2929", { get() { gets++; return "got"; }, enumerable: true });
  const proto = { 7: "inherited", 4096: "big" }, kid = Object.create(proto), bare = Object.create(null), frozen = Object.freeze({ 1024: "f" });
  kid[8] = "own"; bare[2884] = "bare";
  const read = (o, k) => o[k];
  out.push([read(withGetter, 2929), read(withGetter, 2929), gets, read(kid, 7), read(kid, 8), read(kid, 4096), read(kid, 9), read(bare, 2884), read(bare, 0)].join(" "));
  proto[9] = "late";
  out.push(read(kid, 9), Object.keys(kid).join(","), read(frozen, 1024), read(frozen, 1025), read(new Slots(), 3), read(new Slots(), 4));
  const keys = [0, 7, 9, 4096, 2147483647, -1, 0.5];
  out.push(keys.map((k) => String(read(kid, k))).join(","));
  return out.join("\n");
}
