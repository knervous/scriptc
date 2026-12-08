// @window 400x300
// Compositor-layer guard: promoted elements going away while their CSS animations run. Two boxes run an animation of
// transform that holds them 100px right (its keyframes are the same, so every frame is the same); five frames in, #gone
// is removed from the document and #hidden gets display: none. A layer left behind after its element went shows a box
// where none is. A third, #kept, runs on. The page is rgb(230,230,230); the animated places are 120..220 at y 20..80,
// 100..160 and 180..240. (No box loses its animation by its name: the document keeps the animated value after an
// animation is removed today, the pin animation-removed.)
//
// @pixel 170,50 230,230,230,255 where #gone was animated
// @pixel 170,130 230,230,230,255 where #hidden was animated
// @pixel 170,210 0,160,0,255 #kept, still animated
// @pixel 70,210 230,230,230,255 the page under #kept's own place
// @pixel 70,50 230,230,230,255 the page under #gone's own place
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
  const style = document.createElement("style");
  style.textContent = "@keyframes hold { from { transform: translate(100px, 0px); } to { transform: translate(100px, 0px); } } .held { animation: hold 1000s linear infinite; }";
  document.head.appendChild(style);
  const gone = box("gone", "position:absolute;left:20px;top:20px;width:100px;height:60px;background:rgb(200,30,30)");
  const hidden = box("hidden", "position:absolute;left:20px;top:100px;width:100px;height:60px;background:rgb(20,120,220)");
  const kept = box("kept", "position:absolute;left:20px;top:180px;width:100px;height:60px;background:rgb(0,160,0)");
  for (const el of [gone, hidden, kept]) el.className = "held";
  for (let i = 0; i < 5; i++) await frame();
  console.log(`animated ${hit(170, 50)} ${hit(170, 130)} ${hit(170, 210)}`);
  gone.remove();
  hidden.style.display = "none";
  for (let i = 0; i < 5; i++) await frame();
  console.log(`after ${hit(170, 50)} ${hit(170, 130)} ${hit(170, 210)} ${hit(70, 210)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
