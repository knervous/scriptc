// A JavaScript subclass's accessor over a field its base class assigns: the base constructor's `this.x = x` runs the
// subclass setter, reads run its getter (named and through an untyped computed key), and the instance has no own `x`.
// The base class's own instances keep the data field.
import { run } from "./js-subclass-accessor-over-field-helper.js";
run((line: string) => console.log(line));
