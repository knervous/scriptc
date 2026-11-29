// @native-only: engine dyn has no dyn array destructuring (dynIterN)
// A replaced array iterator is what destructuring asks, also for a fresh tuple returned by a plain function.
import { run } from "./defect-dyn-destructure-patched-iterator-helper.js";
run((line: string) => console.log(line));
