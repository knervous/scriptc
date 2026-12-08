// Builtin constructors as shorthand properties (`{ Map, Set }`) in untyped JavaScript (lib/ctor-shorthand.js): each
// property is the constructor itself, with its name, and constructs.
import { build, table } from "./lib/ctor-shorthand.js";

const t: any = table();
console.log(typeof t.Map, t.Map.name, t.Set.name, t.Promise.name, t.TypeError.name);
console.log(build("Map", [["k", 1]]).size, build("Set", [1, 2, 2]).size, build("TypeError", "shorthand").message);
