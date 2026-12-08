// @window 400x300
// Layer effects: `--layer-effect-motion: reduce` at the root also stills a continuous rune trace (`rune(..., loop
// <period>)`, a line running round the element's silhouette for good, as a focus ring would). #early is made at the
// start and #late 45 frames later; running, the two lines would be at different points of their laps at the capture
// (0.7 of a 1.3s lap apart). Reduced, the two look alike. The page is rgb(230,230,230); #early at 30..170 x 60..160,
// #late at 230..370.
//
// @pixel 200,250 230,230,230,255 the page
// @layers-differ 24,54,152,112 #early
// @layers-differ 224,54,152,112 #late
// @layers-change 230,60,140,100 the trace drawn
// @layers-same 24,54,152,112 224,54 a still trace
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, left: number): void {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = `position:absolute;left:${left}px;top:60px;width:140px;height:100px;border-radius:16px;isolation:isolate;background:rgb(40,40,60);--layer-effect:rune(rgb(255 220 120), 3px, 1s, 4px, loop 1.3s)`;
  document.body.appendChild(div);
}

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-motion:reduce";
  document.body.style.margin = "0";
  box("early", 30);
  for (let i = 0; i < 45; i++) await frame();
  box("late", 230);
  for (let i = 0; i < 45; i++) await frame();
  console.log("still");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
