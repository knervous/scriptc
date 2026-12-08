// @ts-nocheck
// messages.js's worker: says what it was sent, changed where a list is this side's own.
onmessage = (e) => { if (e.data.lines) e.data.lines.splice(0, 0, "first"); postMessage(e.data); };
