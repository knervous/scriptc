// Untyped arithmetic over values that are numbers, BigInts, strings or objects with valueOf, whose results go where
// the checker infers a number: a return, a binding, a reassigned `let`, an object literal's property, a class field,
// an array element, an arrow's or a method's result, a unary minus, a bitwise operator and a call's result.
export function area(r) { return r[0] * r[1] - r[2] * r[3]; }
export function deep(a, b, c, d) { return ((a * b - c) * (d + a) - b * c * d) / (a + b) % (c * d + a); }
export function bound(a, b) { const x = a * b; return [x]; }
export function relet(a, b) { let t = 0; t = a * b; return [t]; }
export function sums(a, b, c, d) { const o = { s: a * b + c * d }; return o.s; }
export class Cell {
  constructor() { this.v = 0; }
  put(a, b) { this.v = a * b - b; return this; }
}
export function elements(a, b) { const t = [a * b, 1]; return t[0]; }
export const arrow = (a, b) => a ** b - a;
export const box = { m(a, b) { return a * b + a; } };
export function neg(a) { return -a; }
export function bits(a, b) { return (a & b) | (a ^ b) << 1; }
export function flip(a) { return ~a; }
export function masks(a, b) { return (a & b) | (a ^ b); }
// Locals defined and used only by bitwise operators (int-shaped work over what are BigInts here).
export function hashed(a, b, c) { let h = a & b; h = h | c; h = h ^ a; const k = h & b; return [h, k, h && k]; }
export function shifted(a, b) { return a << b >> b; }
export function viaCall(a, b) { const y = area([a, b, b, a]); return [y]; }
// A number on one side: the result is a number (mixing a BigInt with it throws a TypeError, as in JavaScript).
export function scaled(a) { return a * 2 - 1; }
const show = (v) => (typeof v === "bigint" ? `${v}n` : typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : String(v));
export function run(A, B, C, D) {
  const out = [];
  const t = (name, f) => { try { const v = f(); out.push(`${name}=${show(v)}`); } catch (e) { out.push(`${name}!${e instanceof TypeError ? "TypeError" : e instanceof RangeError ? "RangeError" : "other"}`); } };
  t("area", () => area([A, B, C, D]));
  t("deep", () => deep(A, B, C, D));
  t("bound", () => bound(A, B)[0]);
  t("relet", () => relet(A, B)[0]);
  t("sums", () => sums(A, B, C, D));
  t("cell", () => new Cell().put(A, B).v);
  t("elements", () => elements(A, B));
  t("arrow", () => arrow(A, B));
  t("method", () => box.m(A, B));
  t("neg", () => neg(A));
  t("bits", () => bits(A, B));
  t("flip", () => flip(A));
  t("masks", () => masks(A, B));
  t("hashed", () => hashed(A, B, C).join("/"));
  t("shifted", () => shifted(A, C));
  t("call", () => viaCall(A, B)[0]);
  t("scaled", () => scaled(A));
  t("local", () => { const v = area([A, B, C, D]); return v; });
  return out.join(" ");
}
// The conversions run in the operators' order: a tree over objects with valueOf calls them left to right.
export function order() {
  const log = [];
  const v = (name, n) => ({ valueOf() { log.push(name); return n; } });
  const r = deep(v("a", 2), v("b", 3), v("c", 1), v("d", 4));
  const q = area([v("w", 2n), v("x", 3n), v("y", 1n), v("z", 4n)]);
  return `${show(r)} ${show(q)} ${log.join("")}`;
}
