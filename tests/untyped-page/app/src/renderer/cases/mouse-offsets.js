// @ts-nocheck
// A mouse event's offsetX and offsetY start at its target's padding edge.
const outer = document.createElement("div"), inner = document.createElement("div");
outer.style.cssText = "position:absolute;left:30px;top:40px;width:200px;height:100px;border:5px solid red";
inner.style.cssText = "position:absolute;left:10px;top:20px;width:50px;height:50px;border:2px solid blue";
outer.appendChild(inner);
document.body.appendChild(outer);
let seen = "";
outer.addEventListener("mousedown", (e) => { seen = [e.target === inner, e.clientX, e.clientY, e.offsetX, e.offsetY].join(" "); });
for (const target of [outer, inner]) { target.dispatchEvent(new MouseEvent("mousedown", { clientX: 60, clientY: 90, bubbles: true })); console.log(seen); }
outer.remove();
// The node constants, read off a node.
console.log(inner.ELEMENT_NODE, document.createTextNode("t").TEXT_NODE, document.DOCUMENT_NODE, inner.DOCUMENT_POSITION_FOLLOWING, inner.nodeType === inner.ELEMENT_NODE);
console.log(new MouseEvent("click").view);
