// @window 400x300
// A `position: fixed` element moved after the window scrolled is repainted where it is now, as a browser shows it. The
// document's damage for a fixed element is in the document's coordinates, so after a scroll the repaint misses it:
// the old place keeps the element and the new one stays unpainted (a known difference, found by the compositor-layer
// guards: layers-fixed moves its element before the scroll). The body is 2000px tall; #fixed (red) is fixed at
// 20..140 x 20..80; the page scrolls by 250px, then translates #fixed 200px right. The page is rgb(230,230,230).
//
// @pixel 270,50 200,30,30,255 #fixed where it moved
// @pixel 60,50 230,230,230,255 the page where #fixed was
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.cssText = "margin:0;height:2000px";
  const fixed = document.createElement("div");
  fixed.style.cssText = "position:fixed;left:20px;top:20px;width:120px;height:60px;background:rgb(200,30,30)";
  document.body.appendChild(fixed);
  for (let i = 0; i < 3; i++) await frame();
  window.scrollTo(0, 250);
  for (let i = 0; i < 3; i++) await frame();
  fixed.style.transform = "translate(200px, 0px)";
  for (let i = 0; i < 3; i++) await frame();
  console.log("moved");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
