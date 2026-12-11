// @ts-nocheck
// A worker whose Worker object the page let go of while it listens lives on, as a port with a handler does: its answer
// reaches the handler, and the worker ends on its own. Before, a native page terminated it when it let go of the object.
(() => {
  const worker = new Worker(new URL("../late-worker.js", import.meta.url), { type: "module" });
  worker.onmessage = (e) => console.log("worker kept", e.data);
  worker.postMessage("ping");
})();
