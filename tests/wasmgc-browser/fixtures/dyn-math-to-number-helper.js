// Math functions called with untyped values of every kind, which they convert with ToNumber.
const log = [];
const tracked = (name, n) => ({ valueOf() { log.push(name); return n; } });
export function kinds() {
  const values = [undefined, null, true, false, "", " 7 ", "0x10", "abc", "-0", [], [3], [1, 2], {}, tracked("v", 2.5)];
  return values.map((v) => [Math.max(v, -1), Math.min(v, 1), Math.floor(v), Math.abs(v), Math.sqrt(v), Math.round(v), Math.sign(v), Math.trunc(v)]
    .map((x) => Object.is(x, -0) ? "-0" : `${x}`).join(" ")).join("\n");
}
export function order() {
  log.length = 0;
  const r = Math.max(tracked("a", 1), (log.push("arg"), tracked("b", 3)), tracked("c", 2));
  const s = Math.pow(tracked("x", 2), tracked("y", 10)), t = Math.atan2(tracked("p", 0), tracked("q", -1)), u = Math.hypot(tracked("h", 3), 4);
  return `${r} ${s} ${t.toFixed(6)} ${u} ${log.join(",")}`;
}
export function none(o) { return `${Math.max(o.missing)} ${Math.min(o.missing, 0)} ${Math.max()} ${Math.min()}`; }
