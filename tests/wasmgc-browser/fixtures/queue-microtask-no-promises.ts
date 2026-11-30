// queueMicrotask in a program that uses no promise: the callbacks run after the synchronous code, in order, and one
// queued from inside a microtask runs after those already queued. Before, a browser build with Node's declarations
// crashed the compiler (the job queue had no type without a promise in the program).
const order: string[] = [];
queueMicrotask(() => {
  order.push("a");
  queueMicrotask(() => { order.push("c"); console.log(order.join(" ")); });
});
queueMicrotask(() => order.push("b"));
console.log("sync", order.length);
