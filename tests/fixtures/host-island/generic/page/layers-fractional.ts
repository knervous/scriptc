// @window 400x300
// Compositor-layer guard: a promoted element at a fractional offset. #frac (will-change: transform) is translated by
// (10.5px, 20.25px) and holds one-pixel stripes, text and a solid block; the document paints it with those offsets in
// its own coordinates, so a layer rasterized at whole pixels and placed by rounding, or resampled, gives other pixels
// at the stripes, the text and the edges (the harness compares the whole capture with layers off). The probes keep to
// whole colours. The page is rgb(230,230,230); #frac is at 50.5..250.5 x 60.25..160.25, its block at 200.5..240.5 x
// 110.25..150.25.
//
// @pixel 220,130 200,30,30,255 the solid block
// @pixel 45,100 230,230,230,255 the page left of #frac
// @pixel 300,100 230,230,230,255 the page right of #frac
// @pixel 120,155 255,255,255,255 #frac's white below the stripes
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
  const frac = box(document.body, "frac", "position:absolute;left:40px;top:40px;width:200px;height:100px;background:white;will-change:transform;font:16px sans-serif;color:black", "");
  box(frac, "stripes", "position:absolute;left:4px;top:4px;width:120px;height:30px;background:repeating-linear-gradient(90deg,black 0 1px,white 1px 2px)", "");
  box(frac, "text", "position:absolute;left:4px;top:40px;width:190px;height:24px", "Fractional 10.5 px");
  box(frac, "block", "position:absolute;left:150px;top:50px;width:40px;height:40px;background:rgb(200,30,30)", "");
  for (let i = 0; i < 3; i++) await frame();
  frac.style.transform = "translate(10.5px, 20.25px)";
  for (let i = 0; i < 5; i++) await frame();
  for (const [x, y] of [[220, 130], [120, 155], [45, 100]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
