// useEffect and useLayoutEffect: their order against the render, a dependency change (cleanup, then the effect again),
// and the cleanups at unmount.
import { createElement as h, useEffect, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle, turn } from "../ladder.js";
const seen = [];
function Child({ n }) {
  seen.push(`render ${n}`);
  useLayoutEffect(() => { seen.push(`layout ${n}`); return () => seen.push(`layout cleanup ${n}`); }, [n]);
  useEffect(() => { seen.push(`effect ${n}`); return () => seen.push(`effect cleanup ${n}`); }, [n]);
  useEffect(() => { seen.push("mounted once"); return () => seen.push("unmounted once"); }, []);
  return h("p", null, `n=${n}`);
}
function Parent() {
  const [n, setN] = useState(1);
  useEffect(() => { seen.push("parent effect"); }, []);
  return h("div", null, h(Child, { n }), h("button", { onClick: () => setN(n + 1) }, "next"));
}
rung("useEffect and useLayoutEffect", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(Parent));
  await settle(() => seen.includes("parent effect"), "the effects");
  console.log("  mount:", seen.splice(0).join(", "));
  host.querySelector("button").click();
  await settle(() => seen.includes("effect 2"), "the effects of the update");
  await turn();
  console.log("  update:", seen.splice(0).join(", "));
  root.unmount();
  await turn();
  console.log("  unmount:", seen.splice(0).join(", "));
});
