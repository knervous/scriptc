import { expect, test } from "vitest";
import { wasmGcHostImports } from "./host.js";

// A compiled typed array crosses to the page as a view over the module memory's resizable buffer. A platform method
// that refuses such views (WebGL's texImage2D, bufferData, uniform*v) gets a fixed-length copy for the call, whose
// bytes go back afterwards; page JavaScript keeps the identity view.
const resizable = new (ArrayBuffer as unknown as new (n: number, o: { maxByteLength: number }) => ArrayBuffer)(65536, { maxByteLength: 65536 * 4 });
const isResizable = (b: ArrayBufferLike): boolean => (b as { resizable?: boolean }).resizable === true;
const state = { memory: { buffer: resizable, toResizableBuffer: () => resizable } } as never;
const host = wasmGcHostImports({}, state).host as Record<string, (...a: unknown[]) => unknown>;
const view = (base: number, len: number) => host["bytes.toJs"]!({}, 0, base, len) as Uint8Array;

/** A stand-in for a WebIDL method: it refuses views over resizable buffers before doing anything, and it prints as
 * native code (a bound function does). */
const platform = (calls: string[]) => function (this: unknown, v: Uint8Array, fill?: number) {
  if (isResizable(v.buffer)) throw new TypeError("The provided ArrayBufferView value must not be resizable.");
  calls.push(`call ${Array.from(v).join(",")}`);
  if (fill !== undefined) v.fill(fill);
  return v.length;
}.bind(null);

test("a refusing platform method gets a copy, and an out-parameter's bytes reach compiled memory", () => {
  const calls: string[] = [];
  const f = platform(calls);
  const v = view(64, 4);
  v.set([1, 2, 3, 4]);
  expect(host["js.apply"]!(f, null, [v])).toBe(4);
  expect(host["js.apply"]!(f, null, [v, 9])).toBe(4);
  expect(Array.from(new Uint8Array(resizable, 64, 4))).toEqual([9, 9, 9, 9]);
  expect(calls).toEqual(["call 1,2,3,4", "call 1,2,3,4"]);
});

test("page JavaScript is called once, with the identity view", () => {
  const seen: unknown[] = [];
  const v = view(128, 2);
  const page = (x: unknown) => { seen.push(x); throw new TypeError("page code's own error"); };
  expect(() => host["js.apply"]!(page, null, [v])).toThrow("page code's own error");
  expect(seen).toEqual([v]);
  expect(seen[0]).toBe(v);
});

test("a platform constructor that refuses resizable views constructs from a copy", () => {
  class Image { constructor(readonly data: Uint8Array) { if (isResizable(data.buffer)) throw new TypeError("resizable"); } }
  const Bound = Image.bind(null) as unknown as typeof Image;
  const v = view(256, 3);
  v.set([5, 6, 7]);
  const made = host["js.construct"]!(Bound, [v]) as Image;
  expect(Array.from(made.data)).toEqual([5, 6, 7]);
  expect(isResizable(made.data.buffer)).toBe(false);
});

test("a platform constructor that refuses resizable views among its parts constructs from copies", () => {
  // Blob and File take a sequence of BufferSources: the views sit one level down, in the parts array.
  class Parts {
    readonly bytes: number[] = [];
    constructor(parts: unknown[], readonly options?: { type?: string }) {
      for (const part of parts) {
        if (typeof part === "string") { this.bytes.push(part.length); continue; }
        const v = part as Uint8Array;
        if (isResizable(v.buffer)) throw new TypeError("Failed to construct 'Blob': The provided ArrayBufferView value must not be resizable.");
        this.bytes.push(...Array.from(v));
      }
    }
  }
  const Bound = Parts.bind(null) as unknown as typeof Parts;
  const v = view(512, 3), w = view(520, 2);
  v.set([1, 2, 3]);
  w.set([8, 9]);
  const made = host["js.construct"]!(Bound, [[v, "ab", w], { type: "image/vnd.radiance" }]) as Parts;
  expect(made.bytes).toEqual([1, 2, 3, 2, 8, 9]);
  expect(made.options?.type).toBe("image/vnd.radiance");
  // Learned: the next construction copies at once, and the compiled bytes are untouched.
  v.set([4, 5, 6]);
  expect((host["js.construct"]!(Bound, [[v]]) as Parts).bytes).toEqual([4, 5, 6]);
  expect(Array.from(new Uint8Array(resizable, 512, 3))).toEqual([4, 5, 6]);
});

