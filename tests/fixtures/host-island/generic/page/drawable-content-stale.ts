// @native-any
// HTML-in-Canvas, content="drawable": the paint event lists only the canvas's drawable descendants as they stand
// when it fires (lib/drawable-content-stale.js).
import { run } from "./lib/drawable-content-stale.js";

run((line: string) => console.log(line), () => window.close());
