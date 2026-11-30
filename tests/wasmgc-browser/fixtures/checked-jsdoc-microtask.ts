// @options: {"experimentalCheckedJsdoc": true}
// The default-microtask reduction under experimentalCheckedJsdoc: the task finishes and the awaited work settles.
import { run } from "./checked-jsdoc-default-microtask-helper.js";
run((line: string) => console.log(line));
