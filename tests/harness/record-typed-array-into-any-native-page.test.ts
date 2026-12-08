// A record that holds a typed array and a promise, stored in an any-typed field of a native page program (the browser
// target on the LLVM lane). The record crosses into a host value written field by field through the JSON walker, which
// had no writer for a typed array (SC3001 jsonStringify:bytes) or a promise (SC3001 jsonStringify:promise). A typed
// array is now written as the runtime's dyn writer writes the same view (its indexes as keys of an object, a Buffer
// through its toJSON), and a promise as an empty object, as JSON.stringify writes them. Linked against the host and run,
// the program printed what Node prints:
//   2 a {"0":1,"1":2,"2":3} {}
//   {"buffer":{"name":"b","data":null,"weights":{}},"offset":2}
// Compiled to LLVM IR here (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a record holding a typed array and a promise crosses into an any-typed field", async () => {
  const dir = mkdtempSync(join(tmpdir(), "record-typed-array-into-any-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "main.ts"), [
    "interface Buffered { name: string; data: Uint8Array | null; weights: Float32Array; pending?: Promise<ArrayBuffer> }",
    "interface Held { readonly state: any }",
    "function hold(value: Buffered): Held {",
    "  return { state: { buffer: value, offset: 2 } };",
    "}",
    'const kept: Buffered = { name: "a", data: new Uint8Array([1, 2, 3]), weights: new Float32Array([0.5, 2]), pending: Promise.resolve(new ArrayBuffer(2)) };',
    'const empty: Buffered = { name: "b", data: null, weights: new Float32Array(0) };',
    "const a = hold(kept), b = hold(empty);",
    "console.log(a.state.offset, a.state.buffer.name, JSON.stringify(a.state.buffer.data), JSON.stringify(a.state.buffer.pending));",
    "console.log(JSON.stringify(b.state));",
    "",
  ].join("\n"));
  const r = await compile(join(dir, "main.ts"), {
    outDir, outPath: join(outDir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
