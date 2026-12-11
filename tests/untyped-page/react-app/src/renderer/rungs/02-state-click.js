// useState and click handlers: each click a discrete event, two updates in one handler batched, an updater function.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
let renders = 0;
function Counter() {
  const [n, setN] = useState(0), [label, setLabel] = useState("count");
  renders++;
  return h("div", null,
    h("span", { id: "n" }, `${label}: ${n}`),
    h("button", { id: "one", onClick: () => setN(n + 1) }, "+1"),
    h("button", { id: "two", onClick: () => { setN((v) => v + 1); setN((v) => v + 1); setLabel("total"); } }, "+2"));
}
rung("state and clicks", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(Counter));
  await settle(() => host.querySelector("#n") !== null, "the first commit");
  const text = () => host.querySelector("#n").textContent;
  console.log(" ", text(), "renders", renders);
  host.querySelector("#one").click();
  await settle(() => text() === "count: 1", "the first click");
  console.log(" ", text(), "renders", renders);
  host.querySelector("#two").click();
  await settle(() => text() === "total: 3", "the second click");
  console.log(" ", text(), "renders", renders);
  // Two clicks before React renders again: both handlers hold the same `n`, so the count goes up by one.
  host.querySelector("#one").click();
  host.querySelector("#one").click();
  await settle(() => text() === "total: 4", "two more clicks");
  console.log(" ", text(), "renders", renders);
  root.unmount();
});
