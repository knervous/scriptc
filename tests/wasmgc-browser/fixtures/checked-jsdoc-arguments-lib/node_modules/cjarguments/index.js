/**
 * @param {number} a
 * @param {number} b
 */
export function sum2(a, b) { return a + b; }

/**
 * @param {number} a
 */
export function counted(a) { return a + ":" + arguments.length + ":" + arguments[1]; }

export function run(log) {
  log(String(sum2(1, 2)) + " " + sum2(1) + " " + sum2() + " " + sum2(1, 2, 3) + " " + sum2(1, 2, "3"));
  const extra = [4, 5, 6];
  log(String(sum2(...extra)) + " " + sum2.apply(null, extra) + " " + sum2(..."ab"));
  log(counted(1) + " " + counted(1, 2) + " " + counted("1", "2", 3));
}
