// @window 400x300
// A layer effect (`--layer-effect`, the host's layer effects) makes its element a stacking context, as `will-change`
// does, so the effect is drawn without `isolation: isolate`, and the element's z-index -1 child paints over its
// background, inside it. #fx (position absolute, blue, no isolation) asks for a 16px gold glow; its child #under (z-index
// -1, red) sits at 80..120 x 80..120. Without a stacking context the child goes under #fx's background, and #fx is not
// promoted, so its glow is not drawn (a known difference). The page is rgb(230,230,230).
//
// @pixel 100,100 200,30,30,255 the z-index -1 child, over its parent's background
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
  fx.style.cssText = "position:absolute;left:60px;top:60px;width:120px;height:80px;background:rgb(20,120,220);--layer-effect:glow(rgb(255 200 0), 16px, 8)";
  const under = document.createElement("div");
  under.id = "under";
  under.style.cssText = "position:absolute;left:20px;top:20px;width:40px;height:40px;z-index:-1;background:rgb(200,30,30)";
  fx.appendChild(under);
  document.body.appendChild(fx);
  for (let i = 0; i < 8; i++) await frame();
  console.log("painted");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
