// A double tested for being an int32 (int32-test.ts) and reduced to one: the test's candidate comes from the low bits of a
// biased sum, so every double that is no int32 must still take the other path: fractions, -0 where it matters, NaN, the
// infinities, and integers whose low 32 bits look like an index.
const edges: number[] = [0, -0, 1, -1, 0.5, -0.5, 1.5, 2.5, 3, 4, 7.999999, 2147483646, 2147483647, 2147483647.5, 2147483648, 2147483649,
  -2147483648, -2147483648.5, -2147483649, 4294967295, 4294967296, 4294967297, 4294967299, 8589934594, -4294967295, -4294967296, -4294967299,
  2 ** 51, 2 ** 51 + 2, 2 ** 52 + 1, 2 ** 53 - 1, 2 ** 53, 2 ** 53 + 2, -(2 ** 53) + 1, 2 ** 62 + 2 ** 12, 2 ** 63 - 1024, 2 ** 63, 2 ** 63 + 2048, -(2 ** 63),
  -(2 ** 63) - 2048, 2 ** 64 + 4096, 2 ** 84, 1e21, 1e300, -1e300, 5e-324, NaN, Infinity, -Infinity, 6755399441055744, -6755399441055744, 6755399441055745];
const show = (x: number): string => Object.is(x, -0) ? "-0" : String(x);

// ToInt32 and ToUint32.
const bits = (x: number): number => x | 0;
const unsigned = (x: number): number => x >>> 0;
for (const x of edges) console.log("int", show(x), bits(x), unsigned(x), ~x, x << 1, x >> 1, x & 255, Math.clz32(x), Math.imul(x, 3));

// An index held as a double, into each kind of list.
const list: number[] = [10, 11, 12, 13, 14], words: string[] = ["a", "b", "c", "d", "e"], floats = new Float32Array([0.5, 1.5, 2.5, 3.5, 4.5]), bytes = new Uint8Array([1, 2, 3, 4, 5]);
const untyped: any = [20, "x", 22, null, 24], untypedFloats: any = floats, text = "hello", key: any = { 0: "zero", 1: "one", 3: "three", "1.5": "half", "-1": "minus", "4294967296": "big", NaN: "nan" };
const at = (i: number): string => [list[i], words[i], floats[i], bytes[i], untyped[i], untypedFloats[i], text[i], text.charCodeAt(i), text.charAt(i), key[i]].map((v) => String(v)).join(" ");
for (const x of edges) console.log("at", show(x), at(x));
const write = (i: number): string => { const a = [1, 2, 3], f = new Float64Array(3), u: any = [1, 2, 3]; if (i >= 0 && i < 3 && i === Math.floor(i)) { a[i] = 9; u[i] = "w"; } f[i] = 7; return `${a.join()} ${f.join()} ${u.join()}`; };
for (const x of edges) console.log("write", show(x), write(x));

// Numbers as keys and text.
const counts = new Map<number, string>(); for (const x of edges) counts.set(x, show(x));
console.log(counts.size, counts.get(0), counts.get(4294967296), counts.get(NaN), counts.get(3), counts.get(3.5));
for (const x of [0, -0, 9, 10, 1023, 1024, 65536, 123456789, 2147483647, 2147483648, -1, 0.1, 1e21]) console.log(`${x}`, "" + x, String(x).length);

// A switch over numbers and remainders of integers.
const kind = (x: number): string => { switch (x) { case 0: return "zero"; case 1: return "one"; case 2: return "two"; case 3: return "three"; case -1: return "minus one"; case 2147483647: return "max"; default: return "other"; } };
for (const x of edges) console.log("switch", show(x), kind(x), show(x % 7), show(x % -3), show(x % 0.5));

// DataView: an offset is truncated (-0.5 is 0), NaN is 0, anything outside throws; both byte orders.
const store = new Uint8Array(32), view = new DataView(store.buffer, 4, 20);
for (let i = 0; i < 32; i++) store[i] = (i * 37 + 200) & 255;
const attempt = (read: () => number): string => { try { return show(read()); } catch (e) { return e instanceof RangeError ? "RangeError" : "other"; } };
for (const o of [0, -0, 1, 3, 1.9, -0.5, -1, NaN, 12, 12.5, 13, 16, 17, 18, 19, 20, 4294967296, 4294967297, 2 ** 53, Infinity, -Infinity])
  console.log("view", show(o), attempt(() => view.getUint8(o)), attempt(() => view.getInt8(o)), attempt(() => view.getUint16(o)), attempt(() => view.getUint16(o, true)), attempt(() => view.getInt16(o, false)),
    attempt(() => view.getInt16(o, true)), attempt(() => view.getUint32(o)), attempt(() => view.getUint32(o, true)), attempt(() => view.getInt32(o)), attempt(() => view.getInt32(o, true)),
    attempt(() => view.getFloat32(o)), attempt(() => view.getFloat32(o, true)), attempt(() => view.getFloat64(o)), attempt(() => view.getFloat64(o, true)));
const orders = [true, false];
for (const little of orders) {
  let sum = 0;
  for (let o = 0; o + 8 <= 20; o++) sum += view.getUint16(o, little) + view.getInt32(o, little) + view.getInt16(o + 1.5, little);
  console.log("order", little, sum);
}
const target = new Uint8Array(16), out = new DataView(target.buffer), dump = (): string => target.join();
for (const v of edges) {
  out.setUint16(0, v); out.setInt16(2, v, true); out.setUint32(4, v); out.setInt32(8, v, true); out.setFloat32(12, v);
  console.log("set", show(v), dump());
}
for (const o of [0.5, -0.9, NaN, 14, 15, -1, 4294967296]) console.log("set at", show(o), attempt(() => { out.setUint16(o, 0x1234); return 1; }), attempt(() => { out.setFloat64(o, 1.5); return 1; }), attempt(() => { out.setFloat64(o, 2.5, true); return 1; }), dump());

// A record read through a cursor that is a field.
class Cursor {
  at = 0;
  readonly view: DataView;
  constructor(view: DataView) { this.view = view; }
  u16(): number { const v = this.view.getUint16(this.at); this.at += 2; return v; }
  f32(): number { const v = this.view.getFloat32(this.at, true); this.at += 4; return v; }
  half(): number { const v = this.view.getUint8(this.at); this.at += 0.5; return v; }
}
const cursor = new Cursor(view); let total = 0;
for (let i = 0; i < 2; i++) { total += cursor.u16(); cursor.f32(); total += cursor.half() + cursor.half(); }
console.log(total, cursor.at, attempt(() => cursor.f32()), attempt(() => cursor.f32()), cursor.at);

// Clamped bytes round half to even.
const clamped = new Uint8ClampedArray(4);
for (const v of [0.5, 1.5, 2.5, 254.5, 253.5, 255, 256, -1, 0.49999, NaN, Infinity]) { clamped[1] = v; console.log("clamp", v, clamped[1]); }
