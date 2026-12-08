// Globals the program makes itself: `declare global { var x }` and `globalThis.x = ...`, as a file that stands in for a
// page does. Each starts as undefined, and every module sees the one variable.
import "./page.ts";
import { draw } from "./use.ts";

console.log(draw("a canvas"), typeof drawingPage, globalThis.drawingPage === drawingPage);
console.log(typeof late, globalThis.late === undefined, globalThis.late ?? "not yet");
globalThis.late = "now";
console.log(late, late?.length, typeof late);
visits += 1;
globalThis.visits = visits * 10;
console.log(visits, globalThis.visits);
