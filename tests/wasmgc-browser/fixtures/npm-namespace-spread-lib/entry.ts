// Untyped code copies a module namespace and a frozen object, both with symbol keys.
import { frozen, names } from "nsspread";
export function run(): void { console.log(names(), frozen()); }
