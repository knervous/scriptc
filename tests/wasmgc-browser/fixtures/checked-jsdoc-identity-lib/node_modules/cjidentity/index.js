/**
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function add(a, b) { return a + b; }
add.extra = 1;

/** @param {string} s */
function shout(s) { return s + "!"; }

export function run(log) {
  const f = add, g = shout;
  log(String(f === add) + " " + add.length + " " + add.name + " " + add.extra + " " + typeof add.prototype + " " + shout.length + " " + g.name);
  add.extra2 = "x";
  f.extra3 = 3;
  log(add.extra2 + " " + add.extra3 + " " + ("extra" in f) + " " + Object.keys(add).join(","));
  log([1, 2, 3].map(add).join(",") + " " + ["a", "b"].map(shout).join(","));
  log(String(add.call(null, 2, 3)) + " " + add.apply(null, [4, "5"]) + " " + add.bind(null, 1)(2) + " " + add.bind(null, "1")(2));
  const o = { m: add, s: shout };
  log(String(o.m(5, 6)) + " " + o.s("hi") + " " + o["m"]("5", 6) + " " + Reflect.apply(add, undefined, [1, 2]));
  const set = new Set([add, f, shout]);
  log(String(set.size) + " " + [add].includes(f) + " " + set.has(add));
}
