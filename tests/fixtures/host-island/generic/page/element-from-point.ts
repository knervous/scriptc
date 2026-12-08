// @native-any
// @window 640x400
// document.elementFromPoint from untyped JavaScript (lib/element-from-point.js): a plain box, a drawable canvas's child
// hit where the page drew it (and not where it was laid out), the same child clipped, outside the viewport, and over
// nothing.
import { probe, scene } from "./lib/element-from-point.js";

const { canvas, child } = scene();
requestAnimationFrame(() => {
  for (const line of probe(canvas, child)) console.log(line);
  window.close();
});
