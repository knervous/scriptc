// @native-any
// An element's inline style from untyped JavaScript (lib/style-methods.js): its methods read as functions and called.
import { read, write } from "./lib/style-methods.js";

const el = document.createElement("div");
el.style.color = "red";
document.body.appendChild(el);
console.log(read(el));
console.log(write(el));
