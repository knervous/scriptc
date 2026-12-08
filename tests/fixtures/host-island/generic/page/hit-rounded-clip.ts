// @window 400x300
// A hit at a point a rounded overflow clip cuts away misses the clipped child, as a browser hit-tests it: the corner of
// a circle (overflow hidden, border-radius 50%) over its square child hits what is under the circle. The document's
// hit test clips to the rectangle only, so the corner hits the child (a known difference, found by the
// compositor-layer guards: layers-clips leaves it out). #round is a 160px circle at 30..190 x 30..190; #child fills it.
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

document.body.style.margin = "0";
const round = box(document.body, "round", "position:absolute;left:30px;top:30px;width:160px;height:160px;overflow:hidden;border-radius:80px;background:white");
box(round, "child", "position:absolute;left:0;top:0;width:160px;height:160px;background:rgb(200,30,30)");
requestAnimationFrame(() => {
  console.log(`centre ${hit(110, 110)}`);
  console.log(`corner ${hit(36, 36)}`);
  window.close();
});
