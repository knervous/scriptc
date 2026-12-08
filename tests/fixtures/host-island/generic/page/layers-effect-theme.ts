// @window 400x300
// @inject click:70,60@40;click:20,280@42
// Compositor-layer effects, themed edge motifs (the host's `theme(...)`): five panels, one per motif (steel, ember,
// lantern, smoke, water), each with a 14 px band and its text in the middle. A motif draws only in its band along the
// element's silhouette, never over the text: with layers on each panel's middle matches the capture with layers off
// (only the bands are left out of the comparison), while each band changes. The root holds motion still
// (`--layer-effect-motion: reduce`), so each band is one still frame. Hits and clicks find each panel as with layers
// off. The page is rgb(230,230,230).
//
// @pixel 70,60 50,60,70,255 the steel panel's middle
// @pixel 190,60 50,60,70,255 the ember panel's middle
// @pixel 310,60 50,60,70,255 the lantern panel's middle
// @pixel 70,180 50,60,70,255 the smoke panel's middle
// @pixel 190,180 50,60,70,255 the water panel's middle
// @pixel 20,280 230,230,230,255 the page
// @pixel-layers-changed 23,60 50,60,70,255 the steel band
// @pixel-layers-changed 143,60 50,60,70,255 the ember band
// @pixel-layers-changed 263,60 50,60,70,255 the lantern band
// @pixel-layers-changed 23,180 50,60,70,255 the smoke band
// @pixel-layers-changed 143,180 50,60,70,255 the water band
// @layers-differ 19,19,102,18 steel top
// @layers-differ 19,83,102,18 steel bottom
// @layers-differ 19,19,18,82 steel left
// @layers-differ 103,19,18,82 steel right
// @layers-differ 139,19,102,18 ember top
// @layers-differ 139,83,102,18 ember bottom
// @layers-differ 139,19,18,82 ember left
// @layers-differ 223,19,18,82 ember right
// @layers-differ 259,19,102,18 lantern top
// @layers-differ 259,83,102,18 lantern bottom
// @layers-differ 259,19,18,82 lantern left
// @layers-differ 343,19,18,82 lantern right
// @layers-differ 19,139,102,18 smoke top
// @layers-differ 19,203,102,18 smoke bottom
// @layers-differ 19,139,18,82 smoke left
// @layers-differ 103,139,18,82 smoke right
// @layers-differ 139,139,102,18 water top
// @layers-differ 139,203,102,18 water bottom
// @layers-differ 139,139,18,82 water left
// @layers-differ 223,139,18,82 water right
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-motion:reduce";
  document.body.style.cssText = "margin:0;font:12px sans-serif";
  const motifs = ["steel", "ember", "lantern", "smoke", "water"];
  for (let i = 0; i < motifs.length; i++) {
    const motif = motifs[i]!;
    const left = 20 + (i % 3) * 120;
    const top = 20 + Math.floor(i / 3) * 120;
    const colours = motif === "smoke" ? "rgb(200 160 255), rgb(255 255 255)" : "rgb(255 220 120), rgb(255 255 255)";
    const div = document.createElement("div");
    div.id = motif;
    div.style.cssText = "position:absolute;left:" + left + "px;top:" + top + "px;width:100px;height:80px;box-sizing:border-box;padding:22px;color:white;background:rgb(50,60,70);isolation:isolate;--layer-effect:theme(" + motif + ", 14px, " + colours + ", 2)";
    div.textContent = motif;
    document.body.appendChild(div);
  }
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 6; i++) await frame();
  console.log(`hits ${hit(23, 60)} ${hit(70, 60)} ${hit(143, 180)} ${hit(20, 280)}`);
  for (let i = 0; i < 70; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
