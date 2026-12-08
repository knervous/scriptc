// @window 400x300
// Compositor-layer guard: promoted elements nested in promoted elements. #outer (will-change: transform, blue) moves;
// #inner inside it (will-change: opacity, yellow) is half transparent, so it and everything in it composite as one
// group at 0.5; #deep inside that (will-change: transform, cyan) moves. A layer tree that applied the opacity per
// layer, or lost a nested layer's offset, gives other colours. The page is rgb(230,230,230); #outer ends at 60..300 x
// 50..230, #inner at 80..200 x 70..150, #deep at 150..190 x 110..140. (#deep stays inside #inner's box: the document
// clips an opacity group's overflow today, which a browser does not: the pin opacity-overflow.)
//
// @pixel 100,90 145,120,80,255 half yellow over blue
// @pixel 170,125 20,120,180,255 half cyan over blue
// @pixel 195,125 145,120,80,255 half yellow right of the cyan
// @pixel 270,60 40,40,160,255 blue alone
// @pixel 100,200 40,40,160,255 blue alone, below
// @pixel 50,45 230,230,230,255 the page where blue began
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
  const outer = box(document.body, "outer", "position:absolute;left:40px;top:40px;width:240px;height:180px;background:rgb(40,40,160);will-change:transform");
  const inner = box(outer, "inner", "position:absolute;left:20px;top:20px;width:120px;height:80px;background:rgb(250,200,0);opacity:0.5;will-change:opacity");
  const deep = box(inner, "deep", "position:absolute;left:60px;top:40px;width:40px;height:30px;background:rgb(0,200,200);will-change:transform");
  for (let i = 0; i < 3; i++) await frame();
  for (let i = 1; i <= 10; i++) {
    outer.style.transform = `translate(${i * 2}px, ${i}px)`;
    deep.style.transform = `translate(${i}px, 0px)`;
    await frame();
  }
  for (const [x, y] of [[100, 90], [170, 125], [195, 125], [270, 60], [50, 45]]) console.log(`hit ${x},${y} ${hit(x, y)}`);
  console.log(`inner opacity ${getComputedStyle(inner).opacity}`);
  for (let i = 0; i < 3; i++) await frame();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
