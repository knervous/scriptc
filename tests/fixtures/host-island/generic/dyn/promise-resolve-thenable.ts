// A plain thenable object given to an untyped executor's resolve (lib/promise-executors.js) is adopted as a promise is:
// its `then` runs and settles the promise, fulfilled or rejected.
import { thenables } from "./lib/promise-executors.js";

for (const name of Object.keys(thenables) as (keyof typeof thenables)[]) {
  try {
    console.log(name, "fulfilled", String(await thenables[name]()));
  } catch (e) {
    console.log(name, "rejected", String(e));
  }
}
