// A closure-captured `let` that starts undefined, written after a falsy guard and read right after (Fluent UI's
// portal element factory appends the element it just created): the read sees the element.
import { run } from "./js-captured-let-assign-read-helper.js";
run((line: string) => console.log(line));
