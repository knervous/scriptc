// @native-only: `delete` of a class instance's property from untyped code compiles on the native object model
// A call of a method that code may replace runs the compiled method directly while no prototype object of the class's
// family has changed and the instance has no property of the name (frontend/lowering/held-members.ts).
import { run } from "./js-class-held-methods-helper.js";
run((line: string) => console.log(line));
