// The mouse's :hover through a drawable element's geometry (drawable-hover-nested.ts): #nested, in a wrapper div in a
// content="drawable" canvas, is drawn 200px right and 40px down; the injected mouse move lands on what was drawn, and
// #nested:hover widens it from 80px to 120px.
export function run(log, done) {
  document.body.style.margin = "0";
  const style = document.createElement("style");
  style.textContent = "#nested { width: 80px; height: 40px; background: rgb(200,30,30); } #nested:hover { width: 120px; }";
  document.head.appendChild(style);
  const canvas = document.createElement("canvas");
  canvas.setAttribute("content", "drawable");
  canvas.style.cssText = "display:block;position:absolute;left:0;top:0;width:400px;height:300px";
  canvas.width = 400;
  canvas.height = 300;
  const wrap = document.createElement("div");
  const nested = document.createElement("div");
  nested.id = "nested";
  nested.setAttribute("drawable", "");
  wrap.appendChild(nested);
  canvas.appendChild(wrap);
  document.body.appendChild(canvas);
  let frames = 0;
  const tick = () => {
    frames++;
    if (frames === 2) canvas.updateElementGeometry(nested, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 200, 40]) });
    if (frames === 45) {
      log(`nested width ${getComputedStyle(nested).width}`);
      done();
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
