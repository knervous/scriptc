// @window 800x500
// An opacity group inside an overflow clip fades its positioned descendants placed from outside the clip, and the clip
// does not cut them, as a browser paints them. Blitz paints such a descendant from its containing block, unfaded, as it
// cannot paint it in the group without the clip (a known difference). #wrap (position relative, at 20,40) holds #clip
// (overflow hidden, 100x60), which holds #group (opacity 0.5, white, 100x60); the group's child #abs (position
// absolute, blue) is placed by #wrap at 220..260 x 50..90, outside the clip. The page is rgb(230,230,230).
//
// @pixel 240,70 115,115,242,255 the absolute child at 0.5, outside the clip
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
const clip = box(wrap, "clip", "width:100px;height:60px;overflow:hidden");
const group = box(clip, "group", "width:100px;height:60px;background:white;opacity:0.5");
box(group, "abs", "position:absolute;left:200px;top:10px;width:40px;height:40px;background:rgb(0,0,255)");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
