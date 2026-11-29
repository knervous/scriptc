// A hook five classes declare (no parameters, no result), called through untyped receivers, where some instances
// replace it with an own function property, before and after the call sites first run.
export const log = [];
export class A { act() { log.push("A"); } }
export class B { act() { log.push("B"); } }
export class C { act() { log.push("C"); } }
export class D { act() { log.push("D"); } }
export class E extends D { act() { log.push("E"); } }
export class F extends E {}
export function callAll(list) { log.length = 0; for (const o of list) o.act(); return log.join(","); }
export function override(o, tag) { o.act = function () { log.push(`${tag}!`); }; }
