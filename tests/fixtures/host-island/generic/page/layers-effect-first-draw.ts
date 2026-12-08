// @window 400x300
// @env SCRIPTC_HOST_LAYER_EFFECTS_EARLY=0
// A first-round effect (a glow) draws within a few frames of the window opening, as in a user's window: the host
// variable above leaves out the whole effect pass a capturing run builds at window open, so the pass is built as it
// is for a user (on a thread of its own, the layers drawn plain until it is ready). #fx (isolation: isolate, blue)
// asks for a 16px gold glow and the page closes 12 frames after adding it. Twelve frames is room for the quick pass
// (DX12 about 100 ms), not for the whole one (300-600 ms, 30-40 frames). The page is rgb(230,230,230).
//
// @pixel 150,120 20,120,220,255 the element
// @pixel 20,280 230,230,230,255 the page
// @pixel-layers 183,100 255,200,0,255 the glow, 3 px right of the element
// @layers-differ 43,43,154,114 the element and its glow
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const fx = document.createElement("div");
  fx.id = "fx";
  fx.style.cssText = "position:absolute;left:60px;top:60px;width:120px;height:80px;background:rgb(20,120,220);isolation:isolate;--layer-effect:glow(rgb(255 200 0), 16px, 8)";
  document.body.appendChild(fx);
  for (let i = 0; i < 12; i++) await frame();
  console.log("painted");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
