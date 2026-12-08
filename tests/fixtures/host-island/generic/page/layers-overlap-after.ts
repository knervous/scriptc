// @window 400x300
// @inject click:120,80@60;click:180,130@62;click:130,145@64
// Compositor-layer guard: a sibling painted after a promoted element covers it where they overlap, as a browser
// paints them, while the promoted element moves. #mover (will-change: transform) slides 60px right and 20px down over
// ten frames; #cover (opaque) and #glass (half-transparent green) come after it in the document and overlap where it
// ends. A layer composited over the document, or a moving layer's damage left unrepainted around it, would put the
// mover over its later siblings or leave its trail. The page is rgb(230,230,230); the mover ends at 100..220 x
// 60..160, the cover at 150..270 x 100..180, the glass at 60..160 x 130..190. Hits (elementFromPoint, and injected
// clicks after the motion) name the topmost element at each point.
//
// @pixel 120,80 200,30,30,255 the mover alone, where it ended
// @pixel 180,130 20,120,220,255 the cover over the mover
// @pixel 240,170 20,120,220,255 the cover alone
// @pixel 130,145 100,95,15,255 half green glass over the mover
// @pixel 80,160 115,195,115,255 half green glass over the page
// @pixel 50,50 230,230,230,255 the page where the mover began
// @pixel 102,62 200,30,30,255 the mover's top left corner
// @pixel 98,62 230,230,230,255 just left of the mover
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
  const mover = box("mover", "position:absolute;left:40px;top:40px;width:120px;height:100px;background:rgb(200,30,30);will-change:transform");
  box("cover", "position:absolute;left:150px;top:100px;width:120px;height:80px;background:rgb(20,120,220)");
  box("glass", "position:absolute;left:60px;top:130px;width:100px;height:60px;background:rgba(0,160,0,0.5)");
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    // An element by its id; the page (the root or the body: the host targets the body where a browser targets the
    // root, under a body of no height) by that word.
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 10; i++) {
    mover.style.transform = `translate(${i * 6}px, ${i * 2}px)`;
    await frame();
  }
  for (const [x, y] of [[120, 80], [180, 130], [130, 145], [240, 170], [50, 50]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  for (let i = 0; i < 80; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
