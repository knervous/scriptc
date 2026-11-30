// @world: dom-only
// queueMicrotask in a browser project (DOM library only): the page queues the callbacks, in the same order.
const order: string[] = [];
queueMicrotask(() => {
  order.push("a");
  queueMicrotask(() => { order.push("c"); console.log(order.join(" ")); });
});
queueMicrotask(() => order.push("b"));
console.log("sync", order.length);
