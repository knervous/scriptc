// @window 400x300
// Compositor-layer guard: promoted elements scaled and rotated, with text. #scaled (will-change: transform, origin at
// its top left) holds text and a red block; it is scale(1) for three frames, then scale(1.75). #turned (will-change:
// transform) is rotated 7 degrees. The document rasterizes the text at its scaled size; a layer rasterized once at 1x
// and stretched, or not re-rasterized when the scale changed, blurs it (the harness compares the whole capture with
// layers off). The probes keep to whole colours. The page is rgb(230,230,230); the block ends at 215..250 x 110..145.
//
// @pixel 232,127 200,30,30,255 the red block, scaled
// @pixel 20,20 230,230,230,255 the page
// @pixel 60,50 255,255,255,255 the scaled white near its top left
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(parent: HTMLElement, id: string, css: string, text: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  if (text !== "") div.textContent = text;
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
  const scaled = box(document.body, "scaled", "position:absolute;left:40px;top:40px;width:160px;height:80px;background:white;border:1px solid black;box-sizing:border-box;transform-origin:0 0;will-change:transform;font:14px sans-serif;color:black", "");
  box(scaled, "words", "position:absolute;left:6px;top:6px;width:140px;height:20px", "Scaled text 1.75x");
  box(scaled, "block", "position:absolute;left:100px;top:40px;width:20px;height:20px;background:rgb(200,30,30)", "");
  box(document.body, "turned", "position:absolute;left:60px;top:200px;width:200px;height:50px;background:rgb(255,250,220);transform:rotate(7deg);will-change:transform;font:15px sans-serif;color:rgb(20,20,80)", "Turned seven degrees");
  for (let i = 0; i < 3; i++) await frame();
  scaled.style.transform = "scale(1.75)";
  for (let i = 0; i < 5; i++) await frame();
  for (const [x, y] of [[232, 127], [20, 20], [60, 50], [160, 225]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
