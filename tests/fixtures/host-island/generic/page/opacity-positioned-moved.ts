// @window 800x500
// An opacity group's positioned descendant placed from outside it shows, faded, wherever a transform moves it, as a
// browser paints it. #group (position static, opacity 0.5, white, 100x60) sits in #wrap (position relative, at 20,40);
// its child #abs (position absolute, blue, 40x40) is placed by #wrap at 220..260 x 50..90, then translated 200px right
// two frames in, to 420..460. The page is rgb(230,230,230).
//
// @pixel 440,70 115,115,242,255 the absolute child at 0.5, where it moved
// @pixel 240,70 230,230,230,255 the page where it was
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}
const frame = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function main(): Promise<void> {
  document.documentElement.style.background = "rgb(230,230,230)";
  document.body.style.margin = "0";
  const wrap = box(document.body, "wrap", "position:relative;left:20px;top:40px;width:400px;height:100px");
  const group = box(wrap, "group", "width:100px;height:60px;background:white;opacity:0.5");
  const abs = box(group, "abs", "position:absolute;left:200px;top:10px;width:40px;height:40px;background:rgb(0,0,255)");
  for (let i = 0; i < 3; i++) await frame();
  abs.style.transform = "translate(200px, 0px)";
  for (let i = 0; i < 3; i++) await frame();
  console.log("moved");
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
