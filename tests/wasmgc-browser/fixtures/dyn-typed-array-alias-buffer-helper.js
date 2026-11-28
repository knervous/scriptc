// A view constructed through an alias of its constructor over an ArrayBuffer the code allocated.
var F32 = Float32Array;
const show = (a) => Object.prototype.toString.call(a) + "(" + Array.from(a).join(",") + ")";
export function run() {
  const buf = new ArrayBuffer(16);
  const v = new F32(buf, 4, 2);
  v[0] = 1.5; v[1] = -2;
  return [show(v), v.byteOffset, v.buffer === buf, show(new Uint8Array(buf, 4, 8))].join("\n");
}
