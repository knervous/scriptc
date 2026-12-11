// Context: a default value, nested providers, a provider's value changing, a consumer under a memoized parent.
import { createContext, createElement as h, memo, useContext, useState } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
const Theme = createContext("plain");
let still = 0, setTheme;
const Show = ({ id }) => h("span", { id }, useContext(Theme));
const Still = memo(function Still() { still++; return h(Show, { id: "deep" }); });
function App() {
  const [theme, set] = useState("dark");
  setTheme = set;
  return h("div", null, h(Show, { id: "outside" }),
    h(Theme.Provider, { value: theme }, h(Show, { id: "inside" }), h(Still), h(Theme.Provider, { value: `${theme}+` }, h(Show, { id: "nested" }))));
}
rung("context", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(App));
  await settle(() => host.querySelector("#nested") !== null, "the first commit");
  const all = () => ["outside", "inside", "deep", "nested"].map((id) => host.querySelector(`#${id}`).textContent).join(" ");
  console.log(" ", all(), "memo renders", still);
  setTheme("light");
  await settle(() => host.querySelector("#inside").textContent === "light", "the new value");
  console.log(" ", all(), "memo renders", still);
  root.unmount();
});
