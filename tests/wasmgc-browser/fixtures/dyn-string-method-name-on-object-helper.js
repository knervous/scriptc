// Methods named like string methods on objects untyped code builds (lodash: `lodash.trim = trim`, `lodash.repeat`):
// calls dispatch on the receiver, with every argument, and a string receiver still takes the string method.
function trim(string, chars) { return chars === undefined ? String(string).trim() : String(string).split(chars).join(""); }
function repeat(s, n, guard) { return guard ? s : s.repeat(n); }
const lib = {};
lib.trim = trim;
lib["repeat"] = repeat;
const shorthand = { split: (s, sep, limit) => s.split(sep).slice(0, limit) };
export function run(values) {
  return [lib.trim("  a  "), lib.trim("-a-b-", "-"), lib.repeat("ab", 2), lib.repeat("ab", 2, true), shorthand.split("a,b,c", ",", 2).join("|"),
    values[0].trim(), values[0].repeat(2), values[1].split(",", 1).join("|")].join(" ");
}
