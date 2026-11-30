// @known-defect(engine,native,native-any): Object.prototype.toString of a typed Map or Set reached as an untyped value answers "[object Object]"; JavaScript answers "[object Map]" / "[object Set]"
// @known-defect-expect: stdout: [object Object] [object Object]
// Object.prototype.toString of a typed Map and Set seen as untyped values.
const tag = (v: unknown): string => Object.prototype.toString.call(v);
console.log(tag(new Map<string, number>([["a", 1]])), tag(new Set<number>([1])), tag([1]));
export {};
