// `Array.from({ length }, mapper?, thisArg?)` in untyped JavaScript (array-from-length.ts).
export function counted(n) {
  return Array.from({ length: n }, (_, i) => i * 2);
}
export function blank(n) {
  return Array.from({ length: n });
}
export function withThis(n, scale) {
  return Array.from({ length: n }, function (_, i) { return i * this.scale; }, { scale });
}
export function shorthandLength(length) {
  return Array.from({ length }, (v, i) => `${v}:${i}`);
}
export function badMapper(n) {
  return Array.from({ length: n }, 42);
}
