// @window 400x300
// Compositor-layer guard: a promoted element's pseudo-elements reaching past its box. #box (will-change: transform,
// translated 10px right, white) shows at 40..120 x 40..100; its `::after` (absolute, red) at 130..190 x 40..100, past its
// right edge, and its `::before` (absolute, blue) at 40..120 x 120..150, below it. A layer's texture cut to the rects of
// the box and its elements, leaving out its pseudo-elements' boxes, drops them. The page is rgb(230,230,230).
//
// @pixel 80,70 255,255,255,255 the box
// @pixel 160,70 200,30,30,255 the ::after past its right edge
// @pixel 80,135 20,60,220,255 the ::before below it
// @pixel 125,70 230,230,230,255 the page between the box and its ::after
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const style = document.createElement("style");
  style.textContent = "#box::after { content: ''; position: absolute; left: 90px; top: 0px; width: 60px; height: 60px; background: rgb(200,30,30); }"
    + " #box::before { content: ''; position: absolute; left: 0px; top: 80px; width: 80px; height: 30px; background: rgb(20,60,220); }";
  document.head.appendChild(style);
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:30px;top:40px;width:80px;height:60px;background:white;will-change:transform;transform:translate(10px, 0px)";
  document.body.appendChild(box);
  for (let i = 0; i < 5; i++) await frame();
  console.log("painted");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
