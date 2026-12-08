// @window 400x300
// @inject click:100,80@60;click:240,80@62;click:320,80@64;click:100,210@66;click:20,280@68
// Compositor-layer effects are decorative: what an element's effect hides or moves is still the element for hit
// testing, focus and the DOM. #gone is dissolved all the way (`dissolve(1)`), #half wiped half way from the left
// (`wipe(0.5, 90deg, 0px)`: its left half is gone), and #ripple runs a ripple that never ends over a striped
// background. With layers on, the page shows where #gone and #half's left half are; elementFromPoint and injected
// clicks find each element where its box is, with layers on and off. Outside the three boxes every pixel matches the
// capture with layers off. Each is a stacking context (isolation: isolate), as a layer must be. The page is
// rgb(230,230,230).
//
// @pixel 20,280 230,230,230,255 the page
// @pixel 200,150 230,230,230,255 the page between the boxes
// @pixel-layers 100,80 230,230,230,255 the dissolved element shows the page
// @pixel-layers 240,80 230,230,230,255 the wiped half
// @pixel-layers 320,80 0,160,0,255 the half not wiped
// @layers-differ 39,39,122,82 #gone
// @layers-differ 219,39,122,82 #half
// @layers-differ 39,169,122,82 #ripple
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  document.body.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const cell = "position:absolute;width:120px;height:80px;isolation:isolate";
  box("gone", `${cell};left:40px;top:40px;background:rgb(200,30,30);--layer-effect:dissolve(1)`);
  box("half", `${cell};left:220px;top:40px;background:rgb(0,160,0);--layer-effect:wipe(0.5, 90deg, 0px)`);
  box("ripple", `${cell};left:40px;top:170px;background:repeating-linear-gradient(90deg, rgb(20,120,220) 0px, rgb(20,120,220) 6px, rgb(250,250,250) 6px, rgb(250,250,250) 12px);--layer-effect:ripple(50% 50%, 6px, 24px, 120px, 1s infinite)`);
  const downs: string[] = [];
  document.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    downs.push(t.id !== "" ? `#${t.id}` : "page");
  });
  for (let i = 0; i < 6; i++) await frame();
  console.log(`hits ${hit(100, 80)} ${hit(240, 80)} ${hit(320, 80)} ${hit(100, 210)} ${hit(20, 280)}`);
  for (let i = 0; i < 80; i++) await frame();
  console.log(`clicks ${downs.join(" ")}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
