// Module state: each worker counts the messages it received and sums them.
let count = 0;
let total = 0;
self.onmessage = (event: MessageEvent) => {
  count++;
  total += event.data as number;
  self.postMessage({ count, total });
};
