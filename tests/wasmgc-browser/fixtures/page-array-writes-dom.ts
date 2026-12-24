// @native-only: engine dyn has no typed call of a page function that answers an interface
// page-array-writes.ts for the browser's own types: a channel of an AudioBuffer and an ImageData's pixels, written by
// element, by the methods that write and by loops, directly and through a variable, a parameter, a record and a closure.
interface Page { readonly audio: AudioBuffer; readonly image: ImageData; seen(): string; reset(): void; createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer; played(b: AudioBuffer): string }
declare function auditDomArrays(): Page;
const page = auditDomArrays(), audio = page.audio, image = page.image;
const see = (label: string): void => { console.log(label, page.seen()); page.reset(); };
const src = new Float32Array([1, 2, 3, 4]);
const dim = (x: ImageData["data"], by: number): void => { for (let i = 0; i < x.length; i++) x[i] = 200 - i * by; };

function run(t: AudioBuffer): void {
  t.getChannelData(0).set(src); see("set");
  t.getChannelData(0).fill(7); see("fill");
  t.getChannelData(0)[2] = 9; see("element");
  t.getChannelData(0).sort(); see("sort");
  t.getChannelData(0).copyWithin(0, 2); see("copyWithin");
  t.getChannelData(0).subarray(1).set([8, 8]); see("subarray set");
  const c = t.getChannelData(0); c.set(src); c[3] = 1.5; see("held");
  const tail = c.subarray(2); tail[0] = 5; see("held subarray");
  for (let i = 0; i < c.length; i++) c[i] = i / c.length; see("loop");
  const o = { channel: t.getChannelData(0) }; o.channel[0] = 42; see("record");
  const f = (): void => { c[3] = -1.5; }; f(); see("closure");
}
run(audio);
image.data.set([5, 6], 1); see("pixels set");
image.data[0] = 300; see("pixels element");
dim(image.data, 50); see("pixels parameter");
let v = image.data; v[1] = 77; see("pixels let");
const hold = audio.getChannelData(0); hold.set([3], 2); see("module variable");

// Sound made by the program: samples computed in an array of its own, then copied into the channels of a new buffer.
function hiss(ctx: Pick<BaseAudioContext, "createBuffer">, rate: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.ceil(rate / 2), rate);
  const samples = new Float32Array(buffer.length);
  for (let i = 0; i < samples.length; i++) samples[i] = (i * 7 % 5) / 4;
  buffer.getChannelData(0).set(samples);
  return buffer;
}
function echo(ctx: Pick<BaseAudioContext, "createBuffer">, length: number): AudioBuffer {
  const buffer = ctx.createBuffer(2, length, 8000), samples = new Float32Array(length);
  for (let channel = 0; channel < 2; channel += 1) {
    decay(samples, channel);
    buffer.getChannelData(channel).set(samples);
  }
  return buffer;
}
const decay = (out: Float32Array, channel: number): void => { let v = 1 + channel; for (let i = 0; i < out.length; i++) { out[i] = v; v /= 2; } };
console.log("hiss", page.played(hiss(page, 9)));
console.log("echo", page.played(echo(page, 4)));
