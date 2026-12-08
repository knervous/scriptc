// @window 400x300
// Compositor-layer guard: z-index and stacking contexts around a promoted element. #a (z-index 1, will-change:
// transform, red) moves 10px right and down; inside its stacking context #a-neg (z-index -1, yellow) paints over #a's
// background and past its edge, and #a-top (z-index 100, purple) stays under #b (z-index 2, blue), a sibling of #a: a
// z-index inside a stacking context never lifts its element above the context's siblings. #c (z-index 0, green) is
// under #a. A layer that took #a's subtree out of its stacking context, or drew it above #b, gives other colours. The
// page is rgb(230,230,230); #a ends at 50..250 x 50..200, #a-neg at 200..300 x 150..230, #a-top at 170..290 x
// 70..130, #b at 200..350 x 30..130, #c at 20..140 x 150..250.
//
// @pixel 60,60 200,30,30,255 #a alone
// @pixel 220,170 250,200,0,255 #a-neg over #a's background
// @pixel 270,170 250,200,0,255 #a-neg past #a's edge
// @pixel 180,100 120,0,160,255 #a-top
// @pixel 250,100 20,120,220,255 #b over #a-top
// @pixel 100,180 200,30,30,255 #a over #c
// @pixel 30,230 0,160,0,255 #c alone
// @pixel 45,45 230,230,230,255 the page where #a began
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
  const a = box(document.body, "a", "position:absolute;left:40px;top:40px;width:200px;height:150px;background:rgb(200,30,30);z-index:1;will-change:transform");
  box(a, "a-neg", "position:absolute;left:150px;top:100px;width:100px;height:80px;background:rgb(250,200,0);z-index:-1");
  box(a, "a-top", "position:absolute;left:120px;top:20px;width:120px;height:60px;background:rgb(120,0,160);z-index:100");
  box(document.body, "b", "position:absolute;left:200px;top:30px;width:150px;height:100px;background:rgb(20,120,220);z-index:2");
  box(document.body, "c", "position:absolute;left:20px;top:150px;width:120px;height:100px;background:rgb(0,160,0);z-index:0");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 10; i++) {
    a.style.transform = `translate(${i}px, ${i}px)`;
    await frame();
  }
  for (const [x, y] of [[60, 60], [220, 170], [270, 170], [180, 100], [250, 100], [100, 180], [30, 230]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  for (let i = 0; i < 3; i++) await frame();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
