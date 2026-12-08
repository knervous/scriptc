// @native-any
// HTML-in-Canvas, content="drawable": the paint event's changedElements are the drawable elements whose rendering
// changed, at any depth under the canvas (lib/drawable-content-change.js).
import { run } from "./lib/drawable-content-change.js";

run((line: string) => console.log(line), () => window.close());
