// @window 400x300
// Compositor-layer effects on elements the layers keep in the document's paint: an effect needs its element's texture,
// so an element that cannot be composited draws plain, as the document paints it, and nothing fails. #glow asks for a
// saturated 16px glow, #gone for `dissolve(0.9)` and #wave for an endless ripple; a later sibling (#over, painted after
// them) overlaps each, so each stays in place: the whole capture matches the one with layers off (where effects are
// inert), the glow's ring, the dissolve's holes and the ripple's wave are absent. Hits find each element. The page is
// rgb(230,230,230).
//
// @pixel 183,80 230,230,230,255 no glow past #glow's right edge
// @pixel 120,80 20,120,220,255 #glow plain
// @pixel 120,210 0,160,0,255 #gone whole
// @pixel 300,80 250,200,0,255 #wave plain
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
  const cell = "position:absolute;width:120px;height:80px;isolation:isolate";
  box("glow", `${cell};left:60px;top:40px;background:rgb(20,120,220);--layer-effect:glow(rgb(255 200 0), 16px, 1)`);
  box("gone", `${cell};left:60px;top:170px;background:rgb(0,160,0);--layer-effect:dissolve(0.9)`);
  box("wave", `${cell};left:240px;top:40px;background:rgb(250,200,0);--layer-effect:ripple(50% 50%, 6px, 24px, 120px, 1s infinite)`);
  // Painted after the three and over a corner of each: they cannot be composited.
  box("over", "position:absolute;left:150px;top:100px;width:110px;height:90px;background:rgba(120,0,160,0.6)");
  for (let i = 0; i < 30; i++) await frame();
  for (const [x, y] of [[120, 80], [120, 210], [300, 80], [200, 150]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
