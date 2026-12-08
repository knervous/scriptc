// @window 400x300
// Compositor-layer guard: a fading candidate the document must keep painting itself. #faded (will-change: opacity)
// has a box shadow, which the document paints outside its opacity group, so a texture of it faded would differ and it
// stays in the document's paint; #glow likewise with an outline. Both fade from 1 to 0.5 over ten frames, an opacity
// change alone each frame. The document must repaint them at each new opacity: kept at an earlier one, the last
// frame shows the wrong shade. The page is rgb(230,230,230); #faded is white at 40..160 x 40..120 (its shadow black,
// 20px right and down), #glow is blue at 220..340 x 40..120 (its outline red, 6px).
//
// @pixel 100,80 242,242,242,255 half white
// @pixel 280,80 115,115,242,255 half blue
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  document.body.appendChild(div);
  return div;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const faded = box("faded", "position:absolute;left:40px;top:40px;width:120px;height:80px;background:white;box-shadow:20px 20px 0 0 black;will-change:opacity");
  const glow = box("glow", "position:absolute;left:220px;top:40px;width:120px;height:80px;background:rgb(0,0,255);outline:6px solid rgb(255,0,0);will-change:opacity");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 10; i++) {
    faded.style.opacity = String(1 - i * 0.05);
    glow.style.opacity = String(1 - i * 0.05);
    await frame();
  }
  for (let i = 0; i < 3; i++) await frame();
  console.log(`opacity ${getComputedStyle(faded).opacity} ${getComputedStyle(glow).opacity}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
