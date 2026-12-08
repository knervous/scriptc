// @window 400x300
// @inject resize:900x560@40
// Compositor-layer guard: the window resizes under a promoted element sized by the viewport. #panel (will-change:
// transform, red, fixed, 20px from the right and bottom, half the viewport wide and 40% tall) is translated 5px left.
// The window grows to 900x560 CSS px (an injected resize; the window's client area is at least 800x500, whatever
// @window asks): the panel's layer must be redrawn at its new size and place. The page prints the size it saw and the
// panel's rectangle, a few frames after the resize event. The page is rgb(230,230,230); the panel ends at 425..875 x
// 316..540.
//
// @pixel 650,430 200,30,30,255 the panel's middle
// @pixel 420,430 230,230,230,255 the page left of the panel
// @pixel 885,430 230,230,230,255 the page right of the panel
// @pixel 650,550 230,230,230,255 the page below the panel
//
// @pixel 20,20 230,230,230,255 the page
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const panel = document.createElement("div");
  panel.id = "panel";
  panel.style.cssText = "position:fixed;right:20px;bottom:20px;width:50%;height:40%;background:rgb(200,30,30);will-change:transform;transform:translate(-5px, 0px)";
  document.body.appendChild(panel);
  let resized = false;
  window.addEventListener("resize", () => {
    resized = true;
  });
  for (let i = 0; i < 200 && !resized; i++) await frame();
  for (let i = 0; i < 5; i++) await frame();
  const r = panel.getBoundingClientRect();
  console.log(`resized ${resized}`);
  console.log(`panel ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)} in ${innerWidth}x${innerHeight}`);
  const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  console.log(`hit middle ${el === null ? "null" : `${el.tagName}#${el.id}`}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
