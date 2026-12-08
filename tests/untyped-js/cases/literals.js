// @ts-nocheck
// Literals held as untyped values: each is one shared box, so nothing may write to it.
const id = (x) => x;
const all = [id(0), id(-0), id(1.5), id(255), id(256), id(1e300), id(NaN), id(""), id("a"), id("long é text"), id("\ud83d"), id(true), id(false), id(null), id(undefined)];
console.log(all.map((v) => `${typeof v}:${Object.is(v, -0) ? "-0" : String(v).length > 1 ? String(v) : JSON.stringify(v)}`).join(" "));
console.log(Object.is(id(NaN), id(NaN)), id("a") === id("a"), id(256) === id(256), id(-0) === id(0), 1 / id(-0));
// Kept, changed and thrown away many times over.
let kept = [];
for (let i = 0; i < 1000; i++) {
  const o = { text: id("a literal"), n: id(1234.5), none: id(undefined), flag: id(true) };
  o.text += i; o.n++; o.none ??= id("a literal"); o.flag = !o.flag;
  kept.push(o.text, o.n, o.none, o.flag);
  if (kept.length > 8) kept = kept.slice(4);
}
console.log(kept.join(" "), id("a literal"), id(1234.5));
for (const v of [id("a literal"), id(1234.5), id(true)]) {
  Object.freeze(v); Object.preventExtensions(v);
  try { v.extra = 1; } catch (e) { console.log(e.constructor.name); }
  try { new WeakMap().set(v, 1); } catch (e) { console.log(e.constructor.name); }
  console.log(v.extra, Object.isFrozen(v), typeof v, v.toString());
}
const pick = (n, fallback = "a literal") => (n > 2 ? id(1234.5) : n > 1 ? "a literal" : n > 0 ? null : fallback);
console.log([pick(3), pick(2), pick(1), pick(0), pick(0, false)]);
class Holder { text = "a literal"; n = 1234.5; none = undefined; }
const h = new Holder(); h.text = h.n; h.n = h.none; console.log(JSON.stringify([h, new Holder()]), h.none, new Holder().none);
