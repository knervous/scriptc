// A thenable that is no compiled promise (VS Code's CancelablePromise: a class with `then`, `catch`, `finally` and `cancel`, cast to
// an interface that extends Promise), returned from an async function whose result is void (`return cancelablePromise` in
// AsyncDataTree.doRefreshSubTree): the function's promise adopts it, so a caller that awaits the function waits for its work.
export {};
interface Cancelable<T> extends Promise<T> { cancel(): void }
function cancelable<T>(callback: () => Promise<T>): Cancelable<T> {
  const promise = callback();
  return new class {
    cancel(): void { }
    then<R1 = T, R2 = never>(resolve?: ((value: T) => R1 | Promise<R1>) | null, reject?: ((reason: unknown) => R2 | Promise<R2>) | null): Promise<R1 | R2> { return promise.then(resolve, reject); }
    catch<R = never>(reject?: ((reason: unknown) => R | Promise<R>) | null): Promise<T | R> { return promise.catch(reject); }
    finally(onfinally?: (() => void) | null): Promise<T> { return promise.finally(onfinally); }
    get [Symbol.toStringTag](): string { return "Promise"; }
  } as unknown as Cancelable<T>;
}
const log: string[] = [];
const ticks = async (n: number): Promise<void> => { for (let i = 0; i < n; i++) await Promise.resolve(); };
async function refreshVoid(): Promise<void> {
  const made = cancelable(async () => { await ticks(5); log.push("void work done"); });
  return made;
}
async function refreshNumber(): Promise<number> {
  const made = cancelable(async () => { await ticks(5); log.push("number work done"); return 7; });
  return made;
}
async function outerVoid(): Promise<void> { return refreshVoid(); }
(async () => {
  await refreshVoid();
  log.push("refreshVoid resolved");
  log.push("refreshNumber " + await refreshNumber());
  await outerVoid();
  log.push("outerVoid resolved");
  console.log(log.join("\n"));
})();
