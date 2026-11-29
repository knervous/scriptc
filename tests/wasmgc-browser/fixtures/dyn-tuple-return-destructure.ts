// @native-only: engine dyn has no dyn array destructuring (dynIterN)
// A fresh array literal returned by a plain function and destructured at once by its caller (`const [a, b] =
// f(...)`) reads its elements directly: values, fewer bindings than elements, holes, defaults, reads past the end,
// argument and body evaluation order and non-number elements and arguments all behave as
// JavaScript's.
import { run } from "./dyn-tuple-return-destructure-helper.js";
run((line: string) => console.log(line));
