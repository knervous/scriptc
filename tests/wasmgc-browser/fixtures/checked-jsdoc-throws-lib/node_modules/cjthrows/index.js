/**
 * @param {number} n
 * @param {string} tag
 */
export function check(n, tag) {
  trace.push("enter " + tag);
  if (n > 2) throw new RangeError("big " + tag + " " + n);
  trace.push("ok " + tag);
  return n * 10;
}
const trace = [];

/**
 * @param {number} depth
 */
export function deep(depth) {
  if (depth === 0) throw new Error("bottom");
  try { return deep(depth - 1); } finally { trace.push("unwind " + depth); }
}

export function run(log) {
  const attempt = (f) => { try { return String(f()); } catch (e) { return e.name + ": " + e.message; } };
  log(attempt(() => check(1, "a")) + " | " + attempt(() => check(3, "b")) + " | " + attempt(() => check("3", "c")) + " | " + attempt(() => check({ valueOf() { trace.push("valueOf"); return 9; } }, "d")));
  log(trace.join(","));
  trace.length = 0;
  const order = [];
  const arg = (v, name) => { order.push(name); return v; };
  log(attempt(() => check(arg(5, "first"), arg("e", "second"))) + " " + order.join(","));
  log(attempt(() => deep(3)) + " " + trace.join(","));
  trace.length = 0;
  log(attempt(() => deep("2")) + " " + trace.join(","));
}
