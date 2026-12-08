// @window 400x300
// Layer effects: a layer's distance field (where its silhouette's edge is, which an edge motif's band follows) is built
// again when its texture changes. Motion is reduced at the root (`--layer-effect-motion: reduce`: every motif a still
// frame), and three elements carry the same theme (`theme(steel, 10px)`). Thirty frames in, #resized grows from 80x50 to
// 120x80 (its texture's size changes) and #repainted's corners go from square to 14px round (a repaint at the same
// size); #control is made at the final size and shape. Sixty frames later both look as #control: a field kept from
// before draws the band along the old silhouette (inside the new one, or across the new corners). The page is
// rgb(230,230,230); the three are at 20..140, 150..270 and 280..400 x 40..120 (each 130px right of the one before).
//
// @pixel 20,280 230,230,230,255 the page
// @layers-differ 16,36,128,88 #resized
// @layers-differ 146,36,128,88 #repainted
// @layers-differ 276,36,124,88 #control
// @layers-change 280,40,120,80 the band drawn
// @layers-same 16,36,128,88 276,36 #resized as #control
// @layers-same 146,36,128,88 276,36 #repainted as #control
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  div.textContent = "Field";
  document.body.appendChild(div);
  return div;
}

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-motion:reduce";
  document.body.style.margin = "0";
  const look = "position:absolute;top:40px;box-sizing:border-box;padding:22px;isolation:isolate;background:rgb(50,60,80);color:white;font:14px sans-serif;--layer-effect:theme(steel, 10px)";
  const resized = box("resized", `${look};left:20px;width:80px;height:50px;border-radius:14px`);
  const repainted = box("repainted", `${look};left:150px;width:120px;height:80px;border-radius:0px`);
  box("control", `${look};left:280px;width:120px;height:80px;border-radius:14px`);
  for (let i = 0; i < 30; i++) await frame();
  resized.style.width = "120px";
  resized.style.height = "80px";
  repainted.style.borderRadius = "14px";
  for (let i = 0; i < 60; i++) await frame();
  console.log("rebuilt");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
