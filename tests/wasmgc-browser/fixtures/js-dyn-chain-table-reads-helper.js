// Reads of keys an object inherits (or lacks) along prototype chains of plain objects and of a class's instances, at
// sites that run many times, while the chains change: a prototype's value is replaced, a nearer prototype gains the key
// and loses it, a getter takes the key's place and a data property takes the getter's, a link is replaced
// (Object.setPrototypeOf, `__proto__`), a prototype becomes a dictionary, chains longer than a cache keeps, and many
// objects with different chains reading one key. Every read answers as JavaScript does.
const show = (v) => (v === undefined ? "-" : typeof v === "function" ? `fn:${v.name || "anon"}` : String(v));
function reads(list, key, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i][key]; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function tones(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].tone; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function hues(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].hue; if (r === rounds - 1) s += show(v) + " "; } return s.trim(); }
function names(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].toString === Object.prototype.toString; if (r === rounds - 1) s += v + " "; } return s.trim(); }
// A class whose method some code also assigns on an object, so `this.ring()` reads it from the instance's bag.
export class Bell {
  constructor(n) { this.n = n; Object.defineProperty(this, "serial", { value: n }); }
  ring() { return `ring ${this.n}`; }
  sound() { return this.ring(); }
  mute() { this.ring = () => `muted ${this.n}`; return this; }
  unmute() { Reflect.deleteProperty(this, "ring"); return this; }
}
export class Chime extends Bell {}
function copyRing(from, to) { to.ring = from.ring; return to; }
function sounds(list, rounds) { let s = ""; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { const v = list[i].sound(); if (r === rounds - 1) s += v + "; "; } return s.trim(); }
export function run() {
  const out = [];
  const base = { tone: "base tone" };
  const mid = Object.create(base);
  const kids = [Object.create(mid), Object.create(mid)];
  const step = (label) => out.push(`${label}: ${tones(kids, 30)} | ${hues(kids, 30)} | ${names(kids, 3)}`);
  step("warm");
  base.tone = "base tone 2";
  step("value replaced");
  mid.tone = "mid tone";
  step("mid gains");
  Reflect.deleteProperty(mid, "tone");
  step("mid loses");
  Object.defineProperty(base, "tone", { configurable: true, get() { return "getter tone"; } });
  step("getter");
  Object.defineProperty(base, "tone", { configurable: true, writable: true, value: "data tone" });
  step("data again");
  const other = { tone: "other tone", hue: "other hue" };
  Object.setPrototypeOf(mid, other);
  step("relinked");
  kids[1].__proto__ = base;
  step("proto write");
  for (let i = 0; i < 70; i++) other[`k${i}`] = i;
  step("dictionary");
  other.hue = "dict hue";
  step("dictionary changed");
  Reflect.deleteProperty(other, "hue");
  step("dictionary loses");
  // Six prototypes deep: longer than the cache keeps.
  let deep = { hue: "deep hue" };
  for (let i = 0; i < 6; i++) deep = Object.create(deep);
  const longs = [deep, Object.create(deep)];
  out.push(`deep: ${hues(longs, 30)}`);
  Object.getPrototypeOf(Object.getPrototypeOf(deep)).hue = "near hue";
  out.push(`deep changed: ${hues(longs, 30)}`);
  // Many objects, each with a chain of its own, reading one key.
  const many = [];
  for (let i = 0; i < 12; i++) { const p = { ["v"]: `p${i}` }; if (i % 3 === 0) p.extra = i; many.push(Object.create(i % 2 ? Object.create(p) : p)); }
  out.push(`many: ${reads(many, "v", 20)}`);
  many[4].v = "own";
  Object.getPrototypeOf(many[5]).v = "changed";
  out.push(`many changed: ${reads(many, "v", 20)}`);
  // A class callback read from the bag.
  const bells = [new Bell(1), new Chime(2)];
  copyRing(new Bell(0), {});
  out.push(`bells: ${sounds(bells, 30)}`);
  bells[0].mute();
  out.push(`muted: ${sounds(bells, 30)}`);
  bells[0].unmute();
  Bell.prototype.ring = function () { return `patched ${this.n}`; };
  out.push(`patched: ${sounds(bells, 30)}`);
  Chime.prototype.ring = function () { return `chime ${this.n}`; };
  out.push(`chime override: ${sounds(bells, 30)}`);
  return out.join("\n");
}
