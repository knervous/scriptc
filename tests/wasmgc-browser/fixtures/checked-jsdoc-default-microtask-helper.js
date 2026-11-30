/**
 * @param {number} n
 * @param {boolean} [flag]
 */
function scale(n, flag) { return flag ? n * 2 : n; }

export function run(log) {
  const results = [];
  // A JSDoc-typed function called from a scheduled task with values its JSDoc does not describe: when the call throws
  // where JavaScript does not, the task dies and whatever awaits its work never settles (a page benchmark hangs).
  queueMicrotask(() => { results.push(scale(1, { deep: true })); results.push(scale(2, "yes")); results.push(scale(3)); });
  Promise.resolve().then(() => Promise.resolve()).then(() => log("settled " + results.join(",")));
}
