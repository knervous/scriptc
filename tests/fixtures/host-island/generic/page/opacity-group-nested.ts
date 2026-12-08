// @window 800x500
// Opacity groups as a browser paints them, nested and with shadows on descendants: an element with opacity under 1 is
// painted whole (its own box shadow and outline, its descendants and their shadows, wherever they reach) and then
// composited at its opacity, as one image. #outer (opacity 0.5, white) at 20..140 x 40..120 holds #inner (opacity 0.5,
// blue) at 30..90 x 50..90, whose black box shadow lies 80px to its right, partly past #outer's box (110..170). The page
// is rgb(230,230,230).
//
// @pixel 50,70 179,179,242,255 blue at 0.5 over white, the whole at 0.5 over the page
// @pixel 125,70 179,179,179,255 the inner shadow at 0.5 over white, at 0.5 over the page
// @pixel 155,70 172,172,172,255 the inner shadow past #outer's box: black at 0.25 over the page
// @pixel 100,110 242,242,242,255 #outer's white alone at 0.5
// @pixel 200,70 230,230,230,255 the page
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.margin = "0";
const outer = box(document.body, "outer", "position:absolute;left:20px;top:40px;width:120px;height:80px;background:white;opacity:0.5");
box(outer, "inner", "position:absolute;left:10px;top:10px;width:60px;height:40px;background:rgb(0,0,255);opacity:0.5;box-shadow:80px 0 0 0 black");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
