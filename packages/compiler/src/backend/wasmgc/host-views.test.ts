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
