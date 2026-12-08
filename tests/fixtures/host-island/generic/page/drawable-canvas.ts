// @native-any
// HTML-in-Canvas from untyped JavaScript (lib/drawable-canvas.js): the canvas methods and reflections, a positioned
// child laid out inside a drawable canvas, its default image size and canvas geometry, and requestPaint's paint event.
import { geometry, paint, painted, surface } from "./lib/drawable-canvas.js";

document.body.style.margin = "0";
const canvas = document.createElement("canvas");
canvas.style.cssText = "display:block;width:200px;height:100px";
document.body.appendChild(canvas);
for (const line of surface(canvas)) console.log(line);
const child = document.createElement("div");
child.style.cssText = "position:absolute;left:10px;top:20px;width:40px;height:30px";
canvas.appendChild(child);
canvas.addEventListener("paint", (event) => {
  console.log(painted(event));
  window.close();
});
requestAnimationFrame(() => {
  for (const line of geometry(canvas, child)) console.log(line);
  paint(canvas);
  requestAnimationFrame(() => undefined);
});
