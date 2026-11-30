// Stores into a program's typed arrays from untyped code (dyn-typed-array-store-kinds.ts): each element kind's
// conversion of numbers and of values that need ToNumber, in index and string-key form.
const values = [NaN, -0, 0.5, 1.5, 2.5, -1.5, 127.5, 128, 255.5, 256, -129, 65537, 2 ** 31, 2 ** 32 + 5, -(2 ** 31) - 1, 1e40, -1e-50, Infinity, -Infinity, 3.4028235677973366e38];
const others = ["7", " 12 ", "abc", "", true, false, null, undefined, [], [9], { valueOf() { return 41; } }, { toString() { return "6"; } }];
const show = (x) => (Object.is(x, -0) ? "-0" : String(x));
export function stores(a) {
  const out = [];
  for (const v of values) { a[0] = v; out.push(show(a[0])); }
  for (const v of others) { a[1] = v; out.push(show(a[1])); }
  return out.join(" ");
}
export function keys(a) {
  a.fill(0);
  a["1"] = 3; a[-0] = 4; a["-0"] = 5; a[1.5] = 6; a["1.5"] = 6; a[NaN] = 7; a[-1] = 8; a[a.length] = 9; a["02"] = 10; a[" 2"] = 11;
  return [a[0], a[1], a["-0"], a[1.5], a[NaN], a[-1], a[a.length], a["02"], a[" 2"], a.length, Object.keys(a).join("|")].map(show).join(" ");
}
export function order(a) {
  const log = [];
  const v = { valueOf() { log.push("valueOf"); return 5; } };
  a[a.length + 10] = v;
  a[0] = v;
  return log.join(",") + " " + a[0];
}
