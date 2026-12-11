// Refs: an object ref, a callback ref (called with null at unmount), a ref as a function component's prop with
// useImperativeHandle, and focus through a ref.
import { createElement as h, useImperativeHandle, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
const calls = [];
function Field({ ref }) {
  const input = useRef(null);
  useImperativeHandle(ref, () => ({ focus: () => input.current.focus(), name: "field handle" }), []);
  return h("input", { id: "field", ref: input });
}
let api = {};
function App() {
  const box = useRef(null), handle = useRef(null), [shown, setShown] = useState(true);
  api = { box, handle, hide: () => setShown(false) };
  return h("div", { ref: box, id: "box" }, h(Field, { ref: handle }),
    shown ? h("span", { ref: (node) => calls.push(node ? `attach ${node.tagName}` : "detach") }, "x") : null);
}
rung("refs", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(App));
  await settle(() => api.box?.current != null, "the first commit");
  console.log("  box:", api.box.current.id, "handle:", api.handle.current.name, "calls:", calls.join(", "));
  api.handle.current.focus();
  console.log("  focused:", document.activeElement?.id);
  api.hide();
  await settle(() => calls.includes("detach"), "the callback ref's null");
  console.log("  calls:", calls.join(", "));
  root.unmount();
  console.log("  after unmount:", api.box.current);
});
