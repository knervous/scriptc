// A sync probe polled until it settles: a JSDoc `Promise<void>`, a `function` executor, resolve() and reject() bare.
/**
 * @param {number} ticks polls before the probe settles
 * @param {boolean} fail whether it fails
 * @return {Promise<void>} resolves when the probe completes
 */
export function probeAsync(ticks, fail) {
  return new Promise(function (resolve, reject) {
    function probe() {
      if (ticks-- > 0) queueMicrotask(probe);
      else if (fail) reject();
      else resolve();
    }
    queueMicrotask(probe);
  });
}
export function untyped(value) {
  return new Promise(function (resolve) { queueMicrotask(() => resolve(value)); });
}
export async function settled() { const v = await untyped(7); return `${v} ${typeof v}`; }
