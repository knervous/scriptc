// @window 800x500
// An opacity group holds its positioned descendants whose containing block lies outside it, as a browser paints them:
// they stack in its stacking context and fade with it, wherever they are placed. #group (position static, opacity 0.5,
// white, 100x60) sits in #wrap (position relative, at 20,40); its child #abs (position absolute, blue) is placed by #wrap
// at 220..260 x 50..90, and its child #fixed (position fixed, green) by the viewport at 300..340 x 300..340. The page is
// rgb(230,230,230).
//
// @pixel 240,70 115,115,242,255 the absolute child at 0.5, outside the group's box
// @pixel 320,320 115,195,115,255 the fixed child at 0.5
// @pixel 60,70 242,242,242,255 the group's white at 0.5
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.margin = "0";
const wrap = box(document.body, "wrap", "position:relative;left:20px;top:40px;width:400px;height:100px");
const group = box(wrap, "group", "width:100px;height:60px;background:white;opacity:0.5");
box(group, "abs", "position:absolute;left:200px;top:10px;width:40px;height:40px;background:rgb(0,0,255)");
box(group, "fixed", "position:fixed;left:300px;top:300px;width:40px;height:40px;background:rgb(0,160,0)");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
