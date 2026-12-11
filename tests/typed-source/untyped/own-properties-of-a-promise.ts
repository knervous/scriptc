// A promise given an own property (VS Code's Event.toPromise: `const promise = new Promise(...) as CancelablePromise<T>;
// promise.cancel = cancelRef;`): the property is read and called through the promise, and the promise still settles.
export {};
interface Cancelable<T> extends Promise<T> { cancel(): void; readonly label?: string }
type Listener = () => void;
const listeners = new Set<Listener>();
function toPromise(): Cancelable<void> {
  let cancelRef: () => void;
  const promise = new Promise<void>((resolve) => {
    const listener = () => { listeners.delete(listener); resolve(); };
    listeners.add(listener);
    cancelRef = () => listeners.delete(listener);
  }) as Cancelable<void>;
  promise.cancel = cancelRef!;
  return promise;
}
(async () => {
  const first = toPromise(), second = toPromise();
  console.log(listeners.size, typeof first.cancel, "cancel" in first, first.label);
  second.cancel();
  console.log(listeners.size);
  for (const listener of [...listeners]) listener();
  await first;
  console.log("first settled", listeners.size, typeof second.cancel);
})();
