// `new Array(x)` and `Array(x)` with one argument in untyped JavaScript (array-length-constructor.ts).
export function repeated(count, text) {
  return new Array(count).fill(text).join(", ");
}
export function holes(count) {
  return new Array(count);
}
export function called(count) {
  return Array(count);
}
export function made(value) {
  return new Array(value);
}
