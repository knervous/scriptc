// Untyped element reads the checker types `number | undefined` and code consumes as numbers: values, -0, NaN,
// Infinity, and reads past the end (undefined, then NaN in arithmetic) answer as JavaScript does.
import { Tally, show, shorten } from "./js-number-or-undefined-reads-helper.js";
const a = new Tally().set(1, 2, 3, 4), b = new Tally().set(-0, 0.5, NaN, Infinity), out = new Tally();
console.log(show(out.mix(a, a)));
console.log(show(out.mix(a, b)));
console.log(show(out.mix(new Tally().set(-0, 0, 0, -0), new Tally().set(1, 0, 0, 1))));
console.log(show(out.mix(shorten(new Tally()), a)));
console.log(out.past(), new Tally().past());
