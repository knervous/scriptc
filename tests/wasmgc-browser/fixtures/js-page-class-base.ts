// @native-only: page-class bases are a native dyn lowering (the engine model keeps the refusal)
// A JavaScript class extending a page class (the page's CustomEvent, through Tabster's `typeof CustomEvent !==
// "undefined" ? CustomEvent : function () {}`), and subclasses of it: `new` builds the page's own event with the
// subclass's prototype and fields, so dispatchEvent delivers it and instanceof holds at every level.
import { run } from "./js-page-class-base-helper.js";
run((line: string) => console.log(line));
