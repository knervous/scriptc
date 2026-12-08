// HTML-in-Canvas from untyped JavaScript (drawable-canvas.ts): the canvas methods and reflections, a child laid out
// inside a drawable canvas (the canvas its containing block), its default image size, its canvas geometry, and the
// paint event a requestPaint brings.
export function surface(canvas) {
  const methods = ["requestPaint", "getElementImageDefaultSize", "updateElementGeometry", "clearElementGeometry", "getElementTransform"];
  const lines = [`methods ${methods.map((m) => typeof canvas[m]).join(" ")}`, `in ${"content" in canvas}`];
  canvas.content = "drawable";
  lines.push(`content ${canvas.content} ${canvas.getAttribute("content")}`);
  const before = canvas.layoutSubtree;
  canvas.layoutSubtree = true;
  lines.push(`layoutSubtree ${before} ${canvas.hasAttribute("layoutsubtree")}`);
  return lines;
}

export function geometry(canvas, child) {
  const r = child.getBoundingClientRect();
  const size = canvas.getElementImageDefaultSize(child);
  canvas.updateElementGeometry(child, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 5, 6]) });
  const t = canvas.getElementTransform(child);
  const cleared = canvas.clearElementGeometry(child);
  return [
    `child ${r.width}x${r.height} at ${r.x},${r.y} offset ${child.offsetWidth}x${child.offsetHeight}`,
    `size ${size.width / devicePixelRatio} ${size.height / devicePixelRatio}`,
    `transform ${t} ${t instanceof DOMMatrix}`,
    `clear ${cleared}`,
  ];
}

export function paint(canvas) {
  canvas.requestPaint();
}

export function painted(event) {
  const changed = event.changedElements;
  return `paint ${event.type} ${Array.isArray(changed)} ${Array.isArray(changed) ? changed.length : -1} trusted ${event.isTrusted}`;
}
