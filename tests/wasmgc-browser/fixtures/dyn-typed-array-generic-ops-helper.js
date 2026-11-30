// Generic operations on a program's typed arrays held by untyped code (dyn-typed-array-generic-ops.ts).
const show = (x) => (Object.is(x, -0) ? "-0" : typeof x === "object" && x !== null ? `[${Object.prototype.toString.call(x)} ${String(x)}]` : String(x));
export function describe(a) {
  const keys = [];
  for (const k in a) keys.push(k);
  return [
    typeof a, Object.prototype.toString.call(a), String(a), `${a}`, a + "", JSON.stringify(a), JSON.stringify({ a }),
    Object.keys(a).join(","), keys.join(","), Object.entries(a).map(([k, v]) => k + "=" + v).join(","), Object.values(a).join(","),
    Object.getOwnPropertyNames(a).join(","), [...a].join(","), Array.from(a).join(","), Array.isArray(a), ArrayBuffer.isView(a),
    a instanceof Object, a.constructor.name, Object.getPrototypeOf(Object.getPrototypeOf(a)).constructor.name,
    "0" in a, 1 in a, a.length in a, "length" in a, "nope" in a, a.hasOwnProperty(0), a.hasOwnProperty("length"),
    a.length, a.byteLength, a.BYTES_PER_ELEMENT, a.buffer.byteLength >= a.byteLength, a[Symbol.toStringTag],
  ].map(show).join(" | ");
}
export function methods(a) {
  const out = [];
  out.push(a.join("-"), a.map((x) => x * 2).join(","), a.filter((x) => x > 1).length, a.reduce((s, x) => s + x, 0), a.indexOf(2), a.includes(3), a.lastIndexOf(1), a.at(-1), a.find((x) => x > 1), a.findIndex((x) => x > 1));
  const seen = [];
  a.forEach((x, i, self) => seen.push(i + ":" + x + ":" + (self === a)));
  out.push(seen.join(","));
  const c = a.slice(1, 3); c[0] = 99;
  out.push(show(c), a[1], a.subarray(1).length);
  a.set([7, 8], 1);
  out.push(show(a));
  a.fill(5, 2);
  out.push(show(a), show(a.reverse()), show(a.sort()), show(Object.assign({}, a)), show({ ...a }), show(a.keys().next()), [...a.entries()].length);
  for (const x of a) out.push(x);
  const copy = structuredClone(a); copy[0] = -1;
  out.push(show(copy), a[0], copy.constructor === a.constructor);
  try { a.set([1, 2, 3, 4, 5, 6, 7, 8, 9]); } catch (e) { out.push(e.name); }
  try { delete a[0]; out.push("deleted"); } catch (e) { out.push(e.name); }
  out.push(delete a.nope, Object.isFrozen(a), Object.isExtensible(a));
  a.extra = "x";
  out.push(a.extra, Object.keys(a).join(","));
  try { Object.freeze(a); } catch (e) { out.push(e.name); }
  try { Object.defineProperty(a, 0, { value: 1, writable: false }); } catch (e) { out.push(e.name); }
  return out.map(show).join(" ");
}
export function numbers(a) { return [+a, a * 1, a == "1", a < 2, Number(a), a.valueOf() === a].map(show).join(" "); }
