// Builtin constructors read as values in untyped JavaScript (ctor-globals.ts).
export function aggregate(errors) {
  return AggregateError(errors, "restoration failed");
}
export function plainError(message) {
  return TypeError(message);
}
export function pick(name) {
  return { Map: Map, Set: Set, WeakMap: WeakMap, WeakSet: WeakSet, Promise: Promise, RangeError: RangeError, AggregateError: AggregateError }[name];
}
export function isOf(value) {
  return [value instanceof Map, value instanceof Set, value instanceof Promise, value instanceof Error].join(" ");
}
