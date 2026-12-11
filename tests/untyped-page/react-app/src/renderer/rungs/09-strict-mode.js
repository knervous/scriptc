// StrictMode around a component with effects and state (a production build: no doubled effects or renders).
import { createElement as h, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle, turn } from "../ladder.js";
const seen = [];
function Probe() {
  const [n] = useState(() => { seen.push("init"); return 1; });
  seen.push("render");
  useEffect(() => { seen.push("effect"); return () => seen.push("cleanup"); }, []);
  return h("i", null, n);
}
rung("StrictMode", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(StrictMode, null, h(Probe)));
  await settle(() => seen.includes("effect"), "the effect");
  await turn();
  console.log("  mount:", seen.splice(0).join(", "), host.innerHTML);
  root.unmount();
  console.log("  unmount:", seen.splice(0).join(", "));
});
