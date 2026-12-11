// @known-defect(engine): engine dyn refuses an untyped `Promise.resolve()` (a Promise<any> it cannot compile)
// @known-defect-expect: run: exit:1 Promise<any>
// queueMicrotask and promise reactions share one first-in, first-out queue in untyped code: callbacks run in the order
// they were queued, whether the code calls the bare name, globalThis's member or a stored reference, before any timer.
import { run } from "./js-queue-microtask-order-helper.js";
run((order: string) => console.log(order));
