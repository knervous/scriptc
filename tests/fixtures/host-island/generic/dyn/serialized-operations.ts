// Untyped operations through a promise queue from JavaScript (lib/serialized-operations.js): `lifecycle.then(operation)`
// on a Promise<void> settles with the operation's value (a record, a number, a string, an adopted promise), a rejection
// reaches the caller, and the queue keeps going.
import { operations, serialize } from "./lib/serialized-operations.js";

for (const name of Object.keys(operations) as (keyof typeof operations)[]) {
  try {
    const value: any = await serialize(operations[name]);
    console.log(name, typeof value, JSON.stringify(value));
  } catch (e) {
    console.log(name, "rejected", (e as Error).message);
  }
}
