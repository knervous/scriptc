/**
 * @param {number} n
 * @returns {number}
 */
export function fib(n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }

/**
 * @param {number} n
 * @returns {boolean}
 */
export function even(n) { return n === 0 ? true : odd(n - 1); }

/**
 * @param {number} n
 * @returns {boolean}
 */
export function odd(n) { return n === 0 ? false : even(n - 1); }

/**
 * @param {string} s
 * @param {number} n
 */
export function nest(s, n) {
  if (n <= 0) return s;
  // Alternate between a string argument (the typed body's own type) and a number one (the untyped body).
  return n % 2 === 0 ? nest(s + n, n - 1) : nest(n, n - 1) + "|" + s;
}

export function run(log) {
  log(String(fib(10)) + " " + fib("10") + " " + fib(JSON.parse("7")) + " " + fib(true));
  log(String(even(10)) + " " + odd(7) + " " + even("4") + " " + odd("3") + " " + even(3.5 * 2));
  log(nest("a", 4) + " " + nest(1, 3) + " " + nest("z", "2"));
}
