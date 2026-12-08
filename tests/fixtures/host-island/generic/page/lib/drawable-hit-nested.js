// A content="drawable" canvas hit-tests through the geometry the page gave each drawable element
// (updateElementGeometry), at any depth under the canvas, as its paint event lists them at any depth
// (drawable-hit-nested.ts). #nested sits in a wrapper div; #direct is the canvas's own child. Each is drawn
// (by its geometry) 200px right and 40px or 160px down; a point inside what was drawn finds the element.
export function run(log, done) {
  document.body.style.margin = "0";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("content", "drawable");
  canvas.style.cssText = "display:block;position:absolute;left:0;top:0;width:400px;height:300px";
  canvas.width = 400;
  canvas.height = 300;
  const box = (id, color) => {
    const el = document.createElement("div");
    el.id = id;
    el.setAttribute("drawable", "");
    el.style.cssText = `width:80px;height:40px;background:${color}`;
    return el;
  };
  const wrap = document.createElement("div");
  wrap.id = "wrap";
  const nested = box("nested", "rgb(200,30,30)");
  wrap.appendChild(nested);
  const direct = box("direct", "rgb(30,30,200)");
  canvas.appendChild(wrap);
  canvas.appendChild(direct);
  document.body.appendChild(canvas);
  const name = (n) => (n ? (n.id ? `${n.tagName}#${n.id}` : n.tagName) : "null");
  requestAnimationFrame(() => {
    canvas.updateElementGeometry(nested, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 200, 40]) });
    canvas.updateElementGeometry(direct, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 200, 160]) });
    requestAnimationFrame(() => {
      log(`nested ${name(document.elementFromPoint(220, 60))}`);
      log(`direct ${name(document.elementFromPoint(220, 180))}`);
      done();
    });
  });
}
