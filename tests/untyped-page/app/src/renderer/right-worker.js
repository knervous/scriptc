// @ts-nocheck
// shared-module-workers.js's right worker: says what the shared module held when its thread began, and after its steps.
import { calls, log, Tally, step, relabel } from "./shared-state.js";
const before = [calls, log.length, Tally.made, new Tally("first").label(), "side" in Tally.prototype];
addEventListener("message", (e) => {
  relabel("right");
  let last;
  for (let i = 0; i < e.data; i++) last = step(`r${i}`);
  postMessage({ worker: "right", before, after: [calls, log.join(), Tally.made, last.label(), Tally.prototype.side, Object.keys(Tally.prototype).join()] });
});
