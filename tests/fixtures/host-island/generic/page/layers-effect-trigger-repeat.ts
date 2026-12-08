// @window 400x300
// Layer effects: a trigger fires again when its sequence number changes, at the same origin as before. #again and
// #once run a shockwave (`shockwave(...)`: a ring from each `hit` trigger) over stripes, each holding `hit 50% 50% 1`
// from the start (fired when first seen). A second in, both rings are gone; #again's trigger becomes `hit 50% 50% 2`
// (the same place, the next number) and #once's stays, and four frames later the window closes: #again shows a new
// ring, #once is plain (the whole capture matches the one with layers off there). The page is rgb(230,230,230).
//
// @pixel 20,280 230,230,230,255 the page
// @layers-differ 36,36,148,108 #again (a displaced edge reaches a pixel past the element)
// @layers-change 40,40,140,100 #again's second ring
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
  const cell = "position:absolute;width:140px;height:100px;isolation:isolate;background:white;--layer-effect:shockwave(10px, 40px, 600px, 300ms);--layer-effect-trigger:hit 50% 50% 1";
  const again = box("again", `${cell};left:40px;top:40px`);
  stripes(again);
  stripes(box("once", `${cell};left:220px;top:40px`));
  for (let i = 0; i < 60; i++) await frame();
  again.style.setProperty("--layer-effect-trigger", "hit 50% 50% 2");
  for (let i = 0; i < 4; i++) await frame();
  console.log("fired");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
