// @native-any-only: a TypeScript module over plain JavaScript builds with --native-any
// `x instanceof F` in TypeScript, for F an ES5 class (a constructor function) declared in a JavaScript module, walks
// x's prototype chain as it does in the JavaScript (frontend/lowering/lower-exprs.ts): project-gen's TypeScript copy of
// a module that tests another module's ES5 classes.
import * as shapes from "./ts-instanceof-js-constructor-helper.js";
import { Square } from "./ts-instanceof-js-constructor-helper.js";
const made: any[] = shapes.some();
console.log(made.map((s) => [s instanceof shapes.Shape, s instanceof shapes.Square, s instanceof Square, s instanceof shapes.Circle].join(" ")).join(" | "));
console.log(made.filter((s) => s instanceof Square).length);
