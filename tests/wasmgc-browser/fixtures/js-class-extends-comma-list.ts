// A class whose extends clause is a comma list (esbuild's decorated subclasses: `class extends (_a = Base, _dec = [d], _a)`)
// runs the list's assignments once, when the class evaluates, and extends the list's last value.
import { report } from "./js-class-extends-comma-list-lib/classes.js";
console.log(report());
