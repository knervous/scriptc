// @window 400x300
// Layer effects: an edge motif draws only in its band (`theme(<motif>, 10px)`: the outer 10px inside the silhouette),
// never over the element's text, with motion, roused (`level 1`) and fired (a `hit` trigger brightens it). Each of the
// five motifs is on a 120x110 element with 12px round corners, 24px of padding and a line of text in its content box;
// only the strips along each edge (the band and 3px past it either side) may differ from the run with layers off: the
// padding box and the text inside must match it, and probes inside the padding box keep the element's colour. The
// page is rgb(230,230,230); the cells are at 10, 140 and 270 x 15..125, and at 10 and 140 x 165..275.
//
// @pixel 330,220 230,230,230,255 the page
// @pixel 30,35 50,60,80,255 steel: inside the padding box, past the band
// @pixel 110,105 50,60,80,255 steel: inside the padding box, past the band
// @pixel 160,35 50,60,80,255 ember: inside the padding box, past the band
// @pixel 240,105 50,60,80,255 ember: inside the padding box, past the band
// @pixel 290,35 50,60,80,255 lantern: inside the padding box, past the band
// @pixel 370,105 50,60,80,255 lantern: inside the padding box, past the band
// @pixel 30,185 50,60,80,255 smoke: inside the padding box, past the band
// @pixel 110,255 50,60,80,255 smoke: inside the padding box, past the band
// @pixel 160,185 50,60,80,255 water: inside the padding box, past the band
// @pixel 240,255 50,60,80,255 water: inside the padding box, past the band
// @layers-differ 7,12,126,16 steel: top strip
// @layers-differ 7,112,126,16 steel: bottom strip
// @layers-differ 7,12,16,116 steel: left strip
// @layers-differ 117,12,16,116 steel: right strip
// @layers-differ 137,12,126,16 ember: top strip
// @layers-differ 137,112,126,16 ember: bottom strip
// @layers-differ 137,12,16,116 ember: left strip
// @layers-differ 247,12,16,116 ember: right strip
// @layers-differ 267,12,126,16 lantern: top strip
// @layers-differ 267,112,126,16 lantern: bottom strip
// @layers-differ 267,12,16,116 lantern: left strip
// @layers-differ 377,12,16,116 lantern: right strip
// @layers-differ 7,162,126,16 smoke: top strip
// @layers-differ 7,262,126,16 smoke: bottom strip
// @layers-differ 7,162,16,116 smoke: left strip
// @layers-differ 117,162,16,116 smoke: right strip
// @layers-differ 137,162,126,16 water: top strip
// @layers-differ 137,262,126,16 water: bottom strip
// @layers-differ 137,162,16,116 water: left strip
// @layers-differ 247,162,16,116 water: right strip
// @layers-change 10,15,120,10 steel drawn
// @layers-change 140,15,120,10 ember drawn
// @layers-change 270,15,120,10 lantern drawn
// @layers-change 10,165,120,10 smoke drawn
// @layers-change 140,165,120,10 water drawn
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const cells: [string, number, number][] = [["steel", 10, 15], ["ember", 140, 15], ["lantern", 270, 15], ["smoke", 10, 165], ["water", 140, 165]];
  for (const [motif, left, top] of cells) {
    const div = document.createElement("div");
    div.id = motif;
    div.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:120px;height:110px;box-sizing:border-box;padding:24px;border-radius:12px;isolation:isolate;background:rgb(50,60,80);color:white;font:14px sans-serif;--layer-effect:theme(${motif}, 10px);--layer-effect-value:level 1;--layer-effect-trigger:hit 50% 50% 1`;
    div.textContent = `${motif} text`;
    document.body.appendChild(div);
  }
  for (let i = 0; i < 40; i++) await frame();
  for (const [motif] of cells) document.getElementById(motif)!.style.setProperty("--layer-effect-trigger", "hit 50% 50% 2");
  for (let i = 0; i < 6; i++) await frame();
  console.log("banded");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
