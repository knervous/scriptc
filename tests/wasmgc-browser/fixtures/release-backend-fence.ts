// @release-refuses: await in a while header
// A fence the backend emits (not the frontend's): the call is reachable but never taken, so the dev build runs and
// matches Node, and a release build refuses the fenced function as it refuses a frontend fence.
import { countTo, ready } from "./release-backend-fence-helper.js";
console.log(ready);
if (Math.random() > 2) countTo(Promise.resolve(1)).then((n) => console.log(n));
console.log("done");
