// @window 400x300
// Compositor-layer guard: glyphs overhanging a promoted element's box from inline content in a larger font than the
// element's own. #box (will-change: transform, its own font 12px) holds a span of italic 160px "fj", whose f reaches
// about 25px left of the box and whose j below it; a layer's texture grown for overhang by the box's own font size
// (half of 12px) cuts the glyphs there. The harness compares the whole capture with layers off. The page is
// rgb(230,230,230); the box is at 60..260 x 20..220.
//
// @pixel 350,250 230,230,230,255 the page
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const box = document.createElement("div");
  box.id = "box";
  box.style.cssText = "position:absolute;left:60px;top:20px;width:200px;height:200px;white-space:nowrap;font:12px sans-serif;color:black;will-change:transform;transform:translate(0px, 0px)";
  const span = document.createElement("span");
  span.style.cssText = "font:italic bold 160px serif";
  span.textContent = "fj";
  box.appendChild(span);
  document.body.appendChild(box);
  for (let i = 0; i < 6; i++) await frame();
  console.log("painted");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
