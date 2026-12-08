// A texture drawn on a 2D canvas: the engine's where the program has no page (bindings.json), the page's otherwise.
// `painted` is the stub's and stands for a render: the sum of the colours in its copy of the texture.
import { CanvasTexture, WebGPURenderer } from "three";

const renderer = new WebGPURenderer(), canvas = document.createElement("canvas");
console.log("new", typeof document, canvas.width, canvas.height);
canvas.width = 8;
canvas.height = 4;

function contextOf(from: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = from.getContext("2d");
  if (context === null) throw new Error("no 2D canvas");
  return context;
}
const context = contextOf(canvas);
context.fillStyle = "#000001";
context.fillRect(0, 0, 3, 2);
const texture = new CanvasTexture(canvas);
console.log("made", texture.image?.width, texture.image?.height, renderer.painted(texture));
context.fillStyle = "#010000";
context.fillRect(7, 3, 5, 5);
console.log("drawn again", renderer.painted(texture), contextOf(canvas) === context);
texture.needsUpdate = true;
console.log("updated", renderer.painted(texture));
canvas.width = 8;
texture.needsUpdate = true;
console.log("cleared", renderer.painted(texture));

// The canvas is read at the render, not when the texture is made or marked.
texture.needsUpdate = true;
context.fillStyle = "#000100";
context.fillRect(0, 0, 1, 1);
console.log("drawn after", renderer.painted(texture));
canvas.width = 2;
canvas.height = 3;
context.fillStyle = "#000002";
context.fillRect(0, 0, 2, 3);
texture.needsUpdate = true;
console.log("resized", renderer.painted(texture), texture.image?.width, texture.image?.height);
const offscreen = new OffscreenCanvas(4, 2), late = new CanvasTexture(offscreen), pen = offscreen.getContext("2d");
if (pen === null) throw new Error("no 2D canvas");
pen.fillStyle = "#000003";
pen.fillRect(0, 0, 4, 2);
console.log("offscreen", renderer.painted(late), late.image?.width, late.image?.height);
