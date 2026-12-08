// @window 400x300
// Compositor-layer guard: a promoted element inside a scroll container. #scroller (overflow hidden, white) at
// 40..260 x 40..200 holds 600px of content; #item (will-change: transform, red) sits 200px down it and #item2 (green,
// at 170..230 across) 120px down. The page scrolls the container by 150px, then moves #item 80px down, so it shows at 60..160 x 170..200
// and the container clips the rest; #item2 shows from the container's top. A layer placed by its layout position
// without the scroll, or not clipped by the scroller, gives other colours. The page is rgb(230,230,230). (No hit above
// the scroller: the document's hit test does not clip content scrolled up past a scroller's top today, the pin
// hit-scroll-clip.)
//
// @pixel 100,185 200,30,30,255 #item, scrolled and moved
// @pixel 100,120 255,255,255,255 the content where #item was before it moved
// @pixel 100,210 230,230,230,255 the page below the scroller, over #item's clipped part
// @pixel 190,60 0,160,0,255 #item2, scrolled up to the scroller's top
// @pixel 190,30 230,230,230,255 the page above the scroller, over #item2's clipped part
// @pixel 160,60 255,255,255,255 the content left of #item2
// @pixel 30,100 230,230,230,255 the page left of the scroller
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
  document.body.style.margin = "0";
  const scroller = box(document.body, "scroller", "position:absolute;left:40px;top:40px;width:220px;height:160px;overflow:hidden;background:white");
  const content = box(scroller, "content", "position:relative;width:220px;height:600px");
  const item = box(content, "item", "position:absolute;left:20px;top:200px;width:100px;height:60px;background:rgb(200,30,30);will-change:transform");
  box(content, "item2", "position:absolute;left:130px;top:120px;width:60px;height:200px;background:rgb(0,160,0)");
  for (let i = 0; i < 3; i++) await frame();
  scroller.scrollTop = 150;
  for (let i = 0; i < 3; i++) await frame();
  console.log(`scrollTop ${scroller.scrollTop}`);
  for (let i = 1; i <= 10; i++) {
    item.style.transform = `translate(0px, ${i * 8}px)`;
    await frame();
  }
  for (const [x, y] of [[100, 185], [100, 120], [100, 210], [190, 60], [160, 60]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  for (let i = 0; i < 3; i++) await frame();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
