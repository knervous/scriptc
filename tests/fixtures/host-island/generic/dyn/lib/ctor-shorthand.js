// Builtin constructors as shorthand properties of an object literal in untyped JavaScript (ctor-global-shorthand.ts).
export function table() {
  return { Map, Set, Promise, TypeError };
}
export function build(name, seed) {
  const C = table()[name];
  return new C(seed);
}
