// The automatic JSX runtime's calls (what a JSX file compiles to), fragments, useReducer, and a component returning text
// and null.
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { useReducer } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
let dispatch;
function Todos() {
  const [state, send] = useReducer((s, a) => a.type === "add" ? { items: [...s.items, a.text], next: s.next + 1 } : a.type === "toggle" ? { ...s, done: s.done ^ (1 << a.at) } : s, { items: ["write"], next: 1, done: 0 });
  dispatch = send;
  return jsxs(Fragment, { children: [jsx("h2", { children: `${state.items.length} to do` }), jsx("ol", { children: state.items.map((text, i) => jsx("li", { className: state.done & (1 << i) ? "done" : undefined, children: text }, i)) }), null, "tail"] });
}
rung("the JSX runtime and useReducer", async () => {
  const host = mount(), root = createRoot(host);
  root.render(jsx(Todos, {}));
  await settle(() => host.querySelector("h2") !== null, "the first commit");
  dispatch({ type: "add", text: "test" });
  dispatch({ type: "toggle", at: 0 });
  await settle(() => host.querySelectorAll("li").length === 2, "the reducer");
  console.log(" ", host.innerHTML);
  root.unmount();
});
