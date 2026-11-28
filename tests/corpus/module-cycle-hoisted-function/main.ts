// A function declaration is initialized when its module is linked, so a
// cycle member that runs first can call it. The call works until it
// reads a binding whose declaration has not run.
import { format } from "./format.ts";
console.log(format(3));
