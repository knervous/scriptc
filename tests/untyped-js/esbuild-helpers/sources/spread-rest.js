// Object spread and rest (getters read once, symbols kept), rest in parameters with defaults, and exponentiation.
const base = { a: 1, b: 2, get c() { return 3; } };
const extra = { ...base, d: 4, a: 9 };
const { a, ...rest } = extra;
function opts({ x = 1, ...others } = {}) { return [x, Object.keys(others).join("")]; }
console.log(JSON.stringify(extra), a, JSON.stringify(rest), opts({ y: 2, z: 3 }).join("|"), opts().join("|"), 2 ** 10, Object.getOwnPropertyDescriptor(extra, "c").value);
const sym = Symbol("s");
const withSym = { [sym]: 1, ...{ [sym]: 2, k: 1 } };
console.log(withSym[sym], Object.getOwnPropertySymbols(withSym).length);
