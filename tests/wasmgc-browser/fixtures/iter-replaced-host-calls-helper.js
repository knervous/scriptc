// Page-side calls made while Array.prototype[Symbol.iterator] yields an array's elements last to first. A call's own
// argument list is not an iterable: only a spread in the call runs the protocol (once per spread).
const engineValues = Array.prototype[Symbol.iterator];
let opens = 0;
export function backwards() {
  Array.prototype[Symbol.iterator] = function () {
    opens++;
    const items = this;
    let at = items.length;
    return { next: () => (--at >= 0 ? { value: items[at], done: false } : { value: undefined, done: true }) };
  };
}
export function engineOrder() { Array.prototype[Symbol.iterator] = engineValues; }
export function opened() { const n = opens; opens = 0; return n; }
// The page calls a compiled function with three arguments.
export function callBack(fn) { return fn("a", "b", "c"); }
// One of the page's classes, which the program constructs with six arguments.
class Span { constructor(a, b, c, d, e, f) { this.text = `${a}${b}${c}${d}${e}${f}`; } }
export function spanClass() { return Span; }
// A page function and a page method the program calls with more arguments than the host's fixed-arity calls take.
export function joinMany(a, b, c, d, e, f, g, h, i) { return `${a}${b}${c}${d}${e}${f}${g}${h}${i}`; }
export const joiner = { join(a, b, c, d, e, f, g, h) { return `${a}${b}${c}${d}${e}${f}${g}${h}`; } };
// The page copies several sources onto a target.
export function merged() { return JSON.stringify(Object.assign({}, { p: 1 }, { q: 2 }, { p: 3 })); }
