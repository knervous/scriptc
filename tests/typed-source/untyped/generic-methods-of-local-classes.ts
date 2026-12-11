// A promise that can be cancelled: a class made inside a generic function, whose methods have type parameters of their own.
interface Cancelable<T> extends Promise<T> { cancel(): void }
interface Token { cancelled: boolean }
function cancelable<T>(callback: (token: Token) => Promise<T>): Cancelable<T> {
  const token: Token = { cancelled: false };
  const running = callback(token);
  const promise = new Promise<T>((resolve, reject) => {
    running.then((value) => { if (token.cancelled) reject(new Error("cancelled")); else resolve(value); }, (err) => reject(err));
  });
  return new class {
    cancel() { token.cancelled = true; }
    then<A = T, B = never>(resolve?: ((value: T) => A | Promise<A>) | undefined | null, reject?: ((reason: unknown) => B | Promise<B>) | undefined | null): Promise<A | B> {
      return promise.then(resolve, reject);
    }
    catch<B = never>(reject?: ((reason: unknown) => B | Promise<B>) | undefined | null): Promise<T | B> { return this.then(undefined, reject); }
    finally(after?: (() => void) | undefined | null): Promise<T> { return promise.finally(after); }
  } as Cancelable<T>;
}
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
async function main(): Promise<void> {
  const one = cancelable<number>(async () => { await wait(1); return 7; });
  console.log(await one, await one.then((n) => `got ${n}`));
  const two = cancelable<string>(async (token) => { await wait(1); return token.cancelled ? "late" : "done"; });
  two.cancel();
  console.log(await two.then((s) => s, (e: Error) => e.message), await two.catch(() => "caught"));
  const three = cancelable<void>(async () => { throw new Error("failed"); });
  try { await three.finally(() => console.log("finally")); } catch (e) { console.log((e as Error).message); }
  let held: Cancelable<{ n: number }> | null = cancelable(async (token) => ({ n: token.cancelled ? 0 : 1 }));
  const record = await held;
  console.log(record.n, held !== null);
  held = null;
}
main().then(() => console.log("end"));
