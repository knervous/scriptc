// A page program with a dedicated worker, constructed from a URL beside the
// module: the worker squares what the page posts, the page prints each answer
// and terminates the worker after the last one.
const worker = new Worker(new URL("./square-worker.ts", import.meta.url), { type: "module" });
let answers = 0;
worker.onmessage = (event: MessageEvent) => {
  const data = event.data as { n: number; square: number };
  console.log("page got", data.n, data.square);
  answers++;
  if (answers === 3) {
    worker.terminate();
    console.log("page done");
  }
};
for (const n of [3, 7, 12]) worker.postMessage({ n });
console.log("page posted");
