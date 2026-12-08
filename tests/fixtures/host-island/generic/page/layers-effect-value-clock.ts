// @window 400x300
// Layer effects (the host's `--layer-effect`): a changed value (`--layer-effect-value`) or a fired trigger
// (`--layer-effect-trigger`) never restarts the effect's clock, as a change of `--layer-effect` itself does. #valued and
// #triggered each run a short ripple (gone after 150 ms) over stripes; a second in, #valued's value `level` changes and
// #triggered's `ready` fires again, and the window closes in that same task, so the capture is the first frame after
// them. A restarted clock shows a new ripple there; the clock run on shows the elements plain: the whole capture matches
// the one with layers off. The page is rgb(230,230,230).
//
// @pixel 20,280 230,230,230,255 the page
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  document.body.appendChild(div);
  return div;
}

function stripes(el: HTMLElement): void {
  // Solid 6px blue bars 12px apart (child boxes, whole pixels: a repeating gradient's hard stops land a pixel apart
  // between the document's paints of a region and of the window).
  for (let x = 0; x < 140; x += 12) {
    const bar = document.createElement("div");
    bar.style.cssText = `position:absolute;left:${x}px;top:0;width:6px;height:100%;background:rgb(20,60,220)`;
    el.appendChild(bar);
  }
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const cell = "position:absolute;width:140px;height:100px;isolation:isolate;background:white;--layer-effect:ripple(50% 50%, 12px, 48px, 2400px, 150ms)";
  const valued = box("valued", `${cell};left:40px;top:40px;--layer-effect-value:level 0`);
  stripes(valued);
  const triggered = box("triggered", `${cell};left:220px;top:40px;--layer-effect-trigger:ready 1`);
  stripes(triggered);
  for (let i = 0; i < 60; i++) await frame();
  valued.style.setProperty("--layer-effect-value", "level 1 50ms");
  triggered.style.setProperty("--layer-effect-trigger", "ready 2");
  console.log("changed");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
