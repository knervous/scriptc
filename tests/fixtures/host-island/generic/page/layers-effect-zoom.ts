// @window 400x300
// Layer effects: an effect's lengths are the element's own CSS px, so `zoom` scales them with the rest of the element.
// Motion is reduced at the root (a still frame). #zoomed is 60x40 at `zoom: 3` with an 8px edge motif: 180x120 in the
// window at 30,30, its band 24px deep. Bands kept at 8px in the window draw nothing 12px in. #zoomed's middle, past the
// band, stays plain.
//
// @pixel 5,5 230,230,230,255 the page
// @pixel 120,90 50,60,80,255 #zoomed's middle
// @layers-differ 26,26,188,30 #zoomed's top strip
// @layers-differ 26,124,188,30 #zoomed's bottom strip
// @layers-differ 26,26,30,128 #zoomed's left strip
// @layers-differ 184,26,30,128 #zoomed's right strip
// @layers-change 70,40,100,5 the band 10 to 15px in
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-motion:reduce";
  document.body.style.margin = "0";
  const div = document.createElement("div");
  div.style.cssText = "position:absolute;left:10px;top:10px;width:60px;height:40px;zoom:3;isolation:isolate;background:rgb(50,60,80);--layer-effect:theme(steel, 8px)";
  document.body.appendChild(div);
  for (let i = 0; i < 30; i++) await frame();
  const r = div.getBoundingClientRect();
  console.log(`${r.left},${r.top} ${r.width}x${r.height}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
