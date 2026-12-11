// `return new class { cancel() { ... } }` in a function, called by name in a program that replaces another class's `cancel`.
export {};
interface Cancelable<T> extends Promise<T> { cancel(): void }
function make<T>(value: T): Cancelable<T> {
  const promise = Promise.resolve(value); let state = 'live';
  return new class {
    cancel() { state = 'cancelled'; console.log(state); }
    then<A = T, B = never>(ok?: ((value: T) => A | Promise<A>) | undefined | null, no?: ((reason: unknown) => B | Promise<B>) | undefined | null): Promise<A | B> { return promise.then(ok, no); }
    catch<B = never>(no?: ((reason: unknown) => B | Promise<B>) | undefined | null): Promise<T | B> { return this.then(undefined, no); }
    finally(done?: (() => void) | undefined | null): Promise<T> { return promise.finally(done); }
  } as unknown as Cancelable<T>;
}
class Other { cancel(): void { console.log('other'); } extra?: () => void; }
let held: Cancelable<number> | null = make(4);
held.cancel(); (held as any).cancel(); held.then(v => console.log('value', v)); (new Other() as any).cancel();
const other = new Other(); other.cancel(); other.cancel = () => console.log('replaced'); other.cancel(); (other as any).cancel(); held.cancel(); held = null;
