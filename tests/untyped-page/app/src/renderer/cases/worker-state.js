// @ts-nocheck
// Threads that run the same worker, some at once and some after others have ended: module variables, function properties, static members
// and a regular expression's position belong to one thread each. The page's own variables stay out of it.
let count = 100, text = "page";
function later() { later.calls = (later.calls ?? 0) + 1; return later.calls; }
class Counter { static made = 40; }
later();
const start = (name, rounds, each) => new Promise((done) => {
  const worker = new Worker(new URL("../state-worker.js", import.meta.url), { type: "module", name }), got = [];
  worker.onmessage = (e) => { got.push(JSON.stringify(e.data)); if (got.length === rounds) { worker.terminate(); done(got); } };
  for (let i = 0; i < rounds; i++) worker.postMessage({ name, steps: each + i });
});
(async () => {
  const lines = [];
  for (let round = 0; round < 3; round++) lines.push(...(await Promise.all(["a", "b", "c", "d"].map((name, i) => start(name + round, 2, i)))).flat());
  globalThis.workerStates = [...lines, JSON.stringify([count, text, later(), Counter.made, Object.keys(later)])];
})();
const done = (tries) => { const lines = globalThis.workerStates; if (!lines && tries > 0) { setTimeout(done, 50, tries - 1); return; } for (const l of lines ?? ["no answer"]) console.log("worker state", l); };
setTimeout(done, 500, 100);
