// The `test:upload` host module of upload-cloud-gpu.ts (upload-host.mjs serves it in the page).
declare module "test:upload" {
  /** The device the program uploads with (the kernel host's, or the page's own). */
  export function device(): Promise<unknown>;
  /** A GPU buffer of `size` bytes the program uploads into (VERTEX | COPY_DST | COPY_SRC). */
  export function buffer(size: number): unknown;
  /** Settles after the page's next task, as a frame loop yields between frames. */
  export function frame(): Promise<void>;
  /** The largest difference, in f32 ulps of the expected value, over the first 3 floats of each 8-float record. */
  export function maxUlps(buffer: unknown, expected: Float32Array, records: number): Promise<number>;
  /** How many of the other 5 floats of each record differ from `expected` in their bits. */
  export function mismatches(buffer: unknown, expected: Float32Array, records: number): Promise<number>;
}
