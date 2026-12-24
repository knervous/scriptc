// `.buffer`, `.byteOffset` and `.byteLength` of a union of typed arrays, and of a field holding one.
function up(data: Float32Array | Uint32Array | Uint16Array, b: { take(x: ArrayBufferLike, o: number): void }): void { b.take(data.buffer, data.byteOffset); }
interface Ti { matrices: Float32Array; colors: Float32Array | null }
function up2(ti: Ti, upload: Float32Array | Uint8Array): number { return (upload.buffer as ArrayBuffer).byteLength + ti.matrices.buffer.byteLength; }
up(new Uint32Array([1, 2]), { take(x, o) { console.log(x.byteLength, o); } });
console.log(up2({ matrices: new Float32Array(4), colors: null }, new Uint8Array(3)));
