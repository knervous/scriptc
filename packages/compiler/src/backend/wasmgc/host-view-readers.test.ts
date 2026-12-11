import { describe, expect, test } from "vitest";
import { callMethodWith, wasmGcHostImports } from "./host.js";

// A platform method that reads a byte view during the call and refuses a resizable buffer (GPUQueue.writeBuffer) gets
// a copy of a module view's bytes; every other method, and every view the page made itself, crosses as it is.
class GPUQueue {
  written: number[][] = [];
  calls: number[][] = [];
  views: ArrayBufferView[] = [];
  writeBuffer(_buffer: unknown, _offset: number, data: ArrayBufferView, dataOffset?: number, size?: number): void {
    if ((data.buffer as ArrayBuffer & { resizable?: boolean }).resizable) throw new TypeError("The provided ArrayBufferView value must not be resizable.");
    this.views.push(data);
    const per = (data as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1, at = (dataOffset ?? 0) * per;
    this.calls.push([data.byteLength, dataOffset ?? -1, size ?? -1]);
    this.written.push(Array.from(new Uint8Array(data.buffer, data.byteOffset + at, size === undefined ? data.byteLength - at : size * per)));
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
  test("writeBuffer over a compiled array's buffer reads only the range it uploads", () => {
    const owner = {};
    const view = host["bytes.toJs"]!(owner, F32, 1024, 64) as Float32Array;
    for (let i = 0; i < 64; i++) view[i] = i;
    // `queue.writeBuffer(dst, 0, a.buffer, a.byteOffset + 16, 8)` from untyped compiled code.
    const buffer = host["js.get"]!(view, "buffer") as Uint8Array, offset = host["js.get"]!(view, "byteOffset") as number;
    const queue = new GPUQueue();
    callMethodWith(queue, "writeBuffer", [null, 0, buffer, offset + 16, 8]);
    expect(queue.written).toEqual([Array.from(new Uint8Array(new Float32Array([4, 5]).buffer))]);
    // The range is staged at offset 0 of a reused buffer; the call's size bounds what is read.
    expect(queue.calls.map(([, at, size]) => [at, size])).toEqual([[0, 8]]);
  });
  test("successive writeBuffer calls each upload their own bytes through the reused staging, which grows", () => {
    const small = host["bytes.toJs"]!({}, F32, 32768, 4) as Float32Array;
    small.set([1, 2, 3, 4]);
    const large = host["bytes.toJs"]!({}, F32, 40960, 3000) as Float32Array;
    for (let i = 0; i < large.length; i++) large[i] = i + 0.5;
    const queue = new GPUQueue();
    callMethodWith(queue, "writeBuffer", [null, 0, small]);
    callMethodWith(queue, "writeBuffer", [null, 0, large]);
    small[0] = 9;
    callMethodWith(queue, "writeBuffer", [null, 0, small, 1, 2]);
    expect(queue.written).toEqual([
      Array.from(new Uint8Array(new Float32Array([1, 2, 3, 4]).buffer)),
      Array.from(new Uint8Array(Float32Array.from({ length: 3000 }, (_, i) => i + 0.5).buffer)),
      Array.from(new Uint8Array(new Float32Array([2, 3]).buffer)),
    ]);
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

describe("WebGL / WebGPU methods by name (js.gpu.*)", () => {
  test("an upload gets a fixed-length copy at its own call, nothing copied back", () => {
    const view = host["bytes.toJs"]!({}, F32, 1024, 16) as Float32Array;
    const gl = new WebGL2RenderingContext();
    view[0] = 5; view[15] = 6;
    host["js.gpu.uniformMatrix4fv.3"]!(gl, null, false, view);
    view[0] = 7;
    host["js.gpu.uniformMatrix4fv.3@d4"]!(gl, null, false, view);
    expect(gl.seen.map((s) => [s.bytes[0], s.bytes[15], s.bytes.length])).toEqual([[5, 6, 16], [7, 6, 16]]);
    expect((gl.seen[0]!.view.buffer as ArrayBuffer & { resizable?: boolean }).resizable).toBeFalsy();
    expect(view[0]).toBe(7);
  });
  test("the member is read once, through a getter too", () => {
    let reads = 0;
    const gl = Object.create(WebGL2RenderingContext.prototype, {
      seen: { value: [] as unknown[] },
      uniformMatrix4fv: { get() { reads++; return WebGL2RenderingContext.prototype.uniformMatrix4fv; } },
    }) as WebGL2RenderingContext;
    const view = host["bytes.toJs"]!({}, F32, 2048, 16) as Float32Array;
    host["js.gpu.uniformMatrix4fv.3"]!(gl, null, false, view);
    expect(reads).toBe(1);
    expect((gl.seen[0]!.view.buffer as ArrayBuffer & { resizable?: boolean }).resizable).toBeFalsy();
  });
  test("a method of that name that is not the platform's receives the module view itself", () => {
    const view = host["bytes.toJs"]!({}, F32, 4096, 4);
    const seen: unknown[] = [];
    host["js.gpu.uniform4fv.2"]!({ uniform4fv: (_l: unknown, d: unknown) => { seen.push(d); } }, null, view);
    expect(seen[0]).toBe(view);
  });
  test("GPUQueue.writeBuffer by name reads a copy; a page view crosses as it is", () => {
    const view = host["bytes.toJs"]!({}, 1, 8192, 2) as Uint8Array;
    view[0] = 3; view[1] = 4;
    const queue = new GPUQueue();
    host["js.gpu.writeBuffer.3"]!(queue, null, 0, view);
    const own = new Uint8Array([8, 9]);
    host["js.gpu.writeBuffer.3"]!(queue, null, 0, own);
    expect(queue.written).toEqual([[3, 4], [8, 9]]);
  });
  test("a member that is not callable throws a TypeError", () => {
    expect(() => host["js.gpu.drawElements.4"]!({ drawElements: 1 }, 4, 6, 5123, 0)).toThrow(TypeError);
    expect(() => host["js.gpu.setPipeline.1"]!({}, "p")).toThrow(TypeError);
  });
  test("uploads keep their arguments while the page replaces the array protocol, map, call, apply and Reflect", () => {
    const view = host["bytes.toJs"]!({}, F32, 16384, 16) as Float32Array, pair = host["bytes.toJs"]!({}, F32, 16512, 2) as Float32Array;
    view[0] = 11; view[15] = 12; pair.set([13, 14]);
    const A = Array.prototype as unknown as Record<PropertyKey, unknown>, F = Function.prototype as unknown as Record<string, unknown>;
    const R = Reflect as unknown as Record<string, unknown>;
    const saved = { iterator: A[Symbol.iterator], map: A["map"], call: F["call"], apply: F["apply"], rApply: R["apply"], rConstruct: R["construct"] };
    const trap = () => { throw new Error("page replacement ran"); };
    A[Symbol.iterator] = trap; A["map"] = trap; F["call"] = trap; F["apply"] = trap; R["apply"] = trap; R["construct"] = trap;
    const gl = new WebGL2RenderingContext();
    try {
      host["js.gpu.uniformMatrix4fv.3"]!(gl, null, false, view);
      callMethodWith(gl, "uniform2fv", [pair, view]);
    } finally {
      A[Symbol.iterator] = saved.iterator; A["map"] = saved.map; F["call"] = saved.call; F["apply"] = saved.apply; R["apply"] = saved.rApply; R["construct"] = saved.rConstruct;
    }
    expect(gl.seen.map((s) => [s.bytes[0], s.bytes[1], s.bytes.length])).toEqual([[11, 0, 16], [13, 14, 18]]);
    expect(gl.seen.every((s) => !(s.view.buffer as ArrayBuffer & { resizable?: boolean }).resizable)).toBe(true);
  });
});

// A fixed memory (views=fixed): its buffer is an ordinary ArrayBuffer that never detaches, so a view-reading call gets
// the module view itself, with no staging copy.
describe("view-reading platform methods over a fixed memory", () => {
  const fixed = new ArrayBuffer(65536);
  const fixedHost = wasmGcHostImports({}, { memory: { buffer: fixed }, fixedMemory: true } as never).host as Record<string, (...a: unknown[]) => unknown>;
  test("GPUQueue.writeBuffer receives the module view itself and reads the module's bytes", () => {
    const view = fixedHost["bytes.toJs"]!({}, F32, 64, 2) as Float32Array;
    expect(view.buffer).toBe(fixed);
    view[0] = 1.5; view[1] = -2;
    const queue = new GPUQueue();
    fixedHost["js.gpu.writeBuffer.3"]!(queue, null, 0, view);
    callMethodWith(queue, "writeBuffer", [null, 0, view, 1, 1]);
    expect(queue.views[0]).toBe(view);
    expect(queue.views[1]).toBe(view);
    expect(queue.written).toEqual([Array.from(new Uint8Array(new Float32Array([1.5, -2]).buffer)), Array.from(new Uint8Array(new Float32Array([-2]).buffer))]);
  });
});
