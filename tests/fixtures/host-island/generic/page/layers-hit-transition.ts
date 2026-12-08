// @window 400x300
// @inject click:170,70@60;click:70,70@62;click:170,190@64
// Compositor-layer guard: hit-testing in the middle of a transition and an animation, where a layer would composite
// the moving element on its own. #slider's transform transition (1,000,000 s, linear, started 500,000 s in by a
// negative delay) holds it halfway from 0 to 200px right; #mover's animation (the same timing) holds it halfway too.
// Both hold still, so every frame is the same. A hit must find each where it is drawn, not where its style ends or
// began: elementFromPoint, and injected clicks. The page is rgb(230,230,230); #slider shows at 120..220 x 40..100,
// #mover at 120..220 x 160..220.
//
// @pixel 170,70 200,30,30,255 #slider halfway
// @pixel 70,70 230,230,230,255 where #slider began
// @pixel 270,70 230,230,230,255 where #slider will end
// @pixel 170,190 20,120,220,255 #mover halfway
// @pixel 70,190 230,230,230,255 where #mover began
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
  style.textContent = "@keyframes across { from { transform: translate(0px, 0px); } to { transform: translate(200px, 0px); } }";
  document.head.appendChild(style);
  const slider = box("slider", "position:absolute;left:20px;top:40px;width:100px;height:60px;background:rgb(200,30,30);transition:transform 1000000s linear -500000s");
  box("mover", "position:absolute;left:20px;top:160px;width:100px;height:60px;background:rgb(20,120,220);animation:across 1000000s linear -500000s");
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    // An element by its id; the page (the root or the body: the host targets the body where a browser targets the
    // root, under a body of no height) by that word.
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 3; i++) await frame();
  slider.style.transform = "translate(200px, 0px)";
  for (let i = 0; i < 5; i++) await frame();
  for (const [x, y] of [[170, 70], [70, 70], [270, 70], [170, 190], [70, 190], [270, 190]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  for (let i = 0; i < 80; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
