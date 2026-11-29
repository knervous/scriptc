// @native-only: compiled class values (the engine lane keeps classes on the page)
// Function-local classes as values: each evaluation of the class is a distinct class object, with its own identity,
// statics and prototype; instanceof tells them apart; methods read the bindings they capture; a local class may extend
// another local class evaluated in the same call.
import { run } from "./dyn-class-local-values-helper.js";
for (const line of run()) console.log(line);
