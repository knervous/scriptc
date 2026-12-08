// @window 400x300
// @inject move:75,205@20;move:200,205@26
// Layer effects of the second round on elements the layers keep in the document's paint draw plain, and nothing
// fails: a liquid bar (fill 0.4, its fill a child), a shockwave fired, a rune fired, a relief and a foil under the
// pointer, and a roused theme. A later sibling (#over1 across the top row, #over2 across the bottom one, painted after
// them, half transparent) overlaps each, so each stays in place: the whole capture matches the one with layers off.
// Hits find each element. Each cell is 110x90, at 20, 145 and 270 x 20..110 and 160..250; the page is rgb(230,230,230).
//
// @pixel 200,135 230,230,230,255 the page between the rows
// @pixel 75,30 40,40,40,255 the liquid bar's track, past its fill
// @pixel 30,30 200,30,30,255 the liquid bar's fill
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, left: number, top: number, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:110px;height:90px;isolation:isolate;${css}`;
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
  const art = "background:linear-gradient(135deg,rgb(220,200,120),rgb(60,40,120));color:white;font:14px sans-serif";
  const liquid = box("liquid", 20, 20, "background:rgb(40,40,40);--layer-effect:liquid();--layer-effect-value:fill 0.4");
  const fill = document.createElement("div");
  fill.id = "fill";
  fill.style.cssText = "position:absolute;left:0;top:0;width:40%;height:100%;background:rgb(200,30,30)";
  liquid.appendChild(fill);
  box("shock", 145, 20, `${art};--layer-effect:shockwave(10px, 30px, 60px, 10s);--layer-effect-trigger:hit 50% 50% 1`);
  box("rune", 270, 20, `${art};border-radius:14px;--layer-effect:rune(rgb(255 220 120), 3px, 10s);--layer-effect-trigger:ready 1`);
  box("relief", 20, 160, `${art};--layer-effect:relief(1, pointer)`).textContent = "relief";
  box("foil", 145, 160, `${art};--layer-effect:foil(4)`).textContent = "foil";
  box("theme", 270, 160, `${art};border-radius:14px;--layer-effect:theme(ember, 12px);--layer-effect-value:level 1`).textContent = "theme";
  const over = "position:absolute;left:0;width:400px;height:12px;background:rgba(120,0,160,0.6)";
  box("over1", 0, 70, over);
  box("over2", 0, 210, over);
  for (let i = 0; i < 60; i++) await frame();
  console.log(`hits ${hit(75, 40)} ${hit(200, 40)} ${hit(325, 40)} ${hit(75, 180)} ${hit(200, 180)} ${hit(325, 180)} ${hit(200, 75)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
