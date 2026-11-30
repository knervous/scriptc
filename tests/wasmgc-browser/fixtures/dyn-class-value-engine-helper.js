// Untyped: a class held as a value, and a member read of an ordinary object.
import { Box } from "./dyn-namespace-lib/shapes.js";
export function probe() { const C = [Box][0]; const o = { k: 1 }; return o.k + " " + typeof C + " " + new C(2).v; }
