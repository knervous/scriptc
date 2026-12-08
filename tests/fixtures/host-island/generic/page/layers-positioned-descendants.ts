// @window 400x300
// Compositor-layer guard: positioned descendants of a promoted element whose containing block may be outside it. #root
// (position static, will-change: transform) sits in #wrap (position relative); its children are #abs (position
// absolute, z-index 1: lifted to the nearest stacking context, which #root is) and #fixed (position fixed). Where each
// is drawn and from which box it is placed is the document's to decide; a layer must draw them where the document does,
// and repaint them when they change: here their colours change after #root moved, and #root moves again after. A layer
// that measured a descendant's change in the document while painting it in its texture (or the reverse) shows the old
// colour. The probes keep to the page around the boxes; the harness compares the whole capture with layers off.
//
// @pixel 380,280 230,230,230,255 the page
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
  const wrap = box(document.body, "wrap", "position:relative;left:20px;top:20px;width:320px;height:220px;background:rgb(250,250,250)");
  const root = box(wrap, "root", "width:200px;height:100px;background:rgb(200,220,255);will-change:transform");
  const abs = box(root, "abs", "position:absolute;z-index:1;left:150px;top:120px;width:60px;height:40px;background:rgb(200,30,30)");
  const fixed = box(root, "fixed", "position:fixed;left:250px;top:200px;width:60px;height:40px;background:rgb(20,120,220)");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 5; i++) {
    root.style.transform = `translate(${i * 2}px, ${i}px)`;
    await frame();
  }
  abs.style.background = "rgb(0,160,0)";
  fixed.style.background = "rgb(250,200,0)";
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 6; i <= 10; i++) {
    root.style.transform = `translate(${i * 2}px, ${i}px)`;
    await frame();
  }
  const a = abs.getBoundingClientRect();
  const f = fixed.getBoundingClientRect();
  console.log(`abs at ${Math.round(a.left)},${Math.round(a.top)} fixed at ${Math.round(f.left)},${Math.round(f.top)}`);
  console.log(`hit abs ${hit(a.left + a.width / 2, a.top + a.height / 2)} fixed ${hit(f.left + f.width / 2, f.top + f.height / 2)}`);
  for (let i = 0; i < 3; i++) await frame();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
