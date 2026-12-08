// An element's inline style declaration, its methods read and called from untyped JavaScript (style-method-values.ts).
export function read(el) {
  return [typeof el.style.getPropertyValue, el.style.getPropertyValue("color"), JSON.stringify(el.style.getPropertyPriority("color"))].join(" ");
}
export function write(el) {
  el.style.setProperty("width", "10px");
  const removed = el.style.removeProperty("color");
  return [el.style.getPropertyValue("width"), removed, el.style.getPropertyValue("color") === ""].join(" ");
}
