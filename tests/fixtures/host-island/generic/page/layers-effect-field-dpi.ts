// @window 400x300
// @inject dpi:144@40
// Layer effects: a layer's distance field after the window's scale changes (an injected DPI change to 1.5x; the client
// area keeps its device pixels, so the CSS viewport shrinks to 266x200). Motion is reduced at the root (a still frame).
// #scaled carries an edge motif (`theme(steel, 10px)`) from the start; #control, the same, is made after the change.
// Both must look alike, and #scaled's band must stay in its outer 10px (the strips below are all that may differ from
// layers off; the padding box, 22px in, holds its text). A field kept at 1x draws the band at the wrong distance or
// along the wrong silhouette. #scaled is at 10..120 x 30..110 CSS px, #control 130px right of it.
//
// @pixel 5,5 230,230,230,255 the page
// @pixel 90,80 50,60,80,255 inside #scaled's padding box, past its text
// @layers-differ 7,27,116,15 #scaled's top strip
// @layers-differ 7,98,116,15 #scaled's bottom strip
// @layers-differ 7,27,15,86 #scaled's left strip
// @layers-differ 108,27,15,86 #scaled's right strip
// @layers-differ 136,26,118,88 #control
// @layers-change 10,30,110,12 the band drawn
// @layers-same 6,26,118,88 136,26 #scaled as #control
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, left: number): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = `position:absolute;left:${left}px;top:30px;width:110px;height:80px;box-sizing:border-box;padding:22px;border-radius:12px;isolation:isolate;background:rgb(50,60,80);color:white;font:14px sans-serif;--layer-effect:theme(steel, 10px)`;
  div.textContent = "DPI";
  document.body.appendChild(div);
  return div;
}

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-motion:reduce";
  document.body.style.margin = "0";
  box("scaled", 10);
  let changed = false;
  window.addEventListener("resize", () => {
    changed = true;
  });
  for (let i = 0; i < 200 && !changed; i++) await frame();
  box("control", 140);
  for (let i = 0; i < 30; i++) await frame();
  console.log(`dpr ${devicePixelRatio}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
