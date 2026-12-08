// @window 400x300
// @inject click:300,70@40;click:150,30@42;click:20,280@44
// Compositor-layer effects, feedback: a liquid bar, a shockwave and a rune trace (the host's `--layer-effect`, drawn by
// a layer's composite). #bar is a track whose plain fill drops from 90% to 50% six frames in, with
// `--layer-effect-value: fill` following it: with layers on, the amount just lost shows as the drain trail (white, at
// full strength for the first half of its 30 s) between 50% and 90%. #panel runs a continuous rune trace in a ring
// 8 px inside its edge, and a click on it fires `hit` (`--layer-effect-trigger`), a shockwave from the click. Effects
// are decorative: hits and clicks find each element as with layers off, and outside the two boxes every pixel matches
// the capture with layers off. Each is a stacking context (isolation: isolate), as a layer must be. The page is
// rgb(230,230,230).
//
// @pixel 60,30 200,40,40,255 the bar's fill, short of the trail
// @pixel 20,280 230,230,230,255 the page
// @pixel 300,70 40,80,120,255 the panel's middle
// @pixel-layers 160,30 255,255,255,255 the drain trail between 50% and 90%
// @pixel-layers-changed 228,70 40,80,120,255 the rune ring 8 px inside the panel's left edge
// @layers-differ 19,19,202,22 #bar
// @layers-differ 219,19,162,102 #panel
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const bar = box(document.body, "bar", "position:absolute;left:20px;top:20px;width:200px;height:20px;background:rgb(30,30,40);isolation:isolate;--layer-effect:liquid(transparent, 0px, rgb(255 255 255), 30s);--layer-effect-value:fill 0.9");
  const fill = box(bar, "fill", "position:absolute;left:0;top:0;width:90%;height:20px;background:rgb(200,40,40)");
  const panel = box(document.body, "panel", "position:absolute;left:220px;top:20px;width:160px;height:100px;background:rgb(40,80,120);isolation:isolate;--layer-effect:shockwave(8px, 30px, 200px, 30s) rune(rgb(255 0 0), 4px, 1s, 6px, loop 2s)");
  let seq = 0;
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    downs.push(t.id !== "" ? `#${t.id}` : "page");
    if (t === panel) {
      seq++;
      panel.style.setProperty("--layer-effect-trigger", `hit ${e.clientX - 220}px ${e.clientY - 20}px ${seq}`);
    }
  });
  for (let i = 0; i < 6; i++) await frame();
  fill.style.width = "50%";
  bar.style.setProperty("--layer-effect-value", "fill 0.5");
  console.log(`hits ${hit(160, 30)} ${hit(60, 30)} ${hit(228, 70)} ${hit(300, 70)} ${hit(20, 280)}`);
  for (let i = 0; i < 80; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
