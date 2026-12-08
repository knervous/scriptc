// @ts-nocheck
// workers.js's worker: the handler is set through globalThis, the first message starts it, and answers are instances.
class Answer { constructor(id, value) { this.id = id; this.value = value; this.kind = "answer"; } get size() { return 1; } }
let started = false;
globalThis.onmessage = (e) => {
  if (!started) { started = true; globalThis.postMessage({ started: e.data, scope: [typeof window, typeof document, typeof process, typeof importScripts, self.constructor.name] }); return; }
  const { id, args } = e.data;
  try { globalThis.postMessage(new Answer(id, args[0] === "sum" ? args[1].reduce((a, b) => a + b, 0) : args[0] === "keys" ? Object.keys(args[1]) : args[5].none)); }
  catch (error) { globalThis.postMessage(new Answer(id, error.name)); }
};
