// A function declaration of an import cycle member is callable before the member's body runs; the call throws Node's
// ReferenceError once it reads a const whose declaration has not run.
import { format } from "./cycle-hoisted-lib/format.ts";
console.log(format(3));
