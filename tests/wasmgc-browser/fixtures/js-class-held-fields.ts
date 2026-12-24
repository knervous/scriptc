// @native-only: `delete` of a class instance's property from untyped code compiles on the native object model
// A typed read of a JavaScript class's own field asks the instance's property bag whether a delete removed it. For a field
// every construction defines, one flag answers while the program has deleted nothing (frontend/lowering/held-members.ts).
import { run } from "./js-class-held-fields-helper.js";
run((line: string) => console.log(line));
