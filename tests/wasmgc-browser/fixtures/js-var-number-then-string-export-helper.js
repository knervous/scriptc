// Untyped side of js-var-number-then-string-export.ts: a var that holds a number, then a string.
export function make() {
  var x = 1;
  return { set: function (v) { x = v; }, get: function () { return x; } };
}
