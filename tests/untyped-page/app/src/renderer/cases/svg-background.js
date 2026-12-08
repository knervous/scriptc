// @ts-nocheck
// An SVG background repeats along the axes it is told to: run.mjs reads the painted pixels (PAINTED there).
const tile = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='20' height='10'><rect width='10' height='10' fill='#ff0000'/></svg>")}")`;
const box = document.createElement("div");
box.style.cssText = "position:fixed;left:0;top:0;width:100px;height:40px;z-index:99999;background-color:#0000ff;background-repeat:repeat-x;background-position:left bottom";
box.style.backgroundImage = tile;
document.body.appendChild(box);
console.log(getComputedStyle(box).backgroundRepeat);
// An outline inside the box paints over the box's content.
const outlined = document.createElement("div");
outlined.style.cssText = "position:fixed;left:120px;top:0;width:40px;height:40px;z-index:99999;background-color:#0000ff;outline:2px solid #00ff00;outline-offset:-2px";
outlined.innerHTML = "<div style='height:40px;background-color:#ff0000'></div>";
document.body.appendChild(outlined);
