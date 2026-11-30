// A literal and a cloned regex handed to the page (a globalThis property) and read back through untyped code keep
// their identity.
// @ts-ignore: an untyped helper
import { probe } from "./dyn-regex-identity-helper.js";
console.log(probe(/t/));
