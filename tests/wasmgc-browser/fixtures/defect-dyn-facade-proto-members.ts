// @known-defect(native, native-any): through a compiled object literal's page facade, `toString` is not the page's Object.prototype.toString
// @known-defect-expect: stdout: toString:false
// A compiled object literal handed to page code: the Object.prototype members the page reads through it (toString,
// hasOwnProperty, valueOf, isPrototypeOf, propertyIsEnumerable, toLocaleString) are the page's own functions, as for
// a JavaScript object literal.
const h: any = globalThis;
const o: any = { n: 1, label: "x" };
console.log(h.auditProtoMembers(o));
console.log(h.auditProtoMembers({}));
