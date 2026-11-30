/**
 * @param {number} x
 * @param {string} s
 * @returns {string}
 */
function f(x, s) { return typeof x + ":" + typeof s + ":" + (x + s); }

export function run(log) {
  log(f(1, "a"));
  const v = JSON.parse('"x"');
  log(f(v, v));
  log(f(JSON.parse("[1]"), JSON.parse("{}")));
}
