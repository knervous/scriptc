// A program that redefines prototype members guards every class member it may reach. A guarded member keeps the runtime's
// prototype epoch at which it last found itself unreplaced and asks the prototype objects again only once the epoch has
// moved (frontend/lowering/redefined-members.ts, backend/wasmgc/dyn-object.ts SHAPE_GUARD), so each change of a prototype
// object, by any route, has to be seen by members that already ran.
// @native-only: `delete` of a prototype object's member compiles on the native object model
// @hits(native,native-any): ^\$obj\.guardView$
import { run } from "./js-class-prototype-epoch-helper.js";
run((line: string) => console.log(line));
