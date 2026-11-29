// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// A typed array constructed over an ArrayBuffer views it: a write through the view is the buffer's byte, so page code
// reading the buffer (TextDecoder) sees it, and so does another view of the same buffer. The constructor comes
// through an untyped alias, as libraries write it (`var U8 = Uint8Array`), and the buffer is the program's own or the
// page's (TextEncoder's): the shape of filling a WebGPU mapped range, `new U8(buffer.getMappedRange()).set(data)`.
const U8: any = Uint8Array;
const decode = (b: ArrayBuffer): string => new TextDecoder().decode(b);
const bytes = (v: any, n: number): string => { let s = ""; for (let i = 0; i < n; i++) s += (i ? "," : "") + v[i]; return s; };

const own = new ArrayBuffer(4);
const a = new U8(own);
a[0] = 72;
a.set([105, 33, 63], 1);
console.log("own", decode(own), bytes(new Uint8Array(own), 4), bytes(a, 4));

const page = new TextEncoder().encode("abcd").buffer as ArrayBuffer;
const b = new U8(page);
b[0] = 87;
b.set([88, 89], 1);
console.log("page", decode(page), bytes(b, 4));

// Two views of one buffer alias: a write through either is seen through the other and by the page.
const direct = new Uint8Array(page);
direct[3] = 90;
console.log("alias", decode(page), b[3], direct[0]);
