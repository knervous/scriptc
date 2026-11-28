// A cycle member's top level calls through the cycle into a module that
// already ran: the call works.
import { aye } from "./a.ts";
console.log(aye(5));
