// The page's MessageChannel, which React's scheduler runs its work through: a message posted on one port reaches the
// other port's onmessage, and a listener after start(). (Whether a timer set before them runs first is the browser's
// choice between task sources, so none is printed.)
import { rung } from "../ladder.js";
rung("a MessageChannel message", async () => {
  const seen = [];
  const first = new MessageChannel();
  first.port1.onmessage = (event) => seen.push(`onmessage ${event.data}`);
  first.port2.postMessage("one");
  const second = new MessageChannel();
  second.port1.addEventListener("message", (event) => seen.push(`listener ${event.data}`));
  second.port1.start();
  second.port2.postMessage("two");
  await new Promise((done) => setTimeout(done, 100));
  console.log("  seen:", seen.join(", ") || "nothing");
});
