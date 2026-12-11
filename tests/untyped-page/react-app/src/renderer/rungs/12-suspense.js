// Suspense: lazy, use() on a promise, the fallback first and the content after.
import { createElement as h, lazy, Suspense, use } from "react";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
let resolve;
const data = new Promise((done) => { resolve = done; });
const Reader = () => h("span", { id: "data" }, use(data));
const Late = lazy(() => Promise.resolve({ default: () => h("em", { id: "late" }, "lazy loaded") }));
rung("Suspense, lazy and use", async () => {
  const host = mount(), root = createRoot(host);
  root.render(h(Suspense, { fallback: h("b", null, "loading") }, h(Reader), h(Late)));
  await settle(() => host.textContent.length > 0, "the fallback");
  console.log(" ", host.innerHTML);
  resolve("the data");
  await settle(() => host.querySelector("#data") !== null && host.querySelector("#late") !== null, "the content");
  console.log(" ", host.innerHTML);
  root.unmount();
});
