// A fake experimental canvas: the page object a DrawableCanvas stands for.
export function makeCanvas(doc, log) {
  const raw = doc.createElement("canvas");
  let paints = 0;
  raw.content = "drawable";
  raw.label = "CANVAS";
  raw.requestPaint = () => { paints++; };
  raw.paints = () => paints;
  raw.getElementImageDefaultSize = (e) => ({ width: 64, height: String(e.label).length });
  raw.clearElementGeometry = (e) => log("clear " + e.label);
  raw.getElementTransform = () => ({ isIdentity: true, toFloat64Array: () => new Float64Array([1, 0, 0, 1, 0, 0]) });
  return raw;
}
export function makeElement(doc, label) {
  const el = doc.createElement("div");
  el.label = label;
  return el;
}
