// @ts-nocheck
// worker-lifetime.js's worker: it answers a while after the message, then ends itself.
globalThis.onmessage = (e) => setTimeout(() => { globalThis.postMessage(`${e.data} pong`); globalThis.close(); }, 150);
