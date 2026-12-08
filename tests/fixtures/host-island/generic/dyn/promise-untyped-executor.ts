// `new Promise(executor)` with an untyped executor from JavaScript (lib/promise-executors.js): resolve and reject called
// at once, from a reaction, a microtask, a timer (directly and wrapped), with an error and later, an executor that
// throws, resolution with a promise, the first settle winning, and the settlers' typeof and length (a thenable:
// promise-resolve-thenable.ts).
import { forms } from "./lib/promise-executors.js";

const names = Object.keys(forms) as (keyof typeof forms)[];
for (const name of names) {
  try {
    const value: any = await forms[name]();
    console.log(name, "fulfilled", String(value));
  } catch (e) {
    console.log(name, "rejected", e instanceof Error ? `${e.name}: ${e.message}` : String(e));
  }
}
