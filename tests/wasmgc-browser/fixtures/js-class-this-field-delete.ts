// @native-only: the engine lane refuses deleting a compiled class instance's field
// A JavaScript class deleting its own declared fields through `this` (and another instance of its class) with a
// constant key: reads answer undefined afterwards, `in` and the keys stop listing them, and a later write brings the
// field back as a new own property, last in key order.
import { run } from "./js-class-this-field-delete-helper.js";
run((line: string) => console.log(line));
