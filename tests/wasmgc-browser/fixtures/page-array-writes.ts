// @native-only: engine dyn has no typed call of a page function that answers an interface
// A write to a typed array the page made (a channel of an audio buffer, an image's pixels, a callback's outputs), behind
// an interface of the program's, reaches the page's array: single elements, the methods that write, loops, the array
// held, passed, stored and captured, and views of it. Each line is what the page then sees in its arrays.
import { run } from "./page-array-writes-lib/entry.ts";
await run();
