// A native page program that never names WebAssembly: run.mjs checks that it links a host without wasmtime.
const words = "a program without WebAssembly links the host it always did".split(" ");
let score = 0;
for (const w of words) score = (score * 31 + w.length) % 100003;
console.log(`plain ${words.length} words, score ${score}`);
