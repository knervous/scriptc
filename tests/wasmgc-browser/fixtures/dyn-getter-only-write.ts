// A strict-mode write to an accessor property that has no setter throws V8's TypeError.
import { attempt } from "./dyn-getter-only-write-helper.js";

console.log(attempt());
