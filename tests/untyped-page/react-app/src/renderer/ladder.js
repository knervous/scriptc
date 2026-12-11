// The React-DOM ladder's harness: each rung is a small React app that runs to its end before the next one starts, and
// prints what the DOM and its effects show. A rung that throws prints what it threw and the ladder goes on.
const rungs = [];
export function rung(name, run) { rungs.push([name, run]); }
/** A fresh container in the page's body. */
export function mount() { const host = document.createElement("div"); document.body.append(host); return host; }
/** Waits until `ready()` holds (React commits from a scheduler task), or prints that it never did, after 3 seconds. */
export async function settle(ready, what) {
  for (let i = 0; i < 300; i++) {
    if (ready()) return true;
    await new Promise((done) => setTimeout(done, 10));
  }
  console.log(`  timed out waiting for ${what}`);
  return false;
}
/** A turn of the event loop: a timer after every task React has queued so far. */
export const turn = () => new Promise((done) => setTimeout(done, 20));
export async function climb() {
  for (const [name, run] of rungs) {
    console.log(`# ${name}`);
    try { await run(); } catch (error) { console.log(`  threw ${error?.name}: ${error?.message}`); }
  }
}
