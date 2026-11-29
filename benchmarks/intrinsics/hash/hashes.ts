// main.ts's three hash functions, unchanged, for the threaded program (main.ts runs its benchmark at its top level,
// so it cannot be imported), with CRC-32 over a range and zlib's CRC-32 combine for the split. Original code,
// Apache-2.0; the algorithms' origins are in main.ts's header.
import { addWrap, mulWrap, rotl, addWrap64, mulWrap64, rotl64, join64, toUint32 } from "../../../packages/intrinsics/int.ts";
import type { Int32, Uint32, Uint64 } from "../../../packages/intrinsics/int.ts";

const P32_1 = 0x9e3779b1 | 0, P32_2 = 0x85ebca77 | 0, P32_3 = 0xc2b2ae3d | 0, P32_4 = 0x27d4eb2f | 0, P32_5 = 0x165667b1 | 0;
function u32le(b: Uint8Array, i: number): Int32 { return b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24); }

export function xxh32(b: Uint8Array, seed: number): Uint32 {
  const len = b.length;
  let i = 0, h: Int32;
  if (len >= 16) {
    let v1: Int32 = addWrap(addWrap(seed, P32_1), P32_2), v2: Int32 = addWrap(seed, P32_2), v3: Int32 = seed | 0, v4: Int32 = addWrap(seed, -P32_1);
    for (; i + 16 <= len; i += 16) {
      v1 = mulWrap(rotl(addWrap(v1, mulWrap(u32le(b, i), P32_2)), 13), P32_1);
      v2 = mulWrap(rotl(addWrap(v2, mulWrap(u32le(b, i + 4), P32_2)), 13), P32_1);
      v3 = mulWrap(rotl(addWrap(v3, mulWrap(u32le(b, i + 8), P32_2)), 13), P32_1);
      v4 = mulWrap(rotl(addWrap(v4, mulWrap(u32le(b, i + 12), P32_2)), 13), P32_1);
    }
    h = addWrap(addWrap(rotl(v1, 1), rotl(v2, 7)), addWrap(rotl(v3, 12), rotl(v4, 18)));
  } else h = addWrap(seed, P32_5);
  h = addWrap(h, len);
  for (; i + 4 <= len; i += 4) h = mulWrap(rotl(addWrap(h, mulWrap(u32le(b, i), P32_3)), 17), P32_4);
  for (; i < len; i++) h = mulWrap(rotl(addWrap(h, mulWrap(b[i]!, P32_5)), 11), P32_1);
  h = mulWrap(h ^ (h >>> 15), P32_2);
  h = mulWrap(h ^ (h >>> 13), P32_3);
  return toUint32(h ^ (h >>> 16));
}

const P64_1 = 0x9e3779b185ebca87n, P64_2 = 0xc2b2ae3d27d4eb4fn, P64_3 = 0x165667b19e3779f9n, P64_4 = 0x85ebca77c2b2ae63n, P64_5 = 0x27d4eb2f165667c5n;
function u64le(b: Uint8Array, i: number): Uint64 { return join64(u32le(b, i + 4), u32le(b, i)); }
function round64(acc: bigint, lane: bigint): Uint64 { return mulWrap64(rotl64(addWrap64(acc, mulWrap64(lane, P64_2)), 31), P64_1); }
function merge64(acc: bigint, v: bigint): Uint64 { return addWrap64(mulWrap64(acc ^ round64(0n, v), P64_1), P64_4); }

