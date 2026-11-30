// Object rest over untyped values of every kind: null and undefined throw a TypeError, primitives (a string spreads
// its indices), a class instance's own fields, an array's indices, and a cloned object, each through untyped code.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-object-rest-sources-helper.js";
for (const line of probe() as string[]) console.log(line);
