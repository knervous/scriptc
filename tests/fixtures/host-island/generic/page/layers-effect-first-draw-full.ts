// @window 400x300
// @env SCRIPTC_HOST_LAYER_EFFECTS_EARLY=0
// A second-round effect (a theme's edge motif) draws within 1.5 s of the window opening, as in a user's window: the
// host variable above leaves out the whole effect pass a capturing run builds at window open, so the second round's
// parts are built as they are for a user (on a thread of their own once such an effect is promoted, the layer drawn
// plain until they are ready). #steel (isolation: isolate) asks for a steel band of 14 px; the root holds motion still
// so the band is one still frame. The page closes 90 frames after adding it. The page is rgb(230,230,230).
//
// @pixel 70,60 50,60,70,255 the panel's middle
// @pixel 20,280 230,230,230,255 the page
// @pixel-layers-changed 23,60 50,60,70,255 the steel band
// @layers-differ 19,19,102,18 the band's top
// @layers-differ 19,83,102,18 the band's bottom
// @layers-differ 19,19,18,82 the band's left
// @layers-differ 103,19,18,82 the band's right
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-motion:reduce";
  document.body.style.cssText = "margin:0";
  const div = document.createElement("div");
  div.id = "steel";
  div.style.cssText = "position:absolute;left:20px;top:20px;width:100px;height:80px;background:rgb(50,60,70);isolation:isolate;--layer-effect:theme(steel, 14px, rgb(255 220 120), rgb(255 255 255), 2)";
  document.body.appendChild(div);
  for (let i = 0; i < 90; i++) await frame();
  console.log("painted");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
