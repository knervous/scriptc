// Object rest over untyped values: own enumerable string and symbol keys except the listed ones, in property order;
// getters run once, in order; non-enumerable and inherited keys skipped; a computed excluded key; a fresh plain object.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-object-rest-helper.js";
for (const line of probe() as string[]) console.log(line);
