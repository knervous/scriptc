// A JavaScript field whose JSDoc declares a dictionary (`?Object<string, number>`) holds what the code stores in it, a
// string among the numbers too, as JavaScript does: the documentation is not checked entry by entry.
import { RenderRecord } from "./js-jsdoc-dictionary-field-helper.js";
const record = new RenderRecord();
console.log(record.describe());
console.log(record.update(["position", "interleaved", "uv"]).describe());
console.log(record.update(["normal"]).describe());
