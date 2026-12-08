// @ts-nocheck
// A worker in a thread of its own. Messages are class instances: the other side gets a plain object with their own fields.
class Request { constructor(id, ...args) { this.id = id; this.args = args; this.none = undefined; } get size() { return this.args.length; } method() {} }
class Point { constructor(x, y) { this.x = x; this.y = y; this.inner = y ? new Point(y, 0) : null; } }
const answers = [], worker = new Worker(new URL("../echo-worker.js", import.meta.url), { type: "module", name: "echo" });
worker.onmessage = (e) => answers.push(JSON.stringify(e.data) + (e.data.id ? ` ${e.data.constructor.name} ${"size" in e.data}` : ""));
worker.postMessage("start");
worker.postMessage(new Request(1, "sum", [1, 2, 3.5]));
worker.postMessage(new Request(2, "keys", new Point(1, 2)));
worker.postMessage(new Request(3, "fail"));
try { worker.postMessage(new Request(4, () => 1)); } catch (e) { answers.push(`${e.name} ${e instanceof Error}`); }
const done = (tries) => { if (tries > 0 && answers.length < 5) { setTimeout(done, 50, tries - 1); return; } for (const a of answers) console.log("worker", a); worker.terminate(); };
setTimeout(done, 450, 100);
console.log("worker kind", worker instanceof Worker, new Point(1, 2) instanceof Worker, typeof Worker, Worker.name);
