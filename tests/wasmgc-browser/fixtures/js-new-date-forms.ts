// @native-only: the engine dyn model has no lowering of date.nativeNew (JavaScript new Date)
// The forms of `new Date` in JavaScript (none, milliseconds, string, parts, copy) build the page's own Date.
import { run } from "./js-new-date-forms-helper.js";
run((line: string) => console.log(line));
