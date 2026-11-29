import { expect, test } from "vitest";
import { DEFAULT_THREAD_MEMORY_MAXIMUM, memoryImports, threadMemory } from "./threads.js";

// The compiler's tsconfig carries no WebAssembly lib.
interface Memory { buffer: ArrayBufferLike; grow(pages: number): number }
const WebAssembly = (globalThis as unknown as { WebAssembly: { validate(b: Uint8Array): boolean; Memory: new (d: { initial: number; maximum: number; shared: boolean }) => Memory } }).WebAssembly;

// A module importing a function, a GC-typed global, a shared memory with limits and an unshared one without a maximum.
const MODULE = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x04, 0x01, 0x60, 0x00, 0x00, // type section: () -> ()
  0x02, 0x26, 0x04, // import section, 4 imports
  0x01, 0x61, 0x01, 0x66, 0x00, 0x00, // a.f: func 0
  0x01, 0x61, 0x01, 0x67, 0x03, 0x63, 0x6e, 0x00, // a.g: global (ref null any), immutable
  0x03, 0x65, 0x6e, 0x76, 0x06, 0x6d, 0x65, 0x6d, 0x6f, 0x72, 0x79, 0x02, 0x03, 0x02, 0x80, 0x01, // env.memory: shared 2..128
  0x01, 0x62, 0x01, 0x6d, 0x02, 0x00, 0x05, // b.m: memory 5..
]);

test("memoryImports reads a memory import's limits and sharing past other imports", () => {
  expect(WebAssembly.validate(MODULE)).toBe(true);
  expect(memoryImports(MODULE)).toEqual([
    { module: "env", name: "memory", initial: 2, maximum: 128, shared: true },
    { module: "b", name: "m", initial: 5, shared: false },
  ]);
});

test("threadMemory keeps a given memory, honours given limits within the import's, and defaults to 1 GiB at most", () => {
  const given = new WebAssembly.Memory({ initial: 2, maximum: 4, shared: true });
  expect(threadMemory({ module: "env", name: "memory", initial: 2, maximum: 128, shared: true }, given)).toBe(given);
  const sized = threadMemory({ module: "env", name: "memory", initial: 2, maximum: 128, shared: true }, { initial: 3, maximum: 1000 }) as Memory;
  expect(sized.buffer.byteLength).toBe(3 * 65536);
  expect(sized.buffer instanceof SharedArrayBuffer).toBe(true);
  const made = threadMemory({ module: "env", name: "memory", initial: 1, maximum: 65536, shared: true }) as Memory;
  expect(made.buffer.byteLength).toBe(65536);
  expect(made.grow(DEFAULT_THREAD_MEMORY_MAXIMUM - 1)).toBe(1);
  expect(() => made.grow(1)).toThrow(RangeError);
});
