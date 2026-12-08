// offsetParent, offsetLeft/offsetTop and compareDocumentPosition read from untyped JavaScript (layout-offsets.ts).
const id = (el) => (el === null ? "null" : el === undefined ? "undefined" : el.id || el.tagName.toLowerCase());
export function offsets(el) {
  return `${id(el)}: parent ${id(el.offsetParent)} at ${el.offsetLeft},${el.offsetTop}`;
}
export function position(a, b) {
  const bits = a.compareDocumentPosition(b);
  // A disconnected pair's preceding or following bit is the implementation's choice: only its other two bits print.
  if (bits & 1) return `${id(a)} -> ${id(b)}: disconnected${bits & 32 ? " +implementation-specific" : ""}`;
  return `${id(a)} -> ${id(b)}: ${bits}`;
}
