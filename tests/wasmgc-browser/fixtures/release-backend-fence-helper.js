// An await in a while header: the WasmGC backend cannot hoist it, so a dev build compiles the function as a runtime
// fence (it throws if called). Nothing here calls it.
/** @param {Promise<number>} limit */
export async function countTo(limit) {
  let n = 0;
  while (n < (await limit)) n++;
  return n;
}
export const ready = "helper loaded";
