// Keys of every kind for weakmap-compiled-keys: a constructor whose objects the compiler may lay out as structs, one
// of them later given a new property (which converts it), and plain object and array literals.
export function Point(x, y) { this.x = x; this.y = y; }
export function points(n) { const out = []; for (let i = 0; i < n; i++) out.push(new Point(i, -i)); return out; }
export function widen(p) { p.extra = 1; return p; }
export function literal(i) { return { i, label: "k" + i }; }
export function list(i) { return [i, i + 1]; }
export function sealed() { return Object.seal({ s: 1 }); }
export function freeze(o) { return Object.freeze(o); }
