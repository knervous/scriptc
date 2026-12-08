// A timer's handle clears it, whatever the variable that keeps it is typed as.
const id = (v) => v;
const one = setTimeout(() => console.log("one ran"), 5);
clearTimeout(one);
clearTimeout(id(setTimeout(() => console.log("two ran"), 5)));
const held = (handler, store) => { const timer = setTimeout(handler, 5); return { dispose: () => { clearTimeout(timer); store?.delete(timer); } }; };
held(() => console.log("three ran"), new Set()).dispose();
let count = 0;
const every = setInterval(() => { if (++count === 2) clearInterval(every); }, 2);
class Debounce { run(f) { clearTimeout(this.timer); this.timer = setTimeout(f, 5); } }
const debounce = new Debounce();
for (const name of ["a", "b", "c"]) debounce.run(() => console.log("debounced", name));
setTimeout(() => console.log("end", count, one === undefined), 60);
// An untyped delay converts: undefined and null are no delay, text is its number.
setTimeout(() => console.log("text"), id("30")); setTimeout(() => console.log("none"), id(undefined)); setTimeout(() => console.log("null"), id(null));
