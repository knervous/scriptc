// @window 400x300
// Compositor-layer guard: a promoted element (will-change: transform) clipped by its container's overflow, a rounded
// clip and a rectangular one, while it moves. A layer composited without its ancestors' clips would show its corners
// outside the circle and its overflow outside the box. #round is a 160px circle (overflow hidden, border-radius 80px,
// white) at 30..190 x 30..190 holding #rc (red, its size) moved 20px right and down; #rect (overflow hidden, white) at
// 220..370 x 30..150 holding #rr (green, its size) moved 60px right and 50px down, so only its top left part shows.
// Hits at clipped points name what is under the clip, as a browser hit-tests overflow clips (the rectangle's: the
// document's hit test ignores a rounded clip today, the pin hit-rounded-clip).
//
// @pixel 110,110 200,30,30,255 the red child inside the circle
// @pixel 40,110 255,255,255,255 the circle's own white, left of the moved child
// @pixel 182,182 230,230,230,255 the page outside the circle, over the child's corner
// @pixel 38,38 230,230,230,255 the page outside the circle's top left curve
// @pixel 330,120 30,150,60,255 the green child inside the box
// @pixel 240,50 255,255,255,255 the box's own white, above and left of the child
// @pixel 390,120 230,230,230,255 the page right of the box, over the child's overflow
// @pixel 330,165 230,230,230,255 the page below the box, over the child's overflow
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
  const round = box(document.body, "round", "position:absolute;left:30px;top:30px;width:160px;height:160px;overflow:hidden;border-radius:80px;background:white");
  const rc = box(round, "rc", "position:absolute;left:0;top:0;width:160px;height:160px;background:rgb(200,30,30);will-change:transform");
  const rect = box(document.body, "rect", "position:absolute;left:220px;top:30px;width:150px;height:120px;overflow:hidden;background:white");
  const rr = box(rect, "rr", "position:absolute;left:0;top:0;width:150px;height:120px;background:rgb(30,150,60);will-change:transform");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 10; i++) {
    rc.style.transform = `translate(${i * 2}px, ${i * 2}px)`;
    rr.style.transform = `translate(${i * 6}px, ${i * 5}px)`;
    await frame();
  }
  for (const [x, y] of [[110, 110], [40, 110], [330, 120], [240, 50], [390, 120], [330, 165]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  for (let i = 0; i < 3; i++) await frame();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
