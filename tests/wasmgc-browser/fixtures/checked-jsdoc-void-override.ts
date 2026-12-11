// @options: {"experimentalCheckedJsdoc": true}
// Checked JSDoc, JavaScript methods that return nothing (fallen off their end, or a bare `return;`) overriding one whose
// JSDoc return is a description, so untyped, with no override of the family returning a value (three.js's Node.update):
// each override returns undefined into the base's untyped slot.
import { run } from "./checked-jsdoc-void-override-helper.js";
run((line: string) => console.log(line));
