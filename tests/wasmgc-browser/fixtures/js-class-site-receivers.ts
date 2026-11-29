// Untyped member sites whose receivers are mostly one class, then other receivers: a subclass, an unrelated class
// with the same members, a plain object, an own property over a method, primitives and null.
import { sweep } from "./js-class-site-receivers-helper.js";
console.log(sweep());
