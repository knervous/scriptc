// @native-only: the engine model keeps the catch-binding narrowness fence (SC1063)
// A catch binding narrowed the way TypeScript-compiled libraries do (`error && typeof error === "object" && "name" in
// error && error.name === "..."`): compiled errors (a renamed one, a TypeError) and thrown
// primitives each answer the test as JavaScript does.
import { run } from "./js-catch-name-probe-helper.js";
run((line: string) => console.log(line));
