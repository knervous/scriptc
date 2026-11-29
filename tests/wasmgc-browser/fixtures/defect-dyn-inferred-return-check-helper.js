// Functions whose inferred return type is a number but which return any value an untyped argument gives
// (defect-dyn-inferred-return-check.ts).
export function passOn(x) { let n = 0; n = x; return n; }
export function holder() { let n = 0; return { put(x) { n = x; }, read() { return n; } }; }
