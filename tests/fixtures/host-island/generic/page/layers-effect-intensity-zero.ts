// @window 400x300
// Layer effects: the root's `--layer-effect-intensity: 0` turns every edge motif off: two themes at full strength, one
// fired, change no pixel (within 1 per channel); the whole capture matches the one with layers off. The page is
// rgb(230,230,230).
//
// @pixel 20,280 230,230,230,255 the page
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  div.textContent = id;
  document.body.appendChild(div);
  return div;
}

async function main(): Promise<void> {
  document.documentElement.style.cssText = "background:rgb(230,230,230);--layer-effect-intensity:0";
  document.body.style.margin = "0";
  const cell = "position:absolute;width:140px;height:90px;isolation:isolate;border-radius:12px;font:14px sans-serif;color:white;background:rgb(50,60,80)";
  box("ember", `${cell};left:30px;top:30px;--layer-effect:theme(ember, 12px);--layer-effect-trigger:hit 1`);
  box("water", `${cell};left:200px;top:30px;--layer-effect:theme(water, 12px);--layer-effect-value:level 1`);
  for (let i = 0; i < 70; i++) await frame();
  console.log("off");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
