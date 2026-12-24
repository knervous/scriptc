// The encodings vendor/wasmshake reads and writes, against two readers that share no code with it: Binaryen, which
// writes each module here from its text and reads the tool's output again, and this Node's engine.
//
//   WASMSHAKE=<build of vendor/wasmshake> node --test tests/wasmshake/encodings.test.mjs
//
// gc.wat uses the type forms and instructions of WasmGC; shared.wat and descriptors.wat those of the shared-everything
// threads and custom descriptors proposals, which Node 24's engine does not know, so only Binaryen judges them. Without
// WASMSHAKE the tests are skipped: the tool is optional (vendor/wasmshake/UPSTREAM.md).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), tool = process.env.WASMSHAKE;
const binaryen = path.join(here, "../../vendor/binaryen-133/binaryen-version_133/wasm-opt.js");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wasmshake-test-"));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const run = (command, ...args) => {
  const r = spawnSync(command, args, { encoding: "utf8" });
  assert.equal(r.status, 0, `${path.basename(command)} ${args.join(" ")}\n${r.stdout}${r.stderr}`);
  return r.stdout;
};

for (const [name, engineKnows] of [["gc", true], ["shared", false], ["descriptors", false]]) {
  test(`${name}.wat: decoded and encoded, moved, shaken`, { skip: tool ? false : "WASMSHAKE names no build of the tool" }, () => {
    const [original, moved, shaken] = ["wasm", "moved.wasm", "shaken.wasm"].map((end) => path.join(dir, `${name}.${end}`));
    run(process.execPath, binaryen, "-all", path.join(here, `${name}.wat`), "-o", original);
    assert.match(run(tool, "roundtrip", original), /^IDENTICAL/);
    run(tool, "roundtrip", original, "--shift", "-o", moved);
    run(tool, "shake", moved, "-o", shaken);
    for (const file of [moved, shaken]) {
      run(process.execPath, binaryen, "-all", file, "-o", path.join(dir, "again.wasm"));
      if (engineKnows) new WebAssembly.Module(fs.readFileSync(file), { builtins: ["js-string"], importedStringConstants: "'" });
    }
  });
}

test("an opcode the tool does not know is named", { skip: tool ? false : "WASMSHAKE names no build of the tool" }, () => {
  const file = path.join(dir, "unknown.wasm");
  // (func unknown 0xfb 99)
  fs.writeFileSync(file, Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 3, 2, 1, 0, 10, 6, 1, 4, 0, 0xfb, 99, 0x0b));
  const r = spawnSync(tool, ["roundtrip", file], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Unsupported_Opcode \(opcode 0xfb 99\)/);
});
