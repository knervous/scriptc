// An untyped local that holds a number, and arithmetic over such locals written to a field, stay unboxed in a default
// browser build (number shadows, backend/wasmgc/num-shadow.ts), and answer as JavaScript does when a value is no number.
import { run } from "./js-number-locals-default-helper.js";
run((line: string) => console.log(line));
