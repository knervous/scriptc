// @window 400x300
// @native-any
// HTML-in-Canvas, content="drawable": hits go through each drawable element's geometry at any depth under the canvas,
// not only for the canvas's own children (lib/drawable-hit-nested.js). An application root that wraps its drawable
// layers in one div (as a mount boundary does) must be hittable where its layers are drawn.
import { run } from "./lib/drawable-hit-nested.js";

run((line: string) => console.log(line), () => window.close());
