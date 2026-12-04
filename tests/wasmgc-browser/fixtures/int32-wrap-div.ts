// ToInt32 fast paths: (1) the inline ToInt32 takes any value strictly inside (-2^31, 2^31), fractions and -0
// included, by truncation; everything else (NaN, infinities, wider values) takes the exact reduction. (2) An int32
// loop copy holds a local the loop reads only through ToInt32 (bitwise operands, Math.imul) in an i32 slot even when
// its entry value is not an int32 (an FNV hash from 0x811c9dc5), and writes the double back only if the loop wrote it.
// (3) `(a / b) | 0` of an int32 `a` by an int32 literal other than 0 and -1 is the integer quotient.

const edges = [0, -0, 0.5, -0.5, 1.9, -1.9, 2147483647, 2147483647.5, -2147483648, -2147483648.5, 2147483648, -2147483649,
  4294967295, 4294967296, 4294967296.5, -4294967296, 1e10, -1e10, 1e300, -1e300, NaN, Infinity, -Infinity, 123456789.987];
console.log("toInt32:", edges.map((x) => x | 0).join(","));
console.log("toUint32:", edges.map((x) => x >>> 0).join(","));

function fnv(bytes: Int32Array, n: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < n; i++) h = Math.imul(h ^ (bytes[i]! & 255), 16777619);
  return h;
}
const data = new Int32Array(64);
for (let i = 0; i < data.length; i++) data[i] = (i * 37 + 11) & 255;
console.log("fnv:", fnv(data, 64), fnv(data, 1), fnv(data, 0), fnv(data, 0) === 0x811c9dc5, fnv(data, 64) >>> 0);

// Written only on some iterations; read after the loop as a plain number.
function sometimes(n: number, start: number): number {
  let h = start;
  for (let i = 0; i < n; i++) if (i % 3 === 2) h = (h ^ i) | 0;
  return h;
}
console.log("sometimes:", sometimes(0, 3000000000), sometimes(2, 3000000000), sometimes(3, 3000000000), sometimes(9, -3000000000.5), sometimes(9, 7));

// A loop that leaves early: the write-back still sees the last write.
function early(n: number): number {
  let h = 4000000000;
  for (let i = 0; i < n; i++) { h = Math.imul(h ^ i, 31); if (i === 4) break; }
  return h;
}
console.log("early:", early(0), early(3), early(100));

const dividends = [0, 1, 6, 7, 8, -1, -6, -7, -8, 13, -13, 2147483647, -2147483648, 1000000007, -999999999];
const quotients = (d: number) => dividends.map((a) => (a / d) | 0).join(",");
console.log("div 7:", quotients(7));
console.log("div -7:", quotients(-7));
console.log("div 1:", quotients(1));
console.log("div 2:", quotients(2));
console.log("div -1:", quotients(-1));
console.log("div 3:", quotients(3));
console.log("div 2147483647:", quotients(2147483647));
console.log("div -2147483648:", quotients(-2147483648));
console.log("zero over negative:", (0 / -5) | 0, Object.is((0 / -5) | 0, 0));
const unsigned = [0, 1, 4294967295, 2147483648, 3000000001];
console.log("udiv 2:", unsigned.map((u) => ((u >>> 0) / 2) | 0).join(","), "udiv 3:", unsigned.map((u) => ((u >>> 0) / 3) | 0).join(","));

function sumDiv(n: number): number { let s = 0; for (let i = 0; i < n; i++) s += (i / 7) | 0; return s; }
function sumDivNeg(n: number): number { let s = 0; for (let i = -n; i < n; i++) s += (i / -3) | 0; return s; }
console.log("loops:", sumDiv(1000), sumDivNeg(1000));
