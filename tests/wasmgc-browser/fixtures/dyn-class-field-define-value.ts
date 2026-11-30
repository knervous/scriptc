// @native-only: engine dyn cannot marshal the class value its key dispatcher reads
// Object.defineProperty with a value (writable, enumerable and configurable) on a declared field of a JavaScript
// class instance replaces the field's value: the class's own methods, untyped reads, the descriptor, keys and JSON all
// see the new value, for a field holding a number or anything else, in a base class and a subclass, and after the
// field was deleted and defined again.
import { run } from "./dyn-class-field-define-value-helper.js";
run((line: string) => console.log(line));
