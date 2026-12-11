// The global isNaN and isFinite convert their argument (ToNumber): JavaScript hands them numeric strings, booleans,
// null and undefined, as legacy guards do.
function toNumber(value, fallback) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "" && !isNaN(value)) return parseFloat(value);
  return fallback === undefined ? 0 : fallback;
}
export function numberGlobals() {
  var out = [toNumber("12"), toNumber(" 4.5 "), toNumber("4x", -1), toNumber("", 7), toNumber(3)];
  var s = "0x10", t = "1e3", b = true, n = null, u;
  out.push(isNaN(s), isNaN(t), isNaN("abc"), isNaN(b), isNaN(n), isNaN(u), isFinite(s), isFinite("Infinity"), isFinite(b), isFinite(n), isFinite(u));
  var mixed = Math.random() < 2 ? "7" : 7;
  out.push(isNaN(mixed), isFinite(mixed));
  return out.join(" ");
}
