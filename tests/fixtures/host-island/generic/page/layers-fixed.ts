// @window 400x300
// Compositor-layer guard: a promoted `position: fixed` element while the document scrolls. The body is 2000px tall;
// #band (green, absolute) is 300px down it. The page moves #fixed (will-change: transform, red, fixed at 20,20) 30px
// right, then scrolls the window by 250px, so the band shows at 50..150 and #fixed stays put on the screen over it. A
// layer that scrolled with the document, or kept its first place, gives other colours. The page is rgb(230,230,230).
// (The hits are taken before the scroll, and nothing moves after it: the document's hit test ignores the window's
// scroll today, the pin hit-scrolled-viewport, and a fixed element moved after a scroll is repainted in the wrong place,
// the pin damage-fixed-scrolled.)
//
// @pixel 100,40 200,30,30,255 #fixed, moved, not scrolled
// @pixel 100,100 0,160,0,255 the band, scrolled up under #fixed's old place
// @pixel 30,30 230,230,230,255 the page where #fixed began
// @pixel 30,100 0,160,0,255 the band
// @pixel 200,200 230,230,230,255 the page below the band
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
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

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.cssText = "margin:0;height:2000px";
  box(document.body, "band", "position:absolute;left:0;top:300px;width:400px;height:100px;background:rgb(0,160,0)");
  const fixed = box(document.body, "fixed", "position:fixed;left:20px;top:20px;width:120px;height:60px;background:rgb(200,30,30);will-change:transform");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 10; i++) {
    fixed.style.transform = `translate(${i * 3}px, 0px)`;
    await frame();
  }
  for (const [x, y] of [[100, 40], [30, 30]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  window.scrollTo(0, 250);
  for (let i = 0; i < 5; i++) await frame();
  console.log(`scrollY ${Math.round(window.scrollY)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
