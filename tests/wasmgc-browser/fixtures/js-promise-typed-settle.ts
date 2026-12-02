// @native-only: the engine lane does not take a JavaScript class instance back here (unrelated to the promise)
// `await new Promise((resolve) => ...)` in JavaScript whose checker type is Promise<boolean>: the promise settles with
// the values its executor passes.
import { Environment } from "./js-promise-typed-settle-helper.js";
const env = new Environment();
const first = env.whenVisible(1000);
env.show();
console.log(await first, await env.whenVisible(5));
console.log(await new Environment().whenVisible(5));
