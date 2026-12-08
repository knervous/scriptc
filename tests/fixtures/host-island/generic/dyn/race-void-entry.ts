// Promise.race over a Promise<void> and a Promise<unknown> from untyped JavaScript (lib/race-settling.js): the void
// entry fulfils the race with undefined, the other entry's rejection rejects it, and a value entry that settles first
// wins.
import { admit, valueRace } from "./lib/race-settling.js";

console.log(await admit(false));
try {
  console.log(await admit(true));
} catch (e) {
  console.log("rejected", (e as Error).message);
}
console.log("value", await valueRace());
