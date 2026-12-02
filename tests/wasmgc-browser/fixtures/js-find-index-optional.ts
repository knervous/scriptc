// @native-only: the engine dyn model has no dynIterN for the destructuring callbacks (unrelated to the find result)
// Indexing the result of `find` on an array of string pairs in JavaScript (`waves.find(([v]) => v === w)[1]`, as
// A UI renderer's instrument example does): a found entry indexes as an array, and a miss throws a TypeError.
import { run } from "./js-find-index-optional-helper.js";
run((line: string) => console.log(line));
