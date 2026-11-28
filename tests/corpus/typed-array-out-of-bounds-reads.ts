// Typed-array element reads at indexes the array has no element at: the
// length, past it, negative, fractional and NaN. Each reads undefined, which
// prints, converts to a string, boxes, tests and defaults as undefined, and
// becomes NaN in arithmetic. In-range reads beside them keep their values.

function report(name: string, n: number, read: (i: number) => number): void {
  const at = (i: number): string => {
    const v = read(i);
    const boxed: unknown = v;
    return `${v}|${String(v)}|${typeof v}|${v === undefined}|${v == null}|${v ?? "dflt"}|${v + 1}|${boxed === undefined}|${JSON.stringify([v])}`;
  };
  console.log(name, "in", at(0), at(n - 1));
  console.log(name, "len", at(n));
  console.log(name, "len+3", at(n + 3));
  console.log(name, "neg", at(-1), at(-n));
  console.log(name, "frac", at(0.5), at(1.25));
  console.log(name, "nan", at(NaN));
}

const i8 = new Int8Array([-1, 2, -3]);
report("Int8Array", i8.length, (i) => i8[i]!);
const u8 = new Uint8Array([1, 2, 255]);
report("Uint8Array", u8.length, (i) => u8[i]!);
const u8c = new Uint8ClampedArray([0, 128, 255]);
report("Uint8ClampedArray", u8c.length, (i) => u8c[i]!);
const i16 = new Int16Array([-300, 7, 32767]);
report("Int16Array", i16.length, (i) => i16[i]!);
const u16 = new Uint16Array([65535, 0, 9]);
report("Uint16Array", u16.length, (i) => u16[i]!);
const i32 = new Int32Array([-2147483648, 5, 2147483647]);
report("Int32Array", i32.length, (i) => i32[i]!);
const u32 = new Uint32Array([4294967295, 0, 17]);
report("Uint32Array", u32.length, (i) => u32[i]!);
const f32 = new Float32Array([0.1, -2.5, 3]);
report("Float32Array", f32.length, (i) => f32[i]!);
const f64 = new Float64Array([0.1, -2.5, 1e300]);
report("Float64Array", f64.length, (i) => f64[i]!);

// Direct reads at literal and computed indexes, outside any helper.
const bytes = new Uint8Array(4);
const past = bytes[bytes.length];
console.log("direct", past, bytes[-1], bytes[1.5], bytes[NaN], `${bytes[9]}`, String([bytes[9], bytes[0]]));
const missing: number | undefined = bytes[7];
console.log("annotated", missing, missing === undefined);
// Stored into another typed array, undefined converts to NaN, then 0.
const copy = new Uint8Array(1);
copy[0] = bytes[9]!;
const floats = new Float64Array(1);
floats[0] = bytes[9]!;
console.log("stored", copy[0], floats[0]);
