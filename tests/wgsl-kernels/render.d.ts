// The render host module of resident-render.ts (render-host.mjs serves it in the page): draws `count` points from a
// vertex buffer of 16-byte records (x, y, rgba, unused) into a 64x64 target and answers a hash of the pixels.
declare module "test:render" {
  /** From a GPUBuffer with VERTEX usage (a resident's `buffer()`). */
  export function draw(vertices: unknown, count: number): Promise<number>;
  /** From bytes the host uploads first (the CPU lane's path). */
  export function drawBytes(bytes: Uint8Array, count: number): Promise<number>;
  /** The device the renderer draws on (the kernel host's, or its own). */
  export function renderDevice(): Promise<unknown>;
  /** A vertex buffer the renderer owns (VERTEX | COPY_DST), of `size` bytes. */
  export function ownedBuffer(size: number): unknown;
  /** Writes bytes into a buffer the renderer owns (the CPU lane's path into it). */
  export function uploadInto(buffer: unknown, bytes: Uint8Array): void;
}
