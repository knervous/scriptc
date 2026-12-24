// Runs a module under Node through the loader entry named on the command line: run.mjs <entry> <module.wasm>.
import fs from "node:fs";

const { instantiateWasmGc } = await import(process.argv[2]);
await (await instantiateWasmGc(fs.readFileSync(process.argv[3]))).main();
