// @ts-nocheck
// Two workers that import one module, on threads of their own, some at once: the module's variables, its class's statics
// and the prototype it changes belong to one thread each, as they would in two programs. The page never imports it.
const start = (side, steps) => new Promise((done) => {
  const worker = side === "left" ? new Worker(new URL("../left-worker.js", import.meta.url), { type: "module" })
    : new Worker(new URL("../right-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = (e) => { worker.terminate(); done(JSON.stringify(e.data)); };
  worker.postMessage(steps);
});
(async () => {
  const lines = [];
  for (let round = 0; round < 2; round++) lines.push(...(await Promise.all([start("left", 2), start("right", 3), start("left", 1)])));
  globalThis.sharedModuleStates = lines;
})();
const done = (tries) => { const lines = globalThis.sharedModuleStates; if (!lines && tries > 0) { setTimeout(done, 50, tries - 1); return; } for (const l of lines ?? ["no answer"]) console.log("shared module", l); };
setTimeout(done, 500, 100);
