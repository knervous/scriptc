// @window 800x500
// An opacity group holds what its descendants paint wherever their transforms take them, as a browser paints it (an
// opacity group has no clip). #group (opacity 0.5, white) at 20..120 x 40..100 holds #moved (blue, 40x40 at the group's
// corner) translated 150px right, to 170..210 x 40..80, past the group's box and its layout overflow. The page is
// rgb(230,230,230).
//
// @pixel 190,60 115,115,242,255 the moved child at 0.5, past the group's box
// @pixel 60,90 242,242,242,255 the group's white at 0.5
// @pixel 40,60 242,242,242,255 the white where the child was laid out
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.margin = "0";
const group = box(document.body, "group", "position:absolute;left:20px;top:40px;width:100px;height:60px;background:white;opacity:0.5");
box(group, "moved", "position:absolute;left:0;top:0;width:40px;height:40px;background:rgb(0,0,255);transform:translate(150px, 0px)");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
