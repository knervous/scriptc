// ES5 classes: constructor functions, a prototype chain made with Object.create, exported as a module's members.
function Base(n) { this.n = n; }
Base.prototype.hi = function () { return "base " + this.n; };
function Sub(n) { Base.call(this, n); }
Sub.prototype = Object.create(Base.prototype);
Sub.prototype.constructor = Sub;
function Solo(n) { this.n = n; }
export { Base, Sub, Solo };
