// Typed-array searches without a fromIndex across element kinds: indexOf and
// lastIndexOf compare with ===, includes with SameValueZero (NaN finds NaN,
// -0 finds 0), and a view over part of a buffer searches only its elements.
function view(bytes: Uint8Array): Uint32Array {
  return new Uint32Array(bytes.buffer, bytes.byteOffset + 4, (bytes.byteLength - 4) / 4);
}

const words = new Uint32Array([7, 3, 5, 9, 3]);
const ids = view(new Uint8Array(words.buffer));
const reals = new Float64Array([1.5, NaN, -0, 2]);
const small = new Int8Array([-1, 127, -128, -1]);
const shorts = new Uint16Array([65535, 1, 65535]);

const marked = (id: number): boolean => ids.includes(id);
console.log(marked(7), marked(3), marked(9), ids.indexOf(3), ids.lastIndexOf(3), ids.indexOf(7));
console.log(reals.includes(NaN), reals.indexOf(NaN), reals.includes(0), reals.indexOf(0), reals.lastIndexOf(2));
console.log(small.indexOf(-1), small.lastIndexOf(-1), small.includes(-128), small.includes(128));
console.log(shorts.indexOf(65535), shorts.lastIndexOf(65535), shorts.includes(-1), new Float32Array(0).includes(0));
