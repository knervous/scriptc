// @native-any
// HTML-in-Canvas: changing a drawable canvas's child fires paint at the canvas, with the child in changedElements
// (lib/drawable-canvas-change.js).
import { run } from "./lib/drawable-canvas-change.js";

let reported = false;
run((line: string) => {
  if (reported) return;
  reported = true;
  console.log(line);
  window.close();
});
