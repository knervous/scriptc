// The page replaces the array iteration protocol with one that yields an array's elements last to first, and
// counts how often it is opened; restore() puts the engine's own back.
const engineValues = Array.prototype[Symbol.iterator];
let opens = 0;
export function replaceWithBackwards() {
  Array.prototype[Symbol.iterator] = function () {
    opens++;
    const items = this;
    let at = items.length;
    return { next: () => (--at >= 0 ? { value: items[at], done: false } : { value: undefined, done: true }) };
  };
}
export function restore() { Array.prototype[Symbol.iterator] = engineValues; }
export function takeOpens() { const n = opens; opens = 0; return n; }
