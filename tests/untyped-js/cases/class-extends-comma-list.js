// A class whose extends clause is a comma list (esbuild's decorated subclasses) runs the list's assignments once and
// extends the list's last value.
class Base { constructor() { this.made = true; } }
function tag() { return "t"; }
var _dec, _dec2, _a;
var C = class extends (_a = Base, _dec = [tag], _dec2 = [tag, tag], _a) {
  get two() { return 2; }
};
console.log(typeof _dec, _dec && _dec.length, _dec2 && _dec2.length, _a === Base, new C().made, new C().two);
let n = 0;
var D = class extends (n++, Base) {};
console.log(n, new D() instanceof Base);
