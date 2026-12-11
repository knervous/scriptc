// Sloppy-mode functions (a CommonJS module) that read `arguments` beside named parameters and never show the aliasing
// between the two: no parameter is assigned, and `arguments` is only read (length, an element, a copy through an array
// method). They behave as in strict mode, so they compile.
function extend(target) {
  for (var i = 1; i < arguments.length; i++) {
    var source = arguments[i];
    for (var key in source) if (Object.prototype.hasOwnProperty.call(source, key)) target[key] = source[key];
  }
  return target;
}
function Hub() { this.handlers = {}; this.fired = 0; }
Hub.prototype.on = function (name, fn) { (this.handlers[name] || (this.handlers[name] = [])).push(fn); return this; };
Hub.prototype.off = function (name, fn) {
  if (arguments.length === 0) { this.handlers = {}; return this; }
  if (!fn) { delete this.handlers[name]; return this; }
  this.handlers[name] = (this.handlers[name] || []).filter(function (f) { return f !== fn; });
  return this;
};
Hub.prototype.emit = function (name) {
  var args = Array.prototype.slice.call(arguments, 1), list = this.handlers[name] || [];
  for (var i = 0; i < list.length; i++) { list[i].apply(null, args); this.fired++; }
  return list.length;
};
function joined(sep) { return [].join.call(arguments, sep + "") + " (" + arguments.length + ")"; }
function sloppyArguments() {
  var out = [JSON.stringify(extend({ a: 1 }, { b: 2 }, null, { c: 3 }))];
  var hub = new Hub(), seen = [];
  hub.on("x", function (a, b) { seen.push(a + b); });
  out.push(hub.emit("x", 1, 2), hub.emit("x", "a", "b"), seen.join(","), hub.fired);
  hub.off("x"); out.push(hub.emit("x", 3, 4));
  hub.on("y", function (v) { seen.push(v); }); hub.off(); out.push(hub.emit("y", 5));
  out.push(joined("-", "p", "q"));
  return out.join(" | ");
}
exports.sloppyArguments = sloppyArguments;
