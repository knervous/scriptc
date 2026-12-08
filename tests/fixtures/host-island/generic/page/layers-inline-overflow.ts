// @window 400x300
// Compositor-layer guard: a promoted element's inline content reaching past its box. #box (will-change: transform, a
// transform) is 40px wide with `white-space: nowrap`; its span (black text on a black background) runs fourteen M's far
// past the box's right edge, as a browser draws it (overflow visible). A layer's texture cut to the box and its
// elements' rects, without the ink of the inline content beyond them, leaves that part out. The page is
// rgb(230,230,230); the span shows at about 40..280 x 40..70.
//
// @pixel 60,55 0,0,0,255 the span inside the box
// @pixel 180,55 0,0,0,255 the span past the box
// @pixel 330,55 230,230,230,255 the page past the span
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:40px;top:40px;width:40px;height:30px;white-space:nowrap;font:20px/30px sans-serif;will-change:transform;transform:translate(0px, 0px)";
  const span = document.createElement("span");
  span.id = "s";
  span.style.cssText = "background:black;color:black";
  span.textContent = "MMMMMMMMMMMMMM";
  box.appendChild(span);
  document.body.appendChild(box);
  for (let i = 0; i < 6; i++) await frame();
  const r = span.getBoundingClientRect();
  console.log(`span ends past the box ${r.right > 200}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
