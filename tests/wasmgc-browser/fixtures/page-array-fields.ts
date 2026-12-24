// @native-only: engine dyn has no typed call of a page function that answers an interface
// Writes through the typed-array field of an object that is the page's or the program's: `frame.pixels[i] = v` and its
// compound forms, fill, set and copyWithin, in loops and out of them. `reads` counts how often the page's field was read.
interface Frame { readonly pixels: Uint8ClampedArray; readonly depth: Float32Array; label: string }
interface Fields { frame: Frame; reads(): number; seen(): string }
declare function auditFieldArrays(): Fields;
const page = auditFieldArrays();
const own: Frame = { pixels: new Uint8ClampedArray(8), depth: new Float32Array(4), label: "own" };
let step = 0;
const next = (): number => { step = Number(String(step)) + 1; return step; };
class Stage {
  readonly frame: Frame;
  constructor(frame: Frame) { this.frame = frame; }
  shade(by: number): void { for (let i = 0; i < 4; i++) this.frame.depth[i] = i * by; }
  tint(at: number, v: number): void { this.frame.pixels[at] = v; }
}
function element(f: Frame): void { f.pixels[1] = 7; f.pixels[2] = 300; f.pixels[3] = next(); f.depth[0] = 1.5; f.pixels[99] = 1; }
function compound(f: Frame): void { f.pixels[1]! += 5; f.depth[0]! *= 3; f.pixels[4]!++; f.pixels[5]! -= next(); }
function loop(f: Frame): void { for (let i = 0; i < f.pixels.length; i++) f.pixels[i] = i * 3; }
function odd(f: Frame): void { for (let i = 0; i < 8; i++) if (i % 2) f.pixels[i] = 200 - i; }
function calls(f: Frame): void { for (let i = 0; i < 8; i++) { const v = next(); f.pixels[i] = v; f.pixels[7 - i]! += v; } }
function rows(f: Frame, w: number): void { for (let y = 0; y < 2; y++) for (let x = 0; x < w; x++) { f.pixels[y * w + x] = x; f.depth[y] = x + y; } }
function methods(f: Frame): void { f.pixels.fill(9, 2, 5); f.pixels.set([1, 2], 6); f.pixels.set(new Uint8Array([4, 5])); f.pixels.copyWithin(3, 0, 2); f.depth.fill(-1); }
function none(f: Frame | undefined, n: number): string { try { for (let i = 0; i < n; i++) f!.pixels[i] = 1; return "ran"; } catch (e) { return (e as Error).message; } }
function both(a: Frame, b: Frame): void { for (let i = 0; i < 4; i++) { a.pixels[i] = i + 20; b.pixels[i] = i + 30; } }
function held(f: Frame): number { const p = f.pixels; p[0] = 90; f.pixels[0] = 91; p[1] = 92; return f.pixels[0]! + f.pixels.length; }
function sums(f: Frame): void { let sum = 0, bits = 0; for (let i = 0; i < f.pixels.length; i++) { sum += f.pixels[i]!; bits ^= f.pixels[i]!; } console.log(sum, bits, f.pixels[99], f.depth[-1], f.depth[0]! / 0); }
const all = (f: Frame): string => `${f.pixels.join()} ${f.depth.join()}`;
for (const [name, f] of [["element", element], ["compound", compound], ["loop", loop], ["odd", odd], ["calls", calls], ["rows", (x: Frame) => { rows(x, 4); }], ["methods", methods], ["stage", (x: Frame) => { const s = new Stage(x); s.shade(2); s.tint(0, 88); }],
  ["both", (x: Frame) => { both(x, own); }], ["sums", sums], ["held", (x: Frame) => { console.log(held(x)); }]] as [string, (f: Frame) => void][]) {
  step = 0; f(own); const mine = all(own); step = 0; const before = page.reads(); f(page.frame);
  console.log(name, mine, "|", page.seen(), "|", page.reads() - before);
}
const missing: Frame[] = [];
console.log(none(missing[0], 0), none(missing[0], 2), none(page.frame, 1), none(own, 1));
