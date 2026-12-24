// js-class-reader-receivers.ts with constructor structs on: an object of a compiled constructor is a plain object to a
// reader's front, which answers it, so the out-of-line body needs an arm neither for plain objects nor for these structs.
// @options: {"experimentalJsConstructorStructs":true}
// @native-only: experimentalJsConstructorStructs is a native-dyn compile option
import { run } from "./js-class-reader-ctor-structs-helper.js";
interface Box { size: number; name: string }
const box: Box = { size: 3, name: "box" };
class Typed { size = 6; name: string; constructor(name: string) { this.name = name; } }
run((line: string) => console.log(line), [box, new Typed("t"), [box]]);
