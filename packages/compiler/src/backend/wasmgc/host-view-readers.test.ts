import { describe, expect, test } from "vitest";
import { callMethodWith, wasmGcHostImports } from "./host.js";

// A platform method that reads a byte view during the call and refuses a resizable buffer (GPUQueue.writeBuffer) gets
// a copy of a module view's bytes; every other method, and every view the page made itself, crosses as it is.
class GPUQueue {
  written: number[][] = [];
  writeBuffer(_buffer: unknown, _offset: number, data: ArrayBufferView): void {
    if ((data.buffer as ArrayBuffer & { resizable?: boolean }).resizable) throw new TypeError("The provided ArrayBufferView value must not be resizable.");
    this.written.push(Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)));
  }
}
(globalThis as Record<string, unknown>)["GPUQueue"] = GPUQueue;
// A WebGL context whose uniform upload refuses resizable buffers, as Chromium's does, and keeps what it was handed.
class WebGL2RenderingContext {
  seen: { bytes: number[]; view: ArrayBufferView }[] = [];
  uniformMatrix4fv(_loc: unknown, _t: boolean, data: Float32Array): void {
    if ((data.buffer as ArrayBuffer & { resizable?: boolean }).resizable) throw new TypeError("The provided ArrayBufferView value must not be resizable.");
    this.seen.push({ bytes: Array.from(data), view: data });
    data[0] = 99;
  }
  uniform2fv(a: Float32Array, b: Float32Array): void { this.seen.push({ bytes: [...a, ...b], view: a }); }
}
(globalThis as Record<string, unknown>)["WebGL2RenderingContext"] = WebGL2RenderingContext;

// A module memory whose views follow growth (memBuffer's resizable buffer).
const rab = new (ArrayBuffer as unknown as new (n: number, o: { maxByteLength: number }) => ArrayBuffer)(65536, { maxByteLength: 1 << 20 });
const host = wasmGcHostImports({}, { memory: { buffer: rab, toResizableBuffer: () => rab } } as never).host as Record<string, (...a: unknown[]) => unknown>;
const F32 = 7;

describe("view-reading platform methods over module memory", () => {
  test("GPUQueue.writeBuffer reads a copy of a module view's bytes", () => {
    const view = host["bytes.toJs"]!({}, F32, 64, 2) as Float32Array;
    expect((view.buffer as ArrayBuffer & { resizable?: boolean }).resizable).toBe(true);
    view[0] = 1.5; view[1] = -2;
    const queue = new GPUQueue();
    callMethodWith(queue, "writeBuffer", [null, 0, view]);
    expect(queue.written).toEqual([Array.from(new Uint8Array(new Float32Array([1.5, -2]).buffer))]);
  });
  test("a resizable buffer the page made is not ours: refused as the platform refuses it", () => {
    const own = new Float32Array(new (ArrayBuffer as unknown as new (n: number, o: { maxByteLength: number }) => ArrayBuffer)(8, { maxByteLength: 16 }));
    expect(() => callMethodWith(new GPUQueue(), "writeBuffer", [null, 0, own])).toThrow(TypeError);
  });
  test("any other method receives the module view itself", () => {
    const view = host["bytes.toJs"]!({}, F32, 128, 1);
    const seen: unknown[] = [];
    callMethodWith({ writeBuffer: (_b: unknown, _o: unknown, d: unknown) => { seen.push(d); } }, "writeBuffer", [null, 0, view]);
    expect(seen[0]).toBe(view);
  });
  test("a WebGL upload reads a fixed-length copy of the view's current bytes at every call, and nothing is copied back", () => {
    const view = host["bytes.toJs"]!({}, F32, 256, 16) as Float32Array;
    const gl = new WebGL2RenderingContext();
    view[0] = 1; view[15] = 2;
    callMethodWith(gl, "uniformMatrix4fv", [null, false, view]);
    view[0] = 3; view[15] = 4;
    callMethodWith(gl, "uniformMatrix4fv", [null, false, view]);
    expect(gl.seen.map((s) => [s.bytes[0], s.bytes[15], s.bytes.length])).toEqual([[1, 2, 16], [3, 4, 16]]);
    expect((gl.seen[0]!.view.buffer as ArrayBuffer & { resizable?: boolean }).resizable).toBeFalsy();
    expect(view[0]).toBe(3);
  });
  test("two module views of one type and length in one call get distinct copies", () => {
    const a = host["bytes.toJs"]!({}, F32, 512, 2) as Float32Array, b = host["bytes.toJs"]!({}, F32, 520, 2) as Float32Array;
    a.set([1, 2]); b.set([3, 4]);
    const gl = new WebGL2RenderingContext();
    callMethodWith(gl, "uniform2fv", [a, b]);
    expect(gl.seen[0]!.bytes).toEqual([1, 2, 3, 4]);
  });
  test("a member that is not callable throws as `o[k]()` does", () => {
    expect(() => callMethodWith({ writeBuffer: 1 }, "writeBuffer", [])).toThrow("o[k] is not a function");
  });
});
