// Untyped half of js-queue-microtask-order: queueMicrotask reached three ways, between promise reactions and awaits.
export function run(done) {
  const order = [];
  const note = (what) => () => order.push(what);
  setTimeout(note("timeout"), 0);
  queueMicrotask(note("task 1"));
  Promise.resolve().then(note("then 1"));
  queueMicrotask(note("task 2"));
  new Promise((resolve) => resolve()).then(note("then 2"));
  (async () => { order.push("async body"); await null; order.push("after await"); })();
  globalThis.queueMicrotask(note("task 3"));
  const later = queueMicrotask;
  later(() => {
    order.push("task 4");
    Promise.resolve().then(note("then inside task 4"));
    queueMicrotask(note("task inside task 4"));
  });
  Promise.resolve().then(() => {
    order.push("then 3");
    queueMicrotask(note("task inside then 3"));
    Promise.resolve().then(note("then inside then 3"));
  });
  setTimeout(() => done(order.join(", ")), 0);
}
