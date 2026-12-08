// @window 400x300
// Compositor-layer guard: content that changes while its element moves. #mover (will-change: transform) slides 5px a
// frame for 20 frames; its text changes every frame and its background turns from red to green at the tenth. #grower
// (will-change: transform) moves down while its width grows (a layout change of a moving element). A layer kept from
// before a change, or moved without its new content, shows the old colour, text or width. The page is
// rgb(230,230,230); #mover ends at 120..220 x 40..100, #grower at 40..240 x 190..230.
//
// @pixel 170,90 0,160,0,255 #mover, green where it ended
// @pixel 60,70 230,230,230,255 the page where #mover began
// @pixel 230,210 20,120,220,255 #grower's grown right end
// @pixel 100,165 230,230,230,255 the page where #grower began
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  document.body.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const mover = box("mover", "position:absolute;left:20px;top:40px;width:100px;height:60px;background:rgb(200,30,30);color:white;font:13px sans-serif;will-change:transform");
  const grower = box("grower", "position:absolute;left:40px;top:150px;width:100px;height:40px;background:rgb(20,120,220);will-change:transform");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 20; i++) {
    mover.style.transform = `translate(${i * 5}px, 0px)`;
    mover.textContent = `frame ${i}`;
    if (i === 10) mover.style.background = "rgb(0,160,0)";
    grower.style.transform = `translate(0px, ${i * 2}px)`;
    grower.style.width = `${100 + i * 5}px`;
    await frame();
  }
  for (const [x, y] of [[170, 90], [60, 70], [230, 210], [100, 165]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  console.log(`text ${mover.textContent}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
