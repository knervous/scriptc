// A module var read before its initializer ran holds undefined there; typeof says so.
function early() { return typeof table; }
export const before = early();
var table = { a: 1, b: 2 };
export const after = early();
