// @native-only: engine dyn has no typed call of a page function that answers an interface
// A page's typed array handed back to the page: the page gets its own array, and typed code reads what the page wrote
// into it when the call returns, throws, or calls back; after a loop of such calls; and where the array comes back.
import { store, swap } from "./page-array-lent-lib/untyped.js";
interface Lent {
  bytes(): Uint8Array; floats(): Float32Array;
  poke(d: Uint8Array, at: number, v: number): number;
  fail(d: Uint8Array, v: number): void;
  each(d: Uint8Array, f: (i: number) => void): void;
  both(a: Uint8Array, n: number, b: Uint8Array): number;
  draw(image: { data: Uint8Array; width: number }): void;
  same(d: Uint8Array): Uint8Array;
  keep(d: Uint8Array): void; kept(): string;
  load(d: Uint8Array, v: number): Promise<number>;
  words(b: ArrayBufferLike): void;
  seen(): string;
}
declare function auditLentArrays(): Lent;
const page = auditLentArrays(), d = page.bytes(), e = page.bytes();
const all = (x: ArrayLike<number>): string => { let s = ""; for (let i = 0; i < x.length; i++) s += (i ? "," : "") + x[i]; return s; };
const see = (label: string, ...more: unknown[]): void => { console.log(label, all(d), "|", all(e), "|", page.seen(), more.map(String).join(" ")); };

see("answered", page.poke(d, 1, 7), d[1]);
for (let i = 0; i < 4; i++) page.poke(d, i, i * 2);
see("loop");
for (let i = 0; i < 4; i++) page.poke(d, i + 1, d[i]! + 1);
see("loop that reads");
for (let i = 0; i < 6; i++) { d[i] = 9 - i; page.poke(i % 2 ? d : e, 5 - i, i); }
see("loop of two arrays that writes");
try { page.fail(d, 30); } catch (x) { console.log((x as Error).message, d[0], d[1]); }
see("threw");
let read = "";
page.each(d, (i) => { read += ` ${d[i]}`; d[i]! += 100; });
see("called back", read);
read = "";
for (let k = 0; k < 2; k++) page.each(d, (i) => { read += ` ${i}:${all(d)};`; });
see("called back in a loop", read);
see("nested", page.both(d, page.poke(e, 2, 50), e));
page.draw({ data: d, width: 2 }); see("in a literal");
const back = page.same(d); back[3] = 77; see("came back", back === d, back[0], d[3]);
const tail = d.subarray(2); page.poke(tail, 0, 88); tail[1] = 89; see("subarray", tail[0], d[2]);
page.keep(d); d[4] = 44; console.log("kept", page.kept());
const paint: (x: Uint8Array, at: number, v: number) => number = page.poke; see("held function", paint(d, 5, 55), d[5]);
swap(d, 0, 1); see("untyped code"); store(d, 0, 200); store(d, 1, 300); see("untyped code again");
const f = page.floats(); f[0] = 1; f[1] = 2; page.words(f.buffer); console.log("buffer", f[0], f[1], page.seen());
async function later(x: Uint8Array): Promise<void> {
  const n = await page.load(x, 60); console.log("awaited", n, x[0], all(d));
  x[1] = await page.load(x, 70); see("awaited in a write");
}
await later(d);
