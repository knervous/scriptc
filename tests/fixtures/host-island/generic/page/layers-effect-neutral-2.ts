// @window 400x300
// Compositor-layer guard for the second round of effects: elements asking for effects that change nothing must leave
// the pixels as the document paints them, with no region excepted (the harness compares the whole capture with layers
// off). A liquid bar with transparent overlays and a still value, a shockwave of no amplitude fired by a trigger, a
// rune trace in a transparent colour fired by `ready`, relief and foil at strength 0, and themes under a root
// intensity of 0 (`--layer-effect-intensity: 0` turns every theme off). The elements carry text, a rounded border and
// half-transparent parts. Hits are unchanged. The page is rgb(230,230,230).
//
// @pixel 60,30 200,40,40,255 the bar's fill
// @pixel 160,30 30,30,40,255 the bar's track
// @pixel 20,280 230,230,230,255 the page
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
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-intensity:0";
  document.body.style.cssText = "margin:0;font:13px sans-serif";
  const bar = box(document.body, "bar", "position:absolute;left:20px;top:20px;width:200px;height:20px;background:rgb(30,30,40);isolation:isolate;--layer-effect:liquid(transparent, 0px, transparent);--layer-effect-value:fill 0.5", "");
  box(bar, "fill", "position:absolute;left:0;top:0;width:50%;height:20px;background:rgb(200,40,40)", "");
  const cell = "position:absolute;width:100px;height:80px;border-radius:12px;border:2px solid rgb(20,20,20);box-sizing:border-box;padding:4px;isolation:isolate";
  box(document.body, "shock", `${cell};left:20px;top:60px;background:rgba(0,160,0,0.5);--layer-effect:shockwave(0px);--layer-effect-trigger:hit 50% 50% 1`, "shock");
  box(document.body, "rune", `${cell};left:140px;top:60px;background:rgb(20,120,220);color:white;--layer-effect:rune(transparent, 2px, 30s, 3px);--layer-effect-trigger:ready 1`, "rune");
  box(document.body, "relief", `${cell};left:260px;top:60px;background:linear-gradient(90deg, rgb(60,60,60), rgb(220,220,220));color:white;--layer-effect:relief(0) foil(4, 0)`, "relief");
  box(document.body, "steel", `${cell};left:20px;top:170px;background:rgb(250,200,0);--layer-effect:theme(steel)`, "steel");
  box(document.body, "ember", `${cell};left:140px;top:170px;background:rgba(40,40,160,0.6);color:white;--layer-effect:theme(ember, 20px) rune(transparent, 2px, 1s, 3px, loop 1s)`, "ember");
  for (let i = 0; i < 8; i++) await frame();
  for (const [x, y] of [[60, 30], [60, 100], [180, 100], [300, 100], [60, 210], [180, 210], [20, 280]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
