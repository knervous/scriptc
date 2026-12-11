// The scheduler's MessageChannel path, and transitions: a scheduled callback against a timer and a microtask,
// startTransition, useTransition's pending flag, and useDeferredValue.
import { createElement as h, startTransition, useDeferredValue, useState, useTransition } from "react";
import { createRoot } from "react-dom/client";
import { unstable_NormalPriority, unstable_scheduleCallback, unstable_UserBlockingPriority } from "scheduler";
import { mount, rung, settle, turn } from "../ladder.js";
let api = {};
function Search() {
  const [query, setQuery] = useState(""), deferred = useDeferredValue(query), [pending, start] = useTransition(), [tab, setTab] = useState("a");
  api = { setQuery, go: (t) => start(() => setTab(t)) };
  return h("div", null, h("span", { id: "q" }, `${query}|${deferred}`), h("span", { id: "tab" }, `${tab}${pending ? " (pending)" : ""}`));
}
rung("the scheduler and transitions", async () => {
  const order = [];
  unstable_scheduleCallback(unstable_NormalPriority, () => { order.push("normal"); });
  unstable_scheduleCallback(unstable_UserBlockingPriority, () => { order.push("user-blocking"); });
  setTimeout(() => order.push("timer"), 0);
  queueMicrotask(() => order.push("microtask"));
  await settle(() => order.length === 4, "the scheduled callbacks");
  // A timer and the scheduler's channel messages are separate task sources, which the browser may run in either order.
  console.log("  order:", order.filter((step) => step !== "timer").join(", "), "timer:", order.includes("timer"));
  const host = mount(), root = createRoot(host);
  root.render(h(Search));
  await settle(() => host.querySelector("#tab") !== null, "the first commit");
  startTransition(() => api.setQuery("abc"));
  await settle(() => host.querySelector("#q").textContent === "abc|abc", "the transition");
  console.log(" ", host.querySelector("#q").textContent);
  api.go("b");
  await settle(() => host.querySelector("#tab").textContent === "b", "useTransition");
  await turn();
  console.log(" ", host.querySelector("#tab").textContent);
  root.unmount();
});
