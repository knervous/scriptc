// @ts-nocheck
// Arithmetic over untyped values: numbers stay out of boxes within an expression, and everything else keeps its order and its
// conversions (ToPrimitive once per operand, BigInt, text in the middle of a `+` chain, -0, NaN, undefined).
const log = [];
const say = (name, value) => { log.push(name); return value; };
const loud = (name, value) => ({ valueOf() { log.push(`${name}.valueOf`); return value; } });
const chosen = (name, value) => ({ [Symbol.toPrimitive](hint) { log.push(`${name}.${hint}`); return value; } });
const show = (name, run) => {
  log.length = 0;
  let out;
  try { out = run(); } catch (error) { out = `${error.constructor.name}: ${error.message}`; }
  console.log(name, typeof out, Object.is(out, -0) ? "-0" : String(out), log.join(" "));
};
const pick = (list, i) => list[i];
const values = [3, 4.5, "x", 10n, 2n, undefined, null, true, -0, "7", { a: 1 }, [2], NaN, Infinity];
const v = (i) => say(`v${i}`, pick(values, i));

// Order of evaluation and of the conversions.
show("order", () => v(0) * v(1) - v(0) / v(1) + v(0) % v(1));
show("order with objects", () => loud("a", 5) * loud("b", 2) - loud("c", 1));
show("primitive hints", () => chosen("a", 5) + chosen("b", 2) * chosen("c", 3) - chosen("d", 1));
show("relation hints", () => [chosen("a", 5) < chosen("b", 6), chosen("c", 5) >= chosen("d", 6), v(0) > v(1)].join());
show("left converts after right is read", () => loud("a", 1) - say("b", v(1)));
show("throws in the middle", () => v(0) * 2 + v(1) * ({ valueOf() { log.push("boom"); throw new RangeError("boom"); } }) - v(0));
show("throws on the right", () => (v(2) + 1) + (() => { throw new TypeError("right"); })());
show("throws with text held", () => v(2) + "y" + v(2) + pick(null, 0));

// Text in the middle of a chain, and text that looks like a number.
show("text in the middle", () => v(0) + v(1) + v(2) + v(0) + v(1));
show("text first", () => v(2) + v(0) + v(1) * 2);
show("text minus", () => v(9) - v(0) + v(9));
show("text compare", () => [v(9) < v(0), v(9) < "8", v(2) > "w", v(2) < v(0)].join());
show("object in a chain", () => v(0) + v(10) + v(11));

// BigInt alone and mixed.
show("bigint", () => v(3) * v(4) - v(3) / v(4) + v(3) % v(4));
show("bigint mixed on the right", () => v(3) * v(4) - v(0));
show("bigint mixed on the left", () => 1 + v(3));
show("bigint and text", () => v(3) + v(2) + v(4));
show("bigint compare", () => [v(3) > v(0), v(3) < 10.5, v(4) >= v(4), v(3) < "11"].join());

// Undefined, null, booleans, NaN, infinities and the sign of zero.
show("undefined", () => v(5) + 1);
show("undefined and text", () => v(5) + v(2) + v(6));
show("null and true", () => (v(6) - 3) * v(7) + v(7));
show("minus zero kept", () => v(8) * 5);
show("minus zero added", () => v(8) + v(8));
show("minus zero lost", () => v(8) + 0);
show("minus zero remainder", () => v(8) % v(0));
show("remainders", () => [5.5 % v(0), -7 % v(0), v(0) % v(13), v(13) % v(0), v(0) % 0].join());
show("nan compares", () => [v(12) < v(0), v(12) >= v(0), v(5) <= v(5), v(6) >= 0].join());

// Elements: lists, holes, past the end, typed lists, typed arrays, text, far and odd keys, other objects.
const holes = [1, , 3];
const floats = new Float32Array([1.5, 2.5, -0]), bytes = new Uint8Array([200, 100]);
const numbers = [0.5, 1.5, 2.5].map((x) => x * 2);
const far = []; far[70000] = 4; far[1] = 2;
const inherited = Object.setPrototypeOf([1], { 3: 40 });
const watched = { get 0() { log.push("get 0"); return 7; }, get 1() { log.push("get 1"); return 8; } };
const keyed = { 0: 11, 1.5: 12, "-1": 13 };
const sums = (list, i, j) => list[i] + list[j] * 2 - list[i];
show("numbers", () => sums(numbers, 0, 2));
show("hole", () => sums(holes, 0, 1));
show("hole plus text", () => `${holes[1] + "x"}`);
show("past the end", () => sums(numbers, 2, 3));
show("minus zero index", () => sums(numbers, -0, 1));
show("float32", () => sums(floats, 0, 1));
show("float32 minus zero", () => pick(floats, 2) * 3);
show("uint8 past the end", () => sums(bytes, 0, 2));
show("text elements", () => pick("42", 0) * pick("42", 1) + pick("42", 0));
show("far", () => sums(far, 70000, 1));
show("inherited", () => inherited[3] - inherited[0]);
show("getters", () => sums(watched, 0, 1));
show("object keys", () => keyed[0] - keyed[1.5] * keyed[-1]);
show("fraction index", () => pick(numbers, 0.5) + 1);
show("huge index", () => pick(numbers, 2 ** 40) + 1);
show("element of null", () => pick(values, 6)[0] - 1);

// Long sums: the number, the text, and a list that changes while it is read.
const total = (list) => { let sum = 0; for (let i = 0; i < list.length; i++) sum += list[i]; return sum; };
show("sum", () => total([1, 2.5, -4]));
show("sum with bigint", () => total([1, 2n]));
const growing = [1, 2, 3];
show("a list that shrinks in valueOf", () => growing[0] + ({ valueOf() { growing.length = 0; return 5; } }) * 2 + (growing[1] ?? 100));
