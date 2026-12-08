// @ts-nocheck
// Box shadows have sharp edges without blur and half their blur as the deviation, and a gradient is read at the pixel's center: run.mjs reads the painted pixels (PAINTED there).
const ground = document.createElement("div"), at = (left, width, more) => `<div style="position:absolute;left:${left}px;top:10px;width:${width}px;height:40px;background:#ffffff;${more}"></div>`;
ground.style.cssText = "position:fixed;left:720px;top:0;width:180px;height:60px;z-index:99999;overflow:hidden;background:#ffffff";
ground.innerHTML = at(5, 20, "box-shadow:inset 1px 0 0 #ff0000") + at(40, 20, "box-shadow:0 0 0 2px #0000ff") + at(90, 40, "box-shadow:0 0 10px #000000") + at(160, 10, "background:linear-gradient(90deg,#000000,#ffffff)");
document.body.appendChild(ground);
console.log(getComputedStyle(ground.children[0]).boxShadow);
