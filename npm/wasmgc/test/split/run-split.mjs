// record: runs steps.record.wasm up to the end of its start and keeps the recording. run: runs the split module, whose
// later step was not recorded, reading its part when it is called for.
import fs from "node:fs";
import { instantiateWasmGc, splitRecord } from "scriptw/host";

const listeners = [];
globalThis.addEventListener = (type, f) => { if (type === "step") listeners.push(f); };
if (process.argv[2] === "record") {
  const program = await instantiateWasmGc(fs.readFileSync("steps.record.wasm"));
  await program.main();
  fs.writeFileSync("steps.json", JSON.stringify(program.recording()));
} else {
  const module = fs.readFileSync("steps.split.wasm"), { parts } = splitRecord(module);
  let read = 0;
  const program = await instantiateWasmGc(module, { cold: { now: (part) => { read++; return fs.readFileSync(parts[part]); } } });
  await program.main();
  for (const f of listeners) f(new Event("step"));
  console.log("parts read", read);
}
