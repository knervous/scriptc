// A keyed list: insert at the front, remove from the middle, reverse. The items React keeps are the same DOM nodes.
import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
let setItems;
function List() {
  const [items, set] = useState(["a", "b", "c"]);
  setItems = set;
  return h("ul", null, items.map((item) => h("li", { key: item, id: `li-${item}` }, item)));
}
rung("a keyed list", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(List));
  await settle(() => host.querySelectorAll("li").length === 3, "the first commit");
  const c = host.querySelector("#li-c"), text = () => [...host.querySelectorAll("li")].map((li) => li.textContent).join("");
  setItems((items) => ["d", ...items]);
  await settle(() => text() === "dabc", "the insert");
  console.log(" ", text(), host.innerHTML);
  setItems((items) => items.filter((item) => item !== "b"));
  await settle(() => text() === "dac", "the removal");
  console.log(" ", text(), "c kept:", host.querySelector("#li-c") === c);
  setItems((items) => [...items].reverse());
  await settle(() => text() === "cad", "the reverse");
  console.log(" ", text(), "c kept:", host.querySelector("#li-c") === c, "first:", host.querySelector("ul").firstChild === c);
  root.unmount();
});
