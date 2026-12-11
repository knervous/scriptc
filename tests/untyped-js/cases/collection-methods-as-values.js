// A Map's or Set's method read as a value is the built-in function, as in JavaScript: `m.get === Map.prototype.get`,
// and it acts on the collection it is called with (bound, or through call).
const m = new Map([["a", 1]]);
const get = m.get, set = m.set.bind(m);
set("b", 2);
console.log(get.call(m, "a"), m.get("b"), get === Map.prototype.get, typeof m.forEach, m.size);
const s = new Set([1, 2]);
const has = s.has;
console.log(has.call(s, 2), has.call(s, 3), has === Set.prototype.has, s.size);
function keysOf(c) {
  const keys = c.keys;
  return [...keys.call(c)].join(",");
}
console.log(keysOf(m), keysOf(s));
