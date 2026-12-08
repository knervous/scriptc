// @window 400x300
// Layer effects at zero strength change no pixel (within 1 per channel): a shockwave of no amplitude fired, a relief, a
// foil and a theme each of strength 0, and a rune fired in a transparent colour. Every element carries text and a
// gradient, so a pass that is not neutral shows; the whole capture matches the one with layers off. The page is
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
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const cell = "position:absolute;width:100px;height:70px;isolation:isolate;border-radius:10px;font:14px sans-serif;color:white;background:linear-gradient(135deg,rgb(200,60,40),rgb(40,60,200))";
  box("shock", `${cell};left:20px;top:20px;--layer-effect:shockwave(0px);--layer-effect-trigger:hit 50% 50% 1`);
  box("relief", `${cell};left:140px;top:20px;--layer-effect:relief(0)`);
  box("foil", `${cell};left:260px;top:20px;--layer-effect:foil(4, 0)`);
  box("theme", `${cell};left:20px;top:120px;--layer-effect:theme(ember, 10px, rgb(255 120 40), rgb(60 10 6), 0)`);
  box("rune", `${cell};left:140px;top:120px;--layer-effect:rune(rgb(255 220 120 / 0), 2px);--layer-effect-trigger:ready 1`);
  for (let i = 0; i < 70; i++) await frame();
  console.log("neutral");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
