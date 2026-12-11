// @ts-nocheck
// A generator's members read by a computed key, as esbuild's __asyncGenerator steps the generator it wraps
// (`generator[k](v)`): next, throw and return answer the generator's own; any other key reads as a plain object's would.
const make = function* (n) { try { for (let i = 0; i < n; i++) yield i * 10; } finally { log.push("finally"); } };
const log = [];
const step = (gen, k, v) => { const x = gen[k](v); return `${x.value}/${x.done}`; };
const g = make.apply(null, [3]);
console.log(step(g, "next"), step(g, "next"), typeof g["toString"], typeof g["nope"], log.join());
const h = make.apply(null, [3]);
step(h, "next");
try { h["throw"](new Error("stop")); } catch (e) { console.log("thrown", e.message, log.join()); }
const keys = ["next", "next", "next", "next"];
const all = make.apply(null, [2]);
console.log(keys.map((k) => step(all, k)).join(" "));
