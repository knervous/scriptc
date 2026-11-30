/**
 * @param {number} [x]
 * @param {number} [y]
 */
export function opt(x, y) { return (x === undefined ? "none" : x * 2) + "/" + y; }

/**
 * @param {number} x
 * @param {number} step
 */
export function withDefault(x, step = 10) { return x + step; }

/**
 * @param {number} x
 * @param {...number} rest
 */
export function rested(x, ...rest) { return x + rest.length + ":" + rest.join("+"); }

/**
 * @param {number} n
 */
export function partial(n, unknown) { return n * 3 + "|" + typeof unknown; }

export function run(log) {
  log(opt(1, 2) + " " + opt(undefined, 2) + " " + opt("3", "4") + " " + opt());
  log(String(withDefault(1)) + " " + withDefault(1, 2) + " " + withDefault("1") + " " + withDefault(1, undefined) + " " + withDefault(1, null));
  log(rested(1) + " " + rested(1, 2, 3) + " " + rested("1", "2"));
  log(partial(2) + " " + partial(2, "u") + " " + partial("2", 5) + " " + partial(null, {}));
}
