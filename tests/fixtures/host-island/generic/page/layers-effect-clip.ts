// @window 400x300
// Compositor-layer effects under a clip: #glowing (a stacking context with a saturated 24px gold glow) sits at the
// right edge of #frame, an overflow: hidden box, so its glow reaches past the frame's edge. The layers around a layer
// clip what its composite draws, its effect included: with layers on the glow shows inside the frame, and past the
// frame's right edge the page is as the document paints it. Outside the frame every pixel matches the capture with
// layers off. The page is rgb(230,230,230), the frame rgb(250,250,250).
//
// @pixel 210,100 20,120,220,255 the glowing element
// @pixel 250,100 230,230,230,255 past the frame's edge, where the glow would reach
// @pixel 120,100 250,250,250,255 the frame, past the glow's reach
// @pixel 20,280 230,230,230,255 the page
// @pixel-layers 210,66 255,200,0,255 the glow, 3 px above the element
// @pixel-layers 176,100 255,200,0,255 the glow, 3 px left of the element
// @layers-differ 40,40,200,120 the frame
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const outer = document.createElement("div");
  outer.id = "frame";
  outer.style.cssText = "position:absolute;left:40px;top:40px;width:200px;height:120px;overflow:hidden;background:rgb(250,250,250)";
  document.body.appendChild(outer);
  const inner = document.createElement("div");
  inner.id = "glowing";
  inner.style.cssText = "position:absolute;left:140px;top:30px;width:60px;height:60px;background:rgb(20,120,220);isolation:isolate;--layer-effect:glow(rgb(255 200 0), 24px, 8)";
  outer.appendChild(inner);
  // A second of frames: the window compiles the effect pass on a thread of its own at the first effect, and draws
  // the layer plain until it is ready (a hundred ms or so, more on a loaded machine).
  for (let i = 0; i < 60; i++) await frame();
  console.log("framed");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
