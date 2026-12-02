// @native-only: the engine model refuses computed destructuring keys that do not fold to one property name (SC1031)
// Object destructuring of an untyped value with computed keys that are runtime values: symbols held in module
// variables, a string and a number variable. Each key reads its property, and a rest beside them leaves exactly those
// keys out (a symbol by identity, the number as its string), keeping the other symbol- and string-keyed properties.
import { run } from "./js-destructure-runtime-keys-helper.js";
run((line: string) => console.log(line));
