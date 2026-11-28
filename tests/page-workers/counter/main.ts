// A page program whose worker is a Vite-style `?worker` import: the default
// export is the worker's constructor. Two workers of the same module each keep
// their own module state; the second starts once the first has answered.
/// <reference path="./worker-imports.d.ts" />
import Counter from "./counter.worker.ts?worker";

const first = new Counter();
const second = new Counter();
let firstAnswers = 0;
first.onmessage = (event: MessageEvent) => {
  const data = event.data as { count: number; total: number };
  console.log("first", data.count, data.total);
  if (++firstAnswers === 2) {
    first.terminate();
    second.postMessage(100);
    second.postMessage(1);
  }
};
let secondAnswers = 0;
second.onmessage = (event: MessageEvent) => {
  const data = event.data as { count: number; total: number };
  console.log("second", data.count, data.total);
  if (++secondAnswers === 2) {
    second.terminate();
    console.log("both done");
  }
};
first.postMessage(5);
first.postMessage(6);
