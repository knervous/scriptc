// @window 400x300
// Compositor-layer guard: elements asking for a layer effect that changes nothing. `--layer-effect` (the host's
// per-layer effects: an element with one is promoted, its texture drawn through the effect's shader in place of the
// plain blit) with no effect, a zero-strength glow, a dissolve and a wipe at progress 0 must leave the pixels as the
// document paints them (the harness compares the whole capture with layers off). The elements carry text, a rounded
// border and half-transparent parts, so straight and premultiplied alpha differ through the pass; one child repeats its
// parent's value by inheritance (its parent's effect only, never a second one). Hits are unchanged by effects. The page
// is rgb(230,230,230).
//
// @pixel 60,60 200,30,30,255 the no-effect box
// @pixel 160,60 115,195,115,255 half green over the page, zero-strength glow
// @pixel 260,60 20,120,220,255 dissolve at 0
// @pixel 60,170 250,200,0,255 wipe at 0
// @pixel 160,170 145,120,80,255 half yellow over blue, inherited
// @pixel 20,280 230,230,230,255 the page
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
function box(parent: HTMLElement, id: string, css: string, text: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  if (text !== "") div.textContent = text;
  parent.appendChild(div);
  return div;
}
function hit(x: number, y: number): string {
  const el = document.elementFromPoint(x, y);
  return el === null ? "null" : `${el.tagName}${el.id ? `#${el.id}` : ""}`;
}

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.cssText = "margin:0;font:13px sans-serif";
  // isolation: isolate makes each a stacking context, which a layer must be (will-change alone does not, in Blitz).
  const cell = "position:absolute;width:80px;height:80px;border-radius:12px;border:2px solid rgb(20,20,20);box-sizing:border-box;padding:4px;isolation:isolate";
  box(document.body, "none", `${cell};left:20px;top:20px;background:rgb(200,30,30);color:white;--layer-effect:none`, "none");
  box(document.body, "glow", `${cell};left:120px;top:20px;background:rgba(0,160,0,0.5);--layer-effect:glow(rgb(255 255 255 / 0.85), 12px, 0)`, "glow 0");
  box(document.body, "dissolve", `${cell};left:220px;top:20px;background:rgb(20,120,220);color:white;--layer-effect:dissolve(0)`, "dissolve 0");
  box(document.body, "wipe", `${cell};left:20px;top:130px;background:rgb(250,200,0);--layer-effect:wipe(0)`, "wipe 0");
  const parent = box(document.body, "parent", `${cell};left:120px;top:130px;width:180px;background:rgb(40,40,160);color:white;--layer-effect:dissolve(0)`, "");
  box(parent, "child", "position:absolute;left:20px;top:20px;width:60px;height:40px;background:rgba(250,200,0,0.5)", "");
  for (let i = 0; i < 6; i++) await frame();
  for (const [x, y] of [[60, 60], [160, 60], [260, 60], [60, 170], [160, 170], [20, 280]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
