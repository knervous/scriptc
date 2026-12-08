// The host's GPU stream module (scriptc:gpu-stream): a page program's WebGPU calls encoded as a word stream in its own
// typed arrays, executed by the host on its GPU device. The encoder's tables (tickets, limits, the lost word and message)
// live in a span the program holds; `addressOf` gives the 32-bit address the tables and the stream name it by, and the
// executor writes a ticket's result, the limits and the lost word there, in place.
declare module "scriptc:gpu-stream" {
  /** The address of a span the program holds (stable while the host holds the span: until its ticket completes, or
   *  for the tables, for the stream's life). */
  export function addressOf(bytes: Uint8Array): number;
  /** The host's device for `canvas`: the executor reads the tables' layout (8 u32 words at `layout`) and fills the
   *  limits there. False without a GPU. */
  export function attach(canvas: HTMLCanvasElement | OffscreenCanvas, layout: Uint8Array): Promise<boolean>;
  /** Runs `count` words at the start of `words` against the first `stagingBytes` bytes of `staging`, in order. */
  export function flush(words: Uint8Array, count: number, staging: Uint8Array, stagingBytes: number): void;
  /** Resolves with the ticket's status (0 ok) once the executor completes it. */
  export function ticket(t: number): Promise<number>;
  /** The stream's id for an element in the document (DRAW_ELEMENT_IMAGE's element): the same id for the same element. */
  export function elementId(element: Element): number;
}
