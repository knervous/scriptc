// Each task's microtasks run before the next task: of two timers due at once, and two messages on a channel, each
// one's promise reactions and queueMicrotask callbacks run before the next timer or message. An event dispatched from
// running code runs its listeners at once, and their microtasks wait until that code is done.
const order = [];
// The page's own timers (window's setTimeout), which the host runs; Node has no window.
const pageTimeout = typeof window === "undefined" ? setTimeout : window.setTimeout;
pageTimeout(() => {
  order.push("timer 1");
  Promise.resolve().then(() => order.push("timer 1 then"));
  queueMicrotask(() => order.push("timer 1 task"));
}, 0);
pageTimeout(() => {
  order.push("timer 2");
  queueMicrotask(() => order.push("timer 2 task"));
}, 0);
const { port1, port2 } = new MessageChannel();
port2.onmessage = (event) => {
  order.push("message " + event.data);
  Promise.resolve().then(() => order.push("message " + event.data + " then"));
};
// (Posted once the timers have run: a page and Node order a message against a timer differently.)
setTimeout(() => {
  port1.postMessage(1);
  port1.postMessage(2);
}, 5);
const target = new EventTarget();
target.addEventListener("ping", () => { order.push("listener 1"); queueMicrotask(() => order.push("listener 1 task")); });
target.addEventListener("ping", () => { order.push("listener 2"); queueMicrotask(() => order.push("listener 2 task")); });
setTimeout(() => {
  target.dispatchEvent(new Event("ping"));
  order.push("after dispatch");
}, 15);
setTimeout(() => {
  console.log(order.join("\n"));
  port1.close();
}, 40);
