// Calls a C library through an FFI manifest (ffi.json). Built for WasmGC with link.json, each call is an import from
// the C library's wasm module, in the one memory both share; built natively, each is a direct C call into the archive
// the manifest lists. The program is the same either way.
declare function libAdd(a: number, b: number): number;
declare function libSum(bytes: Uint8Array): number;
declare function libInvert(bytes: Uint8Array): void;
declare function libFnv1a(bytes: Uint8Array): number;

const data = new Uint8Array(1000);
for (let i = 0; i < data.length; i++) data[i] = (i * 7) & 255;
console.log(libAdd(40, 2));
console.log(libSum(data));

// A view crosses as its own bytes: the C side writes ten bytes in place, and the array sees them.
libInvert(data.subarray(10, 20));
console.log(data[9], data[10], data[19], data[20]);
console.log(libSum(data));

const word = new Uint8Array([108, 105, 110, 107, 105, 110, 103]); // "linking"
console.log(libFnv1a(word));

// Many short-lived arrays: their storage comes from the linked allocator and goes back to it.
let total = 0;
for (let round = 0; round < 2000; round++) {
  const scratch = new Uint8Array(64 + (round % 7) * 32);
  scratch[0] = round & 255;
  total += libSum(scratch);
}
console.log(total);
