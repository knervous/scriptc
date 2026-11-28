// The worker's global scope: onmessage receives the page's messages and
// postMessage answers the page.
self.onmessage = (event: MessageEvent) => {
  const n = (event.data as { n: number }).n;
  self.postMessage({ n, square: n * n });
};
