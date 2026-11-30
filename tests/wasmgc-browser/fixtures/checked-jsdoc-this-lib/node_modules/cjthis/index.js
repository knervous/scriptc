/**
 * @param {number} n
 * @returns {string}
 */
export function plain(n) { return "plain " + (n * 2); }

/**
 * @param {number} n
 */
export function uses(n) { return this === undefined ? "undefined this " + n : "this " + this.tag + " " + (n + 1); }

export function run(log) {
  const o = { tag: "o", plain, uses };
  log(o.plain(2) + " | " + o.plain("2") + " | " + plain.call(o, 3) + " | " + plain.call(o, "3"));
  log(o.uses(2) + " | " + o.uses("2") + " | " + uses.call({ tag: "c" }, 3) + " | " + uses(4) + " | " + uses.apply(o, ["x"]));
  const b = uses.bind({ tag: "b" });
  log(b(1) + " | " + b("1"));
}
