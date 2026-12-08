// @window 400x300
// Inline content that reaches past its block's box is repainted when it shrinks, as a browser repaints it. #box (a
// layer candidate: will-change and a transform) is 40px wide with `white-space: nowrap`; its span's black background runs
// with ten M's far past the box's right edge. Three frames in, the span's text becomes one M: where the rest of the
// background was must show the page again. A repaint (of the document, or of a layer's texture in part) cut to the box's
// own rect, without the ink of the inline content beyond it, keeps the old black there. The page is rgb(230,230,230).
//
// @pixel 180,55 230,230,230,255 where the long span's background was, past the box
// @pixel 300,55 230,230,230,255 further along it
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:40px;top:40px;width:40px;height:30px;white-space:nowrap;font:20px/30px sans-serif;will-change:transform;transform:translate(0px, 0px)";
  const span = document.createElement("span");
  span.id = "s";
  span.style.cssText = "background:black;color:white";
  span.textContent = "MMMMMMMMMMMMMM";
  box.appendChild(span);
  document.body.appendChild(box);
  for (let i = 0; i < 3; i++) await frame();
  span.textContent = "M";
  for (let i = 0; i < 4; i++) await frame();
  console.log(`text ${span.textContent}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
