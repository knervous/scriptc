// createRoot, a render, an update in place and an unmount.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
rung("createRoot and a div", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h("div", { id: "first", className: "box", title: "a title", style: { color: "red", marginTop: 4 } }, "hello ", h("b", null, "world"), 7));
  await settle(() => host.firstChild !== null, "the first commit");
  console.log(" ", host.innerHTML);
  const div = host.firstChild;
  root.render(h("div", { id: "first", className: "box2", "data-n": 2 }, "again"));
  await settle(() => host.textContent === "again", "the update");
  console.log(" ", host.innerHTML, "same element:", host.firstChild === div);
  root.unmount();
  console.log("  after unmount:", JSON.stringify(host.innerHTML));
});
