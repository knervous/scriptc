// @native-only: a page-backed record crosses to the page as its page object only under the native object model
// A page object typed by the program's own interface is one object: it goes back to the page as itself, and meeting it
// again (an event's target, a second read) answers the same value, so `===`, Map keys and `includes` agree. The native
// page keeps one record for each page object (scr_host_island.c); WasmGC makes a new record at each crossing, which
// goes back to the page as the same object but is not `===` the first.
// @known-defect(native, native-any): a page object converted twice is two records on WasmGC
// @known-defect-expect: stdout: abort false false undefined
interface Signal {
  addEventListener(type: string, heard: (e: Heard) => void): void;
  throwIfAborted(): void;
}
interface Heard {
  readonly type: string;
  readonly target: Signal | null;
}
const first = new AbortController(), second = new AbortController();
const a = first.signal as unknown as Signal;
const b = second.signal as unknown as Signal;
const names = new Map<Signal, string>([[a, "a"], [b, "b"]]);
const heard = (e: Heard): void => console.log(e.type, e.target === a, e.target === b, e.target ? names.get(e.target) : "none");
a.addEventListener("abort", heard);
b.addEventListener("abort", heard);
first.abort();
second.abort();
const again = first.signal as unknown as Signal;
console.log(again === a, again === b, [b, a].indexOf(again), new WeakMap<Signal, number>([[a, 7]]).get(again));
console.log((a as unknown as AbortSignal) === first.signal, (b as unknown as AbortSignal) === first.signal);
