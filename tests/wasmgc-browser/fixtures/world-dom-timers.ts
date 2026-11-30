// @world: dom-only
// Timers in a browser project (DOM library only): setTimeout and setInterval are the page's, whose handles are
// numbers. Callbacks run in order with their extra arguments, a cleared one never; clearing undefined or a stale handle
// does nothing; handles compare and are stored as numbers.
const order: string[] = [];
const cleared = setTimeout(() => order.push("cleared"), 1);
clearTimeout(cleared);
setTimeout((a: string, b: number) => order.push(`args:${a}${b}`), 1, "x", 2);
const first = setTimeout(() => {
  order.push("first");
  clearTimeout(handles.has(later) ? later : 0);
  clearTimeout(cleared);
  clearTimeout(undefined);
}, 1);
const later = setTimeout(() => order.push("never"), 1);
let ticks = 0;
const every = setInterval((step: number) => {
  ticks += step;
  order.push(`i${ticks}`);
  if (ticks === 2) {
    clearInterval(every);
    clearTimeout(first);
    setTimeout(() => console.log(order.join(" "), ticks), 1);
  }
}, 1, 1);
const handles = new Map<number, string>([[first, "first"], [every, "every"], [later, "later"]]);
console.log(typeof first, typeof every, Number.isInteger(first) && first > 0, first !== every, every !== cleared, handles.get(first), handles.size);
