// A portal into another container: its content lands there, and a click inside it bubbles through the React tree to the
// component that rendered the portal (not through the DOM).
import { createElement as h, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { mount, rung, settle } from "../ladder.js";
const away = document.createElement("section");
document.body.append(away);
function Owner() {
  const [clicks, setClicks] = useState(0);
  return h("div", { id: "owner", onClick: () => setClicks((n) => n + 1) }, `clicks ${clicks}`,
    createPortal(h("button", { id: "inside-portal" }, "press"), away));
}
rung("a portal", async () => {
  const host = mount(), root = createRoot(host);
  let domClicks = 0;
  host.addEventListener("click", () => domClicks++);
  root.render(h(Owner));
  await settle(() => away.querySelector("#inside-portal") !== null, "the first commit");
  console.log("  host:", host.innerHTML, "away:", away.innerHTML);
  away.querySelector("#inside-portal").click();
  await settle(() => host.textContent === "clicks 1", "the click through the portal");
  console.log("  host:", host.textContent, "DOM clicks at the host:", domClicks);
  root.unmount();
  console.log("  away after unmount:", JSON.stringify(away.innerHTML));
});
