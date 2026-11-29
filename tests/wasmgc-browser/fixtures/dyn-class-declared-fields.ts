// @native-only: the engine lane refuses deleting a compiled class instance's field
// Fields a JavaScript class declares in its body exist from construction: writes in its methods keep the instance's
// own keys, their order, `in` and hasOwnProperty, JSON and Object.keys as JavaScript has them, including after a
// delete (named or computed) and a rewrite, in a subclass, and with a field initializer that writes other fields first.
import { run } from "./dyn-class-declared-fields-helper.js";
run((line: string) => console.log(line));
