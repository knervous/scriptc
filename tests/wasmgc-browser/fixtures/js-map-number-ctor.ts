// A primitive constructor passed as an array callback in JavaScript (`.map(Number)`, `.map(String)`, `.filter(Boolean)`):
// each call converts its element exactly as the constructor does (the index and array arguments are ignored).
import { run } from "./js-map-number-ctor-helper.js";
console.log(run("0, 0.5,1e1,x"));
