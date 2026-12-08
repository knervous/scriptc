// @window 400x300
// An element's opacity fades its box shadow and its outline with it, as a browser paints them (opacity applies to the
// element's whole painting). blitz-paint draws the outer box shadow and the outline outside the opacity group, so
// they show at full strength around a half-transparent element (a known difference, found by the compositor-layer
// review: the layers keep such an element in place while it fades, since a texture faded would differ). #faded (opacity
// 0.5, white) at 60..180 x 60..140 casts a black shadow 40px right and down, with no blur, and has a 10px red
// outline 10px out. The page is rgb(230,230,230).
//
// @pixel 200,170 115,115,115,255 the half shadow beside and below the element
// @pixel 120,100 242,242,242,255 the half white element
// @pixel 55,100 242,115,115,255 the half red outline left of the element
function box(parent: HTMLElement, id: string, css: string): HTMLElement {
  const div = document.createElement("div");
  div.id = id;
  div.style.cssText = css;
  parent.appendChild(div);
  return div;
}

document.documentElement.style.background = "rgb(230,230,230)";
document.body.style.margin = "0";
box(document.body, "faded", "position:absolute;left:60px;top:60px;width:120px;height:80px;background:white;opacity:0.5;box-shadow:40px 40px 0 0 black;outline:10px solid rgb(255,0,0);outline-offset:0px");
requestAnimationFrame(() => requestAnimationFrame(() => {
  console.log("painted");
  window.close();
}));
