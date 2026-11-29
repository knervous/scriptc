// A call spread over a compiled array while Array.prototype[Symbol.iterator] yields elements last to first.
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
export function spreadInto(list) { const join3 = (x, y, z) => `${x}${y}${z}`; return join3(...list); }
