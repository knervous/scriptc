// @native-only: engine dyn has no dyn array destructuring (dynIterN)
// @options: {"npmStatic": ["tuplem"]}
// A package function typed by its declarations to return a number tuple, built as a fresh array literal and
// destructured at once by the package's callers, reads its elements directly: every position, holes, fewer bindings
// than elements, defaults that do and do not fire, and the callers' values match JavaScript's.
import { run } from "./npm-tuple-return-destructure-lib/entry.ts";
run();
