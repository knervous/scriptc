// @window 800x500
// An element with opacity under 1 and overflow hidden, as a browser paints it: its box shadow and outline lie outside
// the overflow clip (which clips its content only) and fade with it; a child reaching past its padding box is clipped
// there. #faded (opacity 0.5, overflow hidden, white) at 40..160 x 40..120 has an 8px red outline (32..40 on the left),
// a black box shadow 30px right and down (70..190 x 70..150), and a blue child at 120..220 x 80..180, clipped to
// 120..160 x 80..120. The page is rgb(230,230,230).
//
// @pixel 36,80 242,115,115,255 the outline at 0.5
// @pixel 175,140 115,115,115,255 the shadow past the box at 0.5
// @pixel 140,100 115,115,242,255 the child inside the clip at 0.5
// @pixel 140,140 115,115,115,255 the shadow under the child's clipped part
// @pixel 200,170 230,230,230,255 the child's clipped part past the shadow: the page
// @pixel 80,60 242,242,242,255 the white at 0.5
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.margin = "0";
const faded = box(document.body, "faded", "position:absolute;left:40px;top:40px;width:120px;height:80px;background:white;opacity:0.5;overflow:hidden;outline:8px solid rgb(255,0,0);box-shadow:30px 30px 0 0 black");
box(faded, "child", "position:absolute;left:80px;top:40px;width:100px;height:100px;background:rgb(0,0,255)");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
