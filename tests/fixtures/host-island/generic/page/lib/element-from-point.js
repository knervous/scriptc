// document.elementFromPoint (element-from-point.ts): a plain box, a drawable canvas whose child the page drew elsewhere
// than its layout (the hit follows the drawing, through updateElementGeometry), the same child clipped, a point outside
// the viewport (null) and one over nothing (the root element).
export function scene() {
  document.body.style.margin = "0";
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:10px;top:10px;width:100px;height:50px;background:red";
  document.body.appendChild(box);

  const canvas = document.createElement("canvas");
  canvas.id = "canvas";
  canvas.width = 200;
  canvas.height = 100;
  canvas.style.cssText = "position:absolute;left:200px;top:0;width:200px;height:100px";
  canvas.layoutSubtree = true;
  document.body.appendChild(canvas);
  const child = document.createElement("div");
  child.id = "child";
  child.style.cssText = "position:absolute;left:0;top:0;width:40px;height:30px";
  const inner = document.createElement("span");
  inner.id = "inner";
  inner.style.cssText = "display:block;width:40px;height:30px";
  child.appendChild(inner);
  canvas.appendChild(child);
  return { canvas, child };
}

function name(el) {
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

export function probe(canvas, child) {
  const lines = [`viewport ${innerWidth >= 420 && innerHeight >= 120}`];
  lines.push(`box ${name(document.elementFromPoint(20, 20))}`);
  // Drawn 50px right and 20px down of its layout box: the layout position no longer hits it, the drawn one does.
  canvas.updateElementGeometry(child, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 50, 20]) });
  lines.push(`layout ${name(document.elementFromPoint(205, 5))}`);
  lines.push(`drawn ${name(document.elementFromPoint(260, 30))}`);
  // Clipped to its left 20px (in its own px): the drawn point 30px in is outside the clip.
  canvas.updateElementGeometry(child, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 50, 20]), canvasClip: { x: 0, y: 0, width: 20, height: 30 } });
  lines.push(`clipped ${name(document.elementFromPoint(280, 30))} ${name(document.elementFromPoint(260, 30))}`);
  lines.push(`outside ${name(document.elementFromPoint(-5, 10))}`);
  lines.push(`background ${name(document.elementFromPoint(150, 110))}`);
  return lines;
}
