// @window 400x300
// An element's pseudo-elements move with it when its transform changes, as a browser repaints them. #box (white,
// 30..110 x 40..100) has an `::after` (absolute, red) 90px to its right; three frames in the box is translated 40px
// right, so the box shows at 70..150 and its ::after at 160..220. The document's damage covers the box's old and new
// rects but not its pseudo-element's, which keeps its old image at 120..180 and is not painted at its new place. The
// page is rgb(230,230,230).
//
// @pixel 200,70 200,30,30,255 the ::after where it moved
// @pixel 155,70 230,230,230,255 the page between the moved box and its ::after
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const style = document.createElement("style");
  style.textContent = "#box::after { content: ''; position: absolute; left: 90px; top: 0px; width: 60px; height: 60px; background: rgb(200,30,30); }";
  document.head.appendChild(style);
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:30px;top:40px;width:80px;height:60px;background:white";
  document.body.appendChild(box);
  for (let i = 0; i < 3; i++) await frame();
  box.style.transform = "translate(40px, 0px)";
  for (let i = 0; i < 5; i++) await frame();
  console.log("moved");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
