// @native-only: the engine model refuses new properties and `delete` on a compiled class instance with TypeErrors of its own
// The same untyped member sites, with two more receivers of their usual class: one with an own property over a
// method, one whose field (read only by those sites) untyped code deleted.
import { sweep, changed } from "./js-class-site-receivers-helper.js";
console.log(sweep(changed));
