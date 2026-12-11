// An arrow inside a plain JavaScript function reads the function's receiver (JavaScript's lexical `this`), whichever
// way the function was called and wherever the arrow runs.
import { more, run } from "./js-arrow-this-receiver-helper.js";
await run((line: string) => console.log(line));
await more((line: string) => console.log(line));
