// Untyped calls of typed members on instances that reach untyped code only through another typed method's promise (an
// adapter from `gpu().requestAdapter()`, a device from `adapter.requestDevice()`), while a class has prototype data (a
// function assigned to Meter's prototype). Each such class is first seen as an untyped value a pass after the calls
// naming its members were lowered.
class Meter { constructor(n) { this.n = n; } }
Meter.prototype.scale = function (x) { return x * this.n; };
export async function run(gpu) {
  const out = [];
  for (const o of [new Meter(2), { scale: (x) => x + 1 }]) out.push(o.scale(4));
  const adapter = await gpu().requestAdapter();
  const device = await adapter.requestDevice(3);
  out.push(device.label(), adapter.limit("x"), adapter.describe("!"), device.queue().submit(1));
  return out.join(" ");
}
