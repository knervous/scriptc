// @window 400x300
// `will-change: transform` makes its element a stacking context, so a z-index -1 child paints over the element's own
// background, as a browser shows it (the element's background is its stacking context's bottom). #parent (position
// relative, no z-index, will-change: transform, blue) is at 40..240 x 40..160; its child #under (position absolute,
// z-index -1, yellow) at 60..160 x 60..120. The page is rgb(230,230,230). (will-change-stacking checks the positive
// side: a z-index inside the context stays under a later sibling.)
//
// @pixel 100,90 250,200,0,255 the child over its parent's background
// @pixel 200,140 20,120,220,255 the parent alone
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.margin = "0";
const parent = box(document.body, "parent", "position:relative;left:40px;top:40px;width:200px;height:120px;background:rgb(20,120,220);will-change:transform");
box(parent, "under", "position:absolute;z-index:-1;left:20px;top:20px;width:100px;height:60px;background:rgb(250,200,0)");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
