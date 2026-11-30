// Number fields of JavaScript classes read through untyped receivers in number contexts, across receivers of the class, a subclass, another class, plain objects, untyped writes and a property delete.
import { run } from "./js-number-reads-untyped-receivers-helper.js";
console.log(run(undefined));
