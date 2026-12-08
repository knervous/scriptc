// @native-any
// offsetParent, offsetLeft/offsetTop and compareDocumentPosition from untyped JavaScript (lib/layout-offsets.js) on a
// laid-out page: a relatively positioned root, an absolute child, a static grandchild, a display:none element, a fixed
// element, body and the root element; positions among siblings, ancestors, descendants and a detached node.
import { offsets, position } from "./lib/layout-offsets.js";

const el = (tag: string, id: string, css: string, parent: HTMLElement): HTMLElement => {
  const e = document.createElement(tag);
  e.id = id;
  e.style.cssText = css;
  parent.appendChild(e);
  return e;
};
document.body.style.margin = "0";
const root = el("div", "root", "position:relative;left:10px;top:12px;width:300px;height:200px", document.body);
const child = el("section", "child", "position:absolute;left:20px;top:24px;width:110px;height:90px", root);
const grand = el("div", "grand", "width:40px;height:30px;margin-left:6px;margin-top:4px", child);
const hidden = el("div", "hidden", "display:none", root);
const fixed = el("div", "fixed", "position:fixed;left:5px;top:7px;width:10px;height:10px", root);
const detached = document.createElement("div");
detached.id = "detached";
requestAnimationFrame(() => {
  for (const e of [root, child, grand, hidden, fixed, document.body, document.documentElement]) console.log(offsets(e));
  console.log(position(root, child));
  console.log(position(child, root));
  console.log(position(child, hidden));
  console.log(position(hidden, child));
  console.log(position(child, child));
  console.log(position(root, detached));
  window.close();
});
