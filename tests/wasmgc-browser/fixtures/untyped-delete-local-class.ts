// @native-only: engine dyn keeps a compiled class instance's shape
// `delete` in untyped code on an instance of a class declared inside a function, in a function that knows nothing of the
// class: an own method over the class's, a field, and a property added later.
import { run } from "./untyped-delete-local-class-helper.js";
run();
