// @window 400x300
// @inject click:183,100@60;click:120,100@62;click:330,210@64
// Compositor-layer effects: a glow (`--layer-effect: glow(...)`, the host's layer effects) is drawn around its element
// by the layer's composite, and changes nothing else. #glow (isolation: isolate, so a stacking context, which a layer
// must be) asks for a saturated 16px gold glow: with layers on, the pixels just past its edge are the glow's colour;
// the element itself, the box without an effect and the page past the glow's reach are as the document paints them,
// and everything outside the glow's reach matches the capture with layers off. The glow is decorative: a hit or a
// click on it finds what is under it (the page), not the element. The page is rgb(230,230,230).
//
// @pixel 120,100 20,120,220,255 the glowing element
// @pixel 330,210 200,30,30,255 the box without an effect
// @pixel 200,100 230,230,230,255 past the glow's reach (20 px from the element)
// @pixel 20,280 230,230,230,255 the page
// @pixel-layers 183,100 255,200,0,255 the glow, 3 px right of the element
// @pixel-layers 120,57 255,200,0,255 the glow, 3 px above the element
// @layers-differ 43,43,154,114 the element and its glow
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
  box("glow", "position:absolute;left:60px;top:60px;width:120px;height:80px;background:rgb(20,120,220);isolation:isolate;--layer-effect:glow(rgb(255 200 0), 16px, 8)");
  box("plain", "position:absolute;left:290px;top:180px;width:80px;height:60px;background:rgb(200,30,30)");
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 6; i++) await frame();
  console.log(`hits ${hit(183, 100)} ${hit(120, 57)} ${hit(120, 100)} ${hit(330, 210)}`);
  for (let i = 0; i < 80; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
