// Typed arrays constructed through short aliases of their constructors, as minified bundles write them.
// Constructed before the aliases' declarations have run (functions called during the module's own initialization).
function makeLate() { return new LateF64(2); }
function makeLet() { return new LetU8(2); }
const attempt = (f) => { try { return String(f().length); } catch (e) { return e.name; } };
export const early = attempt(makeLate);
export const earlyLet = attempt(makeLet);
var F32 = Float32Array;
var LateF64 = Float64Array;
let LetU8 = Uint8Array;
var I32 = Int32Array;
var Swapped = Float32Array;
Swapped = Float64Array;
const show = (a) => Object.prototype.toString.call(a) + "(" + Array.from(a).join(",") + ")";
function allocate(n) { return new F32(n); }
function combine(out, a, b) {
  for (let i = 0; i < out.length; i++) out[i] = a[i] * 2 + b[i];
  return out;
}
export function run() {
  const out = [];
  const a = allocate(16), b = allocate(16);
  for (let i = 0; i < 16; i++) { a[i] = i + 0.5; b[i] = 16 - i; }
  const m = combine(allocate(16), a, b);
  out.push(show(m), m.length, m.byteLength, m instanceof F32, m instanceof Float32Array, F32 === Float32Array, m.constructor === F32);
  out.push(show(new F32([1, 2.5, 3])), show(new I32([7, -8.9, 2 ** 31])), show(new F32(new Float64Array([0.1, 0.2]))));
  // The swapped alias is assigned twice: whatever it holds constructs.
  out.push(show(new Swapped(2)), new Swapped(1) instanceof Float64Array);
  out.push(early, earlyLet, String(new LateF64(3).length));
  const sub = m.subarray(2, 4);
  sub[0] = 99;
  out.push(m[2], JSON.stringify(Array.from(sub)), JSON.stringify(new F32([1, 2])));
  try { new F32(-1); } catch (e) { out.push(e.name); }
  const k = new F32(2), map = new Map([[k, "first"]]);
  out.push(map.get(k), map.get(new F32(2)) === undefined);
  return out.join("\n");
}
