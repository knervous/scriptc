// @native-only: class values in untyped code
// `class D extends Parent {}` in untyped code, where Parent is the page's Object or Error, chosen at run time (the shape zod v4 builds its schema classes with). The helper holds the untyped code.
import { run } from "./class-extends-page-constructor-helper.js";
console.log(run());
