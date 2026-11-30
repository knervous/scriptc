// Untyped side of closure-envs-strings.ts: strings received from and handed back to typed code.
export function echo(v) { return v; }
export function describe(v) { return typeof v + ":" + v + ":" + (v === "label") + ":" + (v == 42) + ":" + String(v).length; }
export function makeKey(a, b) { return a + b; }
