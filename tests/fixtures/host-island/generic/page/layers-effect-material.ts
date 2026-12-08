// @window 400x300
// @inject move:110,80@30;click:100,80@40;click:300,80@42
// Compositor-layer effects, material: relief lighting and foil (the host's `--layer-effect`). Both read the content's
// pixels: #relief is dark on its left half and light on its right, lit from the left (`relief(4, 270deg, ...)`), so its
// one edge brightens and its flat halves stay exactly as painted; #foil is dark on its left and bright on its right,
// and only the bright half takes the foil's sheen and sparkle. Hits and clicks find each element as with layers off,
// and outside the two boxes every pixel matches the capture with layers off. The page is rgb(230,230,230).
//
// @pixel 50,80 60,60,60,255 the relief's dark flat
// @pixel 150,80 200,200,200,255 the relief's light flat
// @pixel 250,80 70,60,50,255 the foil's dark half
// @pixel 20,280 230,230,230,255 the page
// @pixel-layers-changed 110,80 200,200,200,255 the relief's lit edge (its two halves meet at x 110)
// @pixel-layers-changed 340,80 240,235,220,255 the foil on the bright half
// @layers-differ 19,19,182,122 #relief
// @layers-differ 219,19,162,122 #foil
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
  box("relief", "position:absolute;left:20px;top:20px;width:180px;height:120px;isolation:isolate;background:linear-gradient(90deg, rgb(60,60,60) 50%, rgb(200,200,200) 50%);--layer-effect:relief(4, 270deg, white, 0)");
  box("foil", "position:absolute;left:220px;top:20px;width:160px;height:120px;isolation:isolate;background:linear-gradient(90deg, rgb(70,60,50) 50%, rgb(240,235,220) 50%);--layer-effect:foil(4, 1)");
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 6; i++) await frame();
  console.log(`hits ${hit(100, 80)} ${hit(300, 80)} ${hit(20, 280)}`);
  for (let i = 0; i < 70; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
