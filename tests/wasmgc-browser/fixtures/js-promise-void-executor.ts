// @native-only: engine dyn keeps a JavaScript Promise<void> construction refused (SC2009)
// A JavaScript `new Promise(function (resolve, reject) {...})` whose JSDoc names Promise<void>, and an untyped one: the
// executor's resolve and reject are dynamic one-argument functions, and the settled value is undefined or the value.
import { probeAsync, settled } from "./js-promise-void-executor-helper.js";
async function main(): Promise<void> {
  const done = await probeAsync(3, false);
  console.log("resolved", done);
  try { await probeAsync(1, true); } catch (e) { console.log("rejected", e); }
  console.log("value", await settled());
}
void main();
