// @known-defect(engine,native,native-any): a Float32Array copy loop's scalar iterations (`for (…) d[i] = s[i]`) keep a signalling NaN's bits on WasmGC (an f32 load and store), where Node reads the element as a double, which quiets it (0x7f800001 becomes 0x7fc00001). JavaScript leaves the bits of a stored NaN implementation-defined; quiet NaNs and every other value copy exactly, and the SIMD128 loop steps (loop-simd.ts) quiet as Node does.
// @known-defect-expect: stdout: 7f800001 7fa00000
const hex = (x: number): string => (x >>> 0).toString(16).padStart(8, "0");
function copy(d: Float32Array, s: Float32Array): void { for (let i = 0; i < s.length; i++) d[i] = s[i]!; }
const bits = new Uint32Array([0x7f800001, 0x7fa00000, 0x7fc00001, 0xffc12345]), w = new Uint32Array(4);
// One element per call: too few for a vector step, so each copy is the scalar loop's.
for (let k = 0; k < 4; k++) {
  const s = new Float32Array(new Uint32Array([bits[k]!]).buffer), d = new Float32Array(1);
  copy(d, s);
  w[k] = new Uint32Array(d.buffer)[0]!;
}
console.log(hex(w[0]!), hex(w[1]!), hex(w[2]!), hex(w[3]!));
