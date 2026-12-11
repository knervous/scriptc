// Packages with no "exports" that ship a CommonJS "main" and an ES module "module" (as tsup builds @dnd-kit/geometry
// and @dnd-kit/state): a page program takes the ES module build, as the app's bundler does. The CommonJS build's
// `class extends (_a = import_base.Gauge, _a)` extends a member of a required package; the ES module build extends an
// imported class.
import { Dial } from "esmfield-derived";

const d = new Dial(5);
console.log(d.value, d.double, d.triple, d instanceof Dial);
