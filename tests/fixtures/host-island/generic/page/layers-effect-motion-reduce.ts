// @window 400x300
// Layer effects: `--layer-effect-motion: reduce` at the root freezes every edge motif to a still frame. Each row holds
// two elements with the same theme (ember: pulsing cracks; water: moving ripples and sheen; smoke: drifting), the left
// one made at the start and the right one 45 frames later; an effect's clock starts when its element is first seen,
// so with motion the two would be at different points of it at the capture. Frozen, each pair looks alike. The page is
// rgb(230,230,230); rows at 15..95, 110..190 and 205..285; the left column at 30..170, the right at 230..370.
//
// @pixel 200,150 230,230,230,255 the page between the columns
// @layers-differ 26,11,148,88 ember, early
// @layers-differ 226,11,148,88 ember, late
// @layers-differ 26,106,148,88 water, early
// @layers-differ 226,106,148,88 water, late
// @layers-differ 26,201,148,88 smoke, early
// @layers-differ 226,201,148,88 smoke, late
// @layers-change 230,15,140,80 ember drawn
// @layers-change 230,110,140,80 water drawn
// @layers-change 230,205,140,80 smoke drawn
// @layers-same 26,11,148,88 226,11 ember still
// @layers-same 26,106,148,88 226,106 water still
// @layers-same 26,201,148,88 226,201 smoke still
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function row(motif: string, left: number, top: number): void {
  const div = document.createElement("div");
  div.id = `${motif}-${left}`;
  div.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:140px;height:80px;box-sizing:border-box;padding:24px;border-radius:12px;isolation:isolate;background:rgb(50,60,80);color:white;font:14px sans-serif;--layer-effect:theme(${motif}, 12px);--layer-effect-value:level 1`;
  div.textContent = motif;
  document.body.appendChild(div);
}

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-motion:reduce";
  document.body.style.margin = "0";
  const rows: [string, number][] = [["ember", 15], ["water", 110], ["smoke", 205]];
  for (const [m, top] of rows) row(m, 30, top);
  for (let i = 0; i < 45; i++) await frame();
  for (const [m, top] of rows) row(m, 230, top);
  for (let i = 0; i < 45; i++) await frame();
  console.log("still");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
