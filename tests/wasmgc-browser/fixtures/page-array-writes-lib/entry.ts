/** A page object's typed arrays, declared by an interface of the program's. */
export interface Source {
  readonly length: number;
  data(channel: number): Float32Array;
  readonly bytes: Uint8Array;
  readonly pixels: Uint8ClampedArray;
  readonly ints: Int32Array;
  readonly doubles: Float64Array;
  each(f: (outputs: (Float32Array | Float64Array)[][], bytes: Uint8Array) => void): void;
  change(which: number, at: number, v: number): void;
  seen(): string;
  reset(): void;
  /** The page writes into the array it is given. */
  paint(d: Uint8Array, v: number): number;
  /** The page writes its own bytes while it reads the array it is given. */
  mix(d: Uint8Array): void;
}
declare function auditArraySource(): Source;
import { grey, keep, touch } from "./untyped.js";

class Mixer {
  readonly out: Float32Array;
  scratch = new Float32Array(4);
  constructor(source: Source) { this.out = source.data(0); }
  mix(gain: number): void {
    for (let i = 0; i < this.scratch.length; i++) this.scratch[i] = i + 0.5;
    for (let i = 0; i < this.out.length; i++) this.out[i] = this.scratch[i]! * gain;
  }
  put(at: number, v: number): void { this.out[at] = v; }
}
const add = (x: Uint8Array, at: number, v: number): void => { x[at] = x[at]! + v; };
const noise = (i: number): number => (i * 7) % 5;
function pick(a: Uint8Array, b: Uint8Array, first: boolean): Uint8Array { return first ? a : b; }
function firstOver(x: Int32Array, limit: number): number {
  for (let i = 0; i < x.length; i++) { x[i] = i * 3; if (x[i]! > limit) return i; }
  return -1;
}
function* steps(x: Float64Array): Generator<number> { for (let i = 0; i < x.length; i++) { x[i] = i + 1; yield x[i]!; } }
async function later(x: Uint8Array): Promise<void> {
  x[0] = 1;
  x[1] = await Promise.resolve(2);
  await Promise.resolve();
  x[2] = 3;
}

/** `see` prints what the page holds after each step. */
export async function run(): Promise<void> {
  const s = auditArraySource(), src = new Float32Array([1, 2, 3, 4]);
  const see = (label: string): void => { console.log(label, s.seen()); s.reset(); };
  // One write through the page object.
  s.data(0)[2] = 9; see("element");
  s.data(0).set(src); see("set");
  s.bytes.set([5, 6], 1); see("set list at");
  s.data(0).fill(7); see("fill");
  s.pixels.fill(300, 1, 3); see("fill range");
  s.data(0).sort(); see("sort");
  s.data(0).sort((a, b) => b - a); see("sort by");
  s.data(0).copyWithin(0, 2); see("copyWithin");
  s.data(0).subarray(1, 3).set([8, 8]); see("subarray set");
  s.data(0).subarray(1)[0] = -1; see("subarray element");
  s.bytes[0]! += 5; see("compound");
  s.ints[3]!--; see("decrement");
  s.pixels[1] = 256.5; s.pixels[2] = -3; s.bytes[3] = 257; see("conversions");
  s.bytes[6] = 1; s.bytes[7] = 2; see("past the end");
  // The array held.
  const d = s.data(0), b = s.bytes;
  d[0] = 1; d[1] = 2; d[2] = 3; d[3] = 4; see("run");
  d[0] = 1; d[3] = 4; see("gap");
  d.set(src, 0); d[1] = d[0]! + d[2]!; see("held");
  const e = s.data(0); [e[0], e[1]] = [e[1]!, e[0]!]; see("swap");
  for (let i = 0; i < b.length; i++) b[i] = i * i; see("loop");
  for (let i = 0; i < b.length; i++) b[i] = noise(i); see("loop with a call");
  let at = 0; while (at < 3) { b[at] = at + 1; at++; } see("while");
  outer: for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) { if (i === 2) break outer; b[i * 2 + k] = i + k + 1; } see("labelled");
  for (let i = 0; i < 4; i++) { const x = i % 2 === 0 ? s.bytes : b; x[i] = i + 1; } see("chosen in the loop");
  // What the page writes meanwhile stays.
  s.change(1, 4, 44); for (let i = 0; i < 2; i++) b[i] = 1; see("loop beside the page's write");
  s.change(1, 5, 55); b[0] = 1; b[1] = 2; see("run beside the page's write");
  s.change(1, 3, 33); b.fill(9, 0, 1); see("fill beside the page's write");
  // Passed on.
  add(s.bytes, 2, 200); see("parameter");
  pick(s.bytes, new Uint8Array(6), true)[1] = 11; pick(s.bytes, new Uint8Array(6), false)[2] = 12; see("result");
  const held = { x: s.bytes, list: [s.data(0), src] };
  held.x[0] = 42; held.list[0]![1] = 43; held.list[1]![1] = 44; see("record and list");
  const put = (): void => { b[5] = 15; }; put(); see("closure");
  const m = new Mixer(s); m.mix(2); see("class field"); m.put(3, 5); see("class method");
  console.log("found", firstOver(s.ints, 4)); see("return in a loop");
  let sum = 0; for (const v of steps(s.doubles)) sum += v; console.log("sum", sum); see("generator");
  await later(s.bytes); see("async");
  s.each((outputs, bytes) => {
    for (const out of outputs) for (const x of out) for (let i = 0; i < x.length; i++) x[i] = i / 4;
    bytes[1] = 77;
  });
  see("callback");
  // Views of the same storage.
  const view = new DataView(s.bytes.buffer); view.setUint16(1, 0x0102); view.setInt8(5, -1); see("DataView");
  const words = new Uint16Array(b.buffer, 2, 2); words[1] = 0x0304; see("another kind over the buffer");
  Atomics.add(s.ints, 1, 5); Atomics.store(s.ints, 2, 6); see("Atomics");
  s.pixels.set([1, 2, 3]); new DataView(s.pixels.buffer).setFloat32(0, 1.5); see("DataView over pixels");
  const from = 2, two = new Uint8Array([8, 9]); b.set(two, from); b.set(two, 0.9); see("set at an offset");
  try { b.set(src, 5); } catch (e) { console.log((e as Error).name); } see("set past the end");
  // Two copies of one array, written by one loop.
  const x = s.bytes, y = s.bytes; for (let i = 0; i < 3; i++) { x[i] = i + 1; y[i + 3] = i + 7; } see("two copies");
  // Handed to the page and to untyped code, which write into it.
  console.log("painted", s.paint(b, 6)); see("page function");
  console.log("painted", s.paint(s.bytes, 7)); see("page function, not held");
  s.mix(b); see("page function that writes its own");
  console.log("grey", grey(s.pixels, 90)); see("untyped function");
  keep(b); touch(4, 99); see("kept by untyped code");
  // The program's own arrays stay the program's.
  const own = new Uint8Array(s.bytes); own[0] = 1; s.bytes.slice(0, 2)[1] = 2; see("copies");
}
