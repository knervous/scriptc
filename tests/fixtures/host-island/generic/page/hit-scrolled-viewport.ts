// @window 400x300
// document.elementFromPoint takes viewport coordinates: after the window scrolls, a point hits what is shown there, as
// a browser answers. The document's hit test reads the point as document coordinates, ignoring the window's scroll (a
// known difference, found by the compositor-layer guards: layers-fixed hit-tests before its scroll). The body is
// 2000px tall; #band is 300px down it, 100px tall; the window scrolls by 250px, so the band shows at 50..150.
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

document.body.style.cssText = "margin:0;height:2000px";
const band = document.createElement("div");
band.id = "band";
band.style.cssText = "position:absolute;left:0;top:300px;width:400px;height:100px;background:rgb(0,160,0)";
document.body.appendChild(band);
requestAnimationFrame(() => {
  window.scrollTo(0, 250);
  requestAnimationFrame(() => {
    console.log(`scrollY ${Math.round(window.scrollY)}`);
    console.log(`band ${hit(30, 100)}`);
    console.log(`above ${hit(30, 20)}`);
    window.close();
  });
});
