// @window 400x300
// @inject dpi:144@40
// Compositor-layer guard: the window's scale changes under promoted elements (an injected DPI change to 144, as a move
// to a 1.5x monitor; the client area keeps its device pixels, so the CSS viewport shrinks). #box (will-change:
// transform, red, with text) is translated 10px right; #faded (will-change: opacity) is half transparent. Their layers
// must be redrawn at 1.5x, with the same pixels as the document painting them at 1.5x (the harness compares the whole
// capture with layers off, and reads the probes at the last scale the window printed). The page is rgb(230,230,230);
// #box is at 30..130 x 20..80 CSS px, #faded at 30..130 x 100..140.
//
// @pixel 100,30 200,30,30,255 #box
// @pixel 10,10 230,230,230,255 the page
// @pixel 80,120 115,115,242,255 half blue #faded
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:20px;top:20px;width:100px;height:60px;background:rgb(200,30,30);color:white;font:13px sans-serif;will-change:transform;transform:translate(10px, 0px)";
  box.textContent = "Scale 1.5";
  document.body.appendChild(box);
  const faded = document.createElement("div");
  faded.id = "faded";
  faded.style.cssText = "position:absolute;left:30px;top:100px;width:100px;height:40px;background:rgb(0,0,255);opacity:0.5;will-change:opacity";
  document.body.appendChild(faded);
  const start = devicePixelRatio;
  let changed = false;
  window.addEventListener("resize", () => {
    changed = true;
  });
  for (let i = 0; i < 200 && !changed; i++) await frame();
  for (let i = 0; i < 5; i++) await frame();
  console.log(`dpr ${start} then ${devicePixelRatio}`);
  const el = document.elementFromPoint(100, 30);
  console.log(`hit 100,30 ${el === null ? "null" : `${el.tagName}#${el.id}`}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