export function xxh64(b: Uint8Array, seed: bigint): Uint64 {
  const len = b.length;
  let i = 0, h: Uint64;
  if (len >= 32) {
    let v1: Uint64 = addWrap64(addWrap64(seed, P64_1), P64_2), v2: Uint64 = addWrap64(seed, P64_2), v3: Uint64 = addWrap64(seed, 0n), v4: Uint64 = addWrap64(seed, -P64_1);
    for (; i + 32 <= len; i += 32) {
      v1 = round64(v1, u64le(b, i)); v2 = round64(v2, u64le(b, i + 8));
      v3 = round64(v3, u64le(b, i + 16)); v4 = round64(v4, u64le(b, i + 24));
    }
    h = addWrap64(addWrap64(rotl64(v1, 1), rotl64(v2, 7)), addWrap64(rotl64(v3, 12), rotl64(v4, 18)));
    h = merge64(h, v1); h = merge64(h, v2); h = merge64(h, v3); h = merge64(h, v4);
  } else h = addWrap64(seed, P64_5);
  h = addWrap64(h, BigInt(len));
  for (; i + 8 <= len; i += 8) h = addWrap64(mulWrap64(rotl64(h ^ round64(0n, u64le(b, i)), 27), P64_1), P64_4);
  if (i + 4 <= len) { h = addWrap64(mulWrap64(rotl64(h ^ mulWrap64(join64(0, u32le(b, i)), P64_1), 23), P64_2), P64_3); i += 4; }
  for (; i < len; i++) h = mulWrap64(rotl64(h ^ mulWrap64(BigInt(b[i]!), P64_5), 11), P64_1);
  h = mulWrap64(h ^ (h >> 33n), P64_2);
  h = mulWrap64(h ^ (h >> 29n), P64_3);
  return h ^ (h >> 32n);
}

const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_TABLE[n] = c; }
export function crc32(b: Uint8Array): Uint32 {
  let c: Int32 = -1;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return toUint32(c ^ -1);
}


/** CRC-32 of b[start, end): crc32 of that subarray. A view keeps crc32's `i < b.length` loop, whose reads the
 * compiler proves in bounds; a loop to an arbitrary end checks every read and runs at half the speed. */
export function crc32Range(b: Uint8Array, start: number, end: number): Uint32 { return crc32(b.subarray(start, end)); }

// zlib's crc32_combine: the CRC-32 of A followed by B from crc(A), crc(B) and B's length, by applying len(B) zero
// bytes to crc(A) as GF(2) matrix powers.
function gf2Times(mat: number[], vec: number): number {
  let sum = 0;
  for (let i = 0; vec !== 0; i++, vec >>>= 1) if (vec & 1) sum ^= mat[i]!;
  return sum >>> 0;
}
function gf2Square(square: number[], mat: number[]): void { for (let n = 0; n < 32; n++) square[n] = gf2Times(mat, mat[n]!); }
export function crc32Combine(crc1: number, crc2: number, len2: number): number {
  if (len2 <= 0) return crc1;
  const even: number[] = [], odd: number[] = [];
  odd[0] = 0xedb88320;
  for (let n = 1, row = 1; n < 32; n++, row <<= 1) odd[n] = row;
  gf2Square(even, odd);
  gf2Square(odd, even);
  for (;;) {
    gf2Square(even, odd);
    if (len2 & 1) crc1 = gf2Times(even, crc1);
    len2 >>>= 1;
    if (len2 === 0) break;
    gf2Square(odd, even);
    if (len2 & 1) crc1 = gf2Times(odd, crc1);
    len2 >>>= 1;
    if (len2 === 0) break;
  }
  return (crc1 ^ crc2) >>> 0;
}

/** The GF(2) operator that appends `len` zero bytes to a CRC-32: crc32Combine(crc, 0, len) for every crc, as 32 columns.
 * With it, joining a chunk of that length is one matrix-vector product (combineWith). */
export function zeroOperator(len: number): number[] {
  const op: number[] = [];
  for (let i = 0; i < 32; i++) op[i] = crc32Combine((1 << i) >>> 0, 0, len);
  return op;
}
/** crc32Combine(crc1, crc2, len) for the `len` of `op`. */
export function combineWith(op: number[], crc1: number, crc2: number): number { return (gf2Times(op, crc1) ^ crc2) >>> 0; }
