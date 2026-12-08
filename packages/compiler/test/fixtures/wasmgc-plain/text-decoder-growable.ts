// TextDecoder.decode over the module's growable memory.
const text = new TextDecoder(), bytes = new Uint8Array([0xc3, 0xa9, 0x74, 0xc3, 0xa9]);
console.log(text.decode(bytes), text.decode(bytes.subarray(2, 3)));
