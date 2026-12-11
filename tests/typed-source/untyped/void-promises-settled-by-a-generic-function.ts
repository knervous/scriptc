// VS Code's `Promises.settled<T>` (base/common/async.ts) with a void T: its `Promise.all` over `Promise<T | undefined>` entries is a
// `Promise<(Awaited<T> | undefined)[]>`, whose combined array maps to the checked-dynamic value; the array of undefined it reads is
// returned as the `T[]`. (AsyncDataTree awaits it for every refresh: `Promises.settled(children.map((child) => this.refresh(child)))`.)
export {};
async function settled<T>(promises: Promise<T>[]): Promise<T[]> {
  let firstError: Error | undefined = undefined;
  const result = await Promise.all(promises.map((promise) => promise.then((value) => value, (error) => {
    if (!firstError) firstError = error;
    return undefined;
  })));
  if (typeof firstError !== "undefined") throw firstError;
  return result as unknown as T[];
}
const log: string[] = [];
(async () => {
  try { log.push("num " + (await settled([1, 2].map(async (x) => x * 2))).join("+")); } catch (e) { log.push("num FAILED " + (e as Error).message); }
  try { log.push("void " + (await settled([1, 2].map(async (x) => { log.push("each " + x); }))).length); } catch (e) { log.push("void FAILED " + (e as Error).message); }
  try { await settled([1].map(async () => { })); log.push("void awaited"); } catch (e) { log.push("void2 FAILED " + (e as Error).message); }
  console.log(log.join("\n"));
})();
