// Untyped numbers and strings through the parts of the runtime that look at a value's prototype, symbols and properties.
// Their boxes end after the number or the text (ScrDynLeaf in scr_dyn.h); the sanitized run stops a read past one.
import assert from "node:assert";
import util from "node:util";

const tag = Symbol("tag");
const data = JSON.parse('[0, 1, 300, 5000, 1.5, 1e300, "", "a", "text"]');
const attempt = (run) => { try { return run(); } catch (error) { return error.code ?? error.message; } };
const checks = {
  integrity: (value) => [Object.isFrozen(value), Object.isSealed(value), Object.isExtensible(value), Object.freeze(value) === value, Object.seal(value) === value, Object.preventExtensions(value) === value].join(),
  members: (value) => [value[tag], value.missing, Object.hasOwn(value, "length"), value.hasOwnProperty("length"), Object.getOwnPropertyDescriptor(value, "length")?.value].join(),
  keys: (value) => { let seen = 0; for (const key in value) seen++; return [seen, Object.keys(value).length, Object.getOwnPropertyNames(value).length, Object.getOwnPropertySymbols(value).length, Object.entries(value).length, Object.values(value).length].join(); },
  copies: (value) => JSON.stringify([{ ...value }, Object.assign({}, value), { value }, structuredClone({ value })]),
  texts: (value) => [String(value), util.inspect(value), util.inspect({ value, list: [value] }), Object.prototype.toString.call(value)].join(),
  compared: (value) => [util.isDeepStrictEqual(value, value), util.isDeepStrictEqual([value], [value]), util.isDeepStrictEqual(value, {}), util.isDeepStrictEqual({ value }, { value: [value] }), attempt(() => assert.deepStrictEqual(value, { a: 1 }))].join(),
  written: (value) => [attempt(() => { value.x = 1; }), attempt(() => delete value.x), attempt(() => "x" in value)].join(),
  used: (value) => [attempt(() => value()), attempt(() => value.nothing()), attempt(() => { const [first] = value; return first; })].join(),
  objects: (value) => [attempt(() => Object.setPrototypeOf(value, null) === value), attempt(() => Object.create(value)), attempt(() => Object.defineProperty(value, "a", { value: 1 })), attempt(() => new WeakMap().set(value, 1)), attempt(() => Buffer.from(value).length)].join(),
};
for (const name of Object.keys(checks)) for (const value of data) console.log(name, checks[name](value));

// As keys, members, elements, captured values and reasons.
const map = new Map(data.map((value, i) => [value, i])), set = new Set(data), dict = {};
for (const value of data) dict[value] = value;
console.log(map.get(1.5), map.get("text"), set.has(5000), set.has("nothing"), Object.keys(dict).join("|"));
console.log(data.map((value) => () => value).map((make) => make()).join("|"));
for (const value of JSON.parse('[2.5, "why"]')) {
  try { throw value; } catch (error) { console.log(error === value, error?.message, error?.stack); }
  Promise.reject(value).catch((reason) => console.log("rejected", reason, typeof reason));
}

// Many of them made and dropped, with cycles to collect around them.
let sum = 0, text = "";
for (let i = 0; i < 20000; i++) {
  const node = { value: i * 0.5, name: "n" + i, next: null };
  node.next = node;
  sum += node.next.value;
  text = node.next.name + text.slice(0, 8);
}
console.log(sum, text);
