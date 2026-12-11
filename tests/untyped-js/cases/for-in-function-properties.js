// @ts-nocheck
// for-in over a function that reaches untyped code (test262's propertyHelper.js runs `for (var x in obj)` over the
// functions it checks) visits the function's own enumerable properties (an expando, a static) and none of `prototype`,
// `name`, `length` or a property defined non-enumerable; a builtin function has none.
function keysOf(value) {
  const out = [];
  for (const key in value) out.push(key);
  return out;
}
function f() {}
f.extra = 1;
f.other = "two";
Object.defineProperty(f, "hidden", { value: 3, enumerable: false });
console.log(keysOf(f).join(","));
console.log(keysOf(Promise.reject).length, keysOf(Math.max).length, keysOf(function () {}).length);
