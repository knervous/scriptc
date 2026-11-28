// @exit: 1
// The cycle runs derived.ts first: its class statement reads the base
// class in its extends clause before base.ts declared it, an uncaught
// ReferenceError, after the earlier reads of the class value report it
// inside a try.
import { Base } from "./base.ts";
console.log("main", new Base().kind());
