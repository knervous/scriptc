// @ts-nocheck
// Module state of every kind, for worker-state.js: each thread that runs this starts with its own.
let count = 0, text = "", on = false, last, list = [], when = null;
const seen = new Map();
var early = typeof later;
function later() { later.calls = (later.calls ?? 0) + 1; return later.calls; }
class Counter { static made = 0; static names = []; constructor(name) { Counter.made++; Counter.names.push(name); this.name = name; } static get total() { return Counter.made * 10; } }
const any = (x) => x, pattern = /t(\d)/g;
addEventListener("message", (e) => {
  const { name, steps } = e.data;
  for (let i = 0; i < steps; i++) {
    count += 0.5; text += name; on = !on; last = { name, i, last: i ? last.i : null }; list.push(i); seen.set(name + i, last);
    later(); any(new Counter(name + i)); Counter[any("extra")] = (Counter.extra ?? 0) + 1; when ??= name;
  }
  pattern.lastIndex = 0;
  postMessage({ name, state: [count, text, on, last, list.length, seen.size, when, early, later.calls, Object.keys(later).join(), Counter.made, Counter.names.join(), Counter.total, any(Counter).extra, pattern.exec(text + "t5")?.[1]] });
});
