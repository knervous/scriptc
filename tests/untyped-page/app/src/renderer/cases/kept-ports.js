// @ts-nocheck
// A port the program let go of still takes its partner's messages while it has a handler: HTML keeps such a port while
// its partner lives. React's scheduler keeps only `channel.port2` and sets `channel.port1.onmessage`, and its work runs
// from those messages. A BroadcastChannel with a handler stays the same way, and a message queued before its sender
// closed still arrives at a port the program let go of.
const got = [];
const send = (() => {
  const channel = new MessageChannel(), port = channel.port2;
  channel.port1.onmessage = (e) => got.push(`port ${e.data}`);
  return (v) => port.postMessage(v);
})();
send(1);
setTimeout(() => send(2), 10);
(() => {
  const listening = new BroadcastChannel("kept-ports");
  listening.onmessage = (e) => got.push(`broadcast ${e.data}`);
})();
const sender = new BroadcastChannel("kept-ports");
setTimeout(() => sender.postMessage("b"), 20);
(() => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = (e) => got.push(`queued ${e.data}`);
  port2.postMessage("q");
  port2.close();
})();
// What arrived, once all four have or after about 2 s (a busy page runs the timers late).
const done = (tries) => {
  if (tries > 0 && got.length < 4) { setTimeout(done, 20, tries - 1); return; }
  console.log("kept messages", got.sort().join(" "));
};
setTimeout(done, 120, 100);
