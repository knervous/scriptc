// @window 400x300
// An element with opacity does not clip its children: one that reaches past its box shows there, in the group's
// opacity, as a browser paints it. The document clips the group to its border box (blitz-paint's opacity layer), so
// the overflow is missing (a known difference, found by the compositor-layer guards: layers-nested keeps inside the
// box). #group (opacity 0.5, yellow) is at 40..160 x 40..120; its child #over (cyan) at 120..260 x 80..140, past the
// group's right and bottom edges. The page is rgb(230,230,230).
//
// @pixel 80,60 242,215,115,255 half yellow
// @pixel 140,100 115,215,215,255 half cyan inside the group's box
// @pixel 200,100 115,215,215,255 half cyan right of the group's box
// @pixel 140,130 115,215,215,255 half cyan below the group's box
// @pixel 300,200 230,230,230,255 the page
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.margin = "0";
const group = box(document.body, "group", "position:absolute;left:40px;top:40px;width:120px;height:80px;background:rgb(255,200,0);opacity:0.5");
box(group, "over", "position:absolute;left:80px;top:40px;width:140px;height:60px;background:rgb(0,200,200)");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
