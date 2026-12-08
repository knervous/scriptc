// @window 400x300
// Compositor-layer guard: an opacity group with overlapping children. #group (will-change: opacity) fades from 1 to
// 0.5 over ten frames; its red and blue children overlap. A browser flattens the group, then fades it: where they
// overlap only blue shows, at half. Fading each child on its own would mix red into the overlap. The page is
// rgb(230,230,230); red is at 50..170 x 50..150, blue at 110..230 x 90..190.
//
// @pixel 140,120 115,115,242,255 half blue over the page where the children overlap
// @pixel 80,70 242,115,115,255 half red alone
// @pixel 200,170 115,115,242,255 half blue alone
// @pixel 300,250 230,230,230,255 the page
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
  const group = box(document.body, "group", "position:absolute;left:50px;top:50px;width:200px;height:150px;will-change:opacity");
  box(group, "a", "position:absolute;left:0;top:0;width:120px;height:100px;background:rgb(255,0,0)");
  box(group, "b", "position:absolute;left:60px;top:40px;width:120px;height:100px;background:rgb(0,0,255)");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 10; i++) {
    group.style.opacity = String(1 - i * 0.05);
    await frame();
  }
  for (const [x, y] of [[140, 120], [80, 70], [200, 170], [300, 250]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  for (let i = 0; i < 3; i++) await frame();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
