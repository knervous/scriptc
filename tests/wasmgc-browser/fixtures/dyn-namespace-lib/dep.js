// The module whose namespace the dyn-namespace-* fixtures' untyped helpers hold: a live `let`, a function that
// reassigns it, a constant, and a default export (dyn-namespace-class covers a class export).
export let count = 0;
export function bump() { count = count + 1; return count; }
export function twice(x) { return x * 2; }
export const label = "dep";
export default function greet(name) { return "hi " + name; }