// Compiled storage's buffer, as untyped compiled code reads it (`x.buffer`, `x.byteOffset`), and the views a
// typed-array or DataView constructor builds over it (`new U8(x.buffer, x.byteOffset, n)` through the page's
// constructor): the pair addresses x's own bytes, and the views alias them.
const F32 = 7, U8 = 0;
const v8Error = (f: () => unknown): string => { try { f(); return "no error"; } catch (e) { return `${(e as Error).name}: ${(e as Error).message}`; } };
const hostError = (f: () => unknown): string => v8Error(f);

test("a compiled array's buffer and byteOffset address its own bytes, a subarray's too", () => {
  const owner = {};
  const v = host["bytes.toJs"]!(owner, F32, 4096, 8) as Float32Array;
  v.set([1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5]);
  const buffer = host["js.get"]!(v, "buffer") as Uint8Array, offset = host["js.get"]!(v, "byteOffset") as number;
  expect([offset, buffer.byteLength]).toEqual([0, 32]);
  expect(Array.from(new Float32Array(buffer.slice(offset, offset + 32).buffer))).toEqual([1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5]);
  expect(host["js.get"]!(v, "buffer")).toBe(buffer);
  const sub = host["bytes.toJs"]!({}, F32, 4096 + 8, 4) as Float32Array;
  host["bytes.viewOffset"]!(sub, 8);
  const sb = host["js.get"]!(sub, "buffer") as Uint8Array, so = host["js.get"]!(sub, "byteOffset") as number;
  expect(so).toBe(8);
  expect(Array.from(new Float32Array(sb.slice(so, so + 16).buffer))).toEqual([3.5, 4.5, 5.5, 6.5]);
});

test("a constructor given that buffer views the same bytes, with V8's range errors", () => {
  const v = host["bytes.toJs"]!({}, F32, 8192, 4) as Float32Array;
  v.set([10, 20, 30, 40]);
  const buffer = host["js.get"]!(v, "buffer");
  const f32 = host["js.construct"]!(Float32Array, [buffer, 4, 2]) as Float32Array;
  expect(Array.from(f32)).toEqual([20, 30]);
  f32[0] = 25;
  expect(v[1]).toBe(25);
  // The view reads the same pair: its offset from the storage's start, and the storage's buffer.
  expect([host["js.get"]!(f32, "byteOffset"), host["js.get"]!(f32, "buffer")]).toEqual([4, buffer]);
  expect((host["js.construct"]!(Uint32Array, [buffer]) as Uint32Array).length).toBe(4);
  const dv = host["js.construct"]!(DataView, [buffer, 8]) as DataView;
  dv.setFloat32(0, 33, true);
  expect([dv.byteLength, v[2]]).toEqual([8, 33]);
  const same = new ArrayBuffer(16);
  for (const args of [[2], [0, 5], [20], [-1], [1.5, 1]] as unknown[][])
    expect(hostError(() => host["js.construct"]!(Float32Array, [buffer, ...args]))).toBe(v8Error(() => Reflect.construct(Float32Array, [same, ...args])));
  for (const args of [[20], [0, 99], [8, 9]] as unknown[][])
    expect(hostError(() => host["js.construct"]!(DataView, [buffer, ...args]))).toBe(v8Error(() => Reflect.construct(DataView, [same, ...args])));
});

test("a view built over that buffer re-enters compiled code as a view of the same storage", () => {
  const key = {};
  const v = host["bytes.toJs"]!(key, F32, 12288, 4) as Float32Array;
  const buffer = host["js.get"]!(v, "buffer");
  const f32 = host["js.construct"]!(Float32Array, [buffer, 8, 2]);
  expect([host["bytes.storageOf"]!(f32, F32), host["bytes.storageOf"]!(f32, U8), host["bytes.storageOffset"]!(f32)]).toEqual([key, null, 8]);
  // compiled code's DataView is its bytes: a DataView over storage enters as a u8 view.
  const dv = host["js.construct"]!(DataView, [buffer, 4, 4]);
  expect([host["bytes.isKind"]!(dv, U8), host["bytes.lengthOf"]!(dv, U8), host["bytes.storageOf"]!(dv, U8), host["bytes.storageOffset"]!(dv)]).toEqual([1, 4, key, 4]);
  expect([host["bytes.isKind"]!(new DataView(new ArrayBuffer(4)), U8), host["bytes.storageOf"]!(new Float32Array(2), F32)]).toEqual([0, null]);
});

test("the views stay valid when memory grows", () => {
  const v = host["bytes.toJs"]!({}, F32, 16384, 2) as Float32Array;
  const view = host["js.construct"]!(Float32Array, [host["js.get"]!(v, "buffer")]) as Float32Array;
  (resizable as ArrayBuffer & { resize(n: number): void }).resize(65536 * 2);
  view[1] = 7;
  expect([view.length, v[1]]).toEqual([2, 7]);
});

