// Preload of both runs of a domain program (domain-gate.mjs, domain-plan.mjs): the page's barrier between cases.
//
// __gateSettle() resolves once the case that just ran has nothing left to do: its microtasks have run (the barrier
// starts on a timer, after them), none of its timers or immediates is pending, and no one-shot request it started is
// in flight (a crypto job such as crypto.subtle.digest, an fs promise, a DNS lookup: Node lists none of these as an
// active resource, so the barrier counts them through async_hooks). The Node run and the compiled run load the same
// barrier, so a case's asynchronous output lands in its own frame in both. A case that keeps a timer alive (an
// interval it never clears) is waited for at most 2,000 turns, as run-wasm.mjs waits for a fixture alone, and then
// reported in its frame, so it is judged alone.
import { createHook } from "node:async_hooks";

const requests = new Set();
// Requests end (and are destroyed) when their work is done; an HTTP client request lives as long as its object.
const isRequest = (type) => /REQ|^QUERYWRAP$/.test(type) && type !== "HTTPCLIENTREQUEST";
createHook({ init(id, type) { if (isRequest(type)) requests.add(id); }, destroy(id) { requests.delete(id); } }).enable();
const pending = () => requests.size + process.getActiveResourcesInfo().filter((r) => r === "Timeout" || r === "Immediate").length;
globalThis.__gateSettle = () => new Promise((resolve) => {
  let turns = 0;
  const step = () => {
    // Node still lists the barrier's own timer while its callback runs: one pending resource is this step.
    if (pending() <= 1) return resolve();
    if (++turns >= 2000) { console.log("\u001e@@gate-unsettled@@"); return resolve(); }
    setTimeout(step, 1);
  };
  setTimeout(step, 0);
});
