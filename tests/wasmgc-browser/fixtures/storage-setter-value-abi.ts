// A class whose methods read and write DataView storage at a record index (a layout view's accessors). A setter takes
// the index and the value to store; callers pass int32 indexes with double values, fractional and NaN indexes, and
// offsets past the end (DataView throws RangeError). Every stored and read value must equal Node's.
class Records {
  readonly view: DataView;
  constructor(bytes: Uint8Array) { this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  getA(i: number): number { return this.view.getFloat32(i * 16, true); }
  setA(i: number, v: number): void { this.view.setFloat32(i * 16, v, true); }
  getB(i: number): number { return this.view.getInt32(i * 16 + 4, true); }
  setB(i: number, v: number): void { this.view.setInt32(i * 16 + 4, v, true); }
  setC(i: number, v: number): void { this.view.setFloat64(i * 16 + 8, v * 2, true); }
  getC(i: number): number { return this.view.getFloat64(i * 16 + 8, true); }
}
const num = (v: number): string => (Object.is(v, -0) ? "-0" : String(v));
const r = new Records(new Uint8Array(16 * 6));
for (let i = 0; i < 6; i++) { r.setA(i, i / 3); r.setB(i, i * 1e9); r.setC(i, -i * 0.25); }
for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) { r.setA(i, r.getA(i) + 0.1); r.setB(i, r.getB(i) + k); r.setC(i, r.getC(i) - 1); }
let out = "";
for (let i = 0; i < 6; i++) out += `${num(r.getA(i))}/${r.getB(i)}/${num(r.getC(i))} `;
console.log(out);
r.setA(1.5, 7); r.setB(0.25, 3.9); r.setC(NaN, -0);
console.log(num(r.getA(1.5)), r.getB(0.25), num(r.getC(0)), num(r.getA(NaN)));
for (const i of [6, -1, 5.99, 2 ** 31]) {
  try { r.setB(i, 1); console.log("set", i, "ok", r.getB(i)); } catch (e) { console.log("set", i, (e as Error).name); }
}
