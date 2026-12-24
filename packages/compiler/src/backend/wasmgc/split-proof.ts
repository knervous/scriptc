/* Proving that a split build is the module it was made from (experimentalSplitProof, `scriptw prove-split`).
 *
 * The checker is wasmshake's `verify-parts` (https://github.com/sudo-kw/wasmshake, MIT, with this repository's WasmGC
 * support), compiled to one WebAssembly file that imports nothing: vendor/wasmshake/checker. It shares no code with
 * split.ts. What it shows, and what it takes for granted (the engine, and split-host.ts), is at the head of
 * vendor/wasmshake/src/wasm/verify_parts.odin.
 *
 * Node only. */

import { readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { splitRecord } from "./split-host.js";

const CHECKER = fileURLToPath(new URL("../../../../../vendor/wasmshake/checker/split-checker.wasm", import.meta.url));

/** What the proof covered, or why there is none. */
export type SplitProof =
  | { proven: true; functions: number; unreached: number; stubs: number; partStubs: number; globals: number; imports: number; twoReferences: number }
  | { proven: false; reason: string };

interface Checker { memory: { buffer: ArrayBuffer }; module_buffer(size: number): number; name_buffer(size: number): number; check(): number; answer_text(): number; answer_size(): number }
interface Engine { compile(bytes: Uint8Array): Promise<object>; instantiate(module: object, imports: object): Promise<{ exports: unknown }> }
const engine = (globalThis as unknown as { WebAssembly: Engine }).WebAssembly;
let checker: Promise<object> | null = null;

/** Whether the first module and its parts, in the order of its record and under the names it gives them, are `original`. */
export async function proveSplit(original: Uint8Array, first: Uint8Array, parts: readonly { file: string; bytes: Uint8Array }[]): Promise<SplitProof> {
  if (!parts.length) return { proven: false, reason: "a split has a first module and parts" };
  checker ??= readFile(CHECKER).then((bytes) => engine.compile(new Uint8Array(bytes)));
  // An instance answers once: its memory goes with it.
  const e = (await engine.instantiate(await checker, {})).exports as Checker, files = [original, first, ...parts.map((p) => p.bytes)];
  const give = (at: number, bytes: Uint8Array): void => new Uint8Array(e.memory.buffer).set(bytes, at >>> 0);
  try {
    for (const bytes of files) give(e.module_buffer(bytes.length), bytes);
    for (const p of parts) { const name = new TextEncoder().encode(p.file); give(e.name_buffer(name.length), name); }
    const status = e.check(), text = new TextDecoder().decode(new Uint8Array(e.memory.buffer, e.answer_text() >>> 0, e.answer_size()));
    if (status === 0) return { proven: true, ...JSON.parse(text) as Omit<Extract<SplitProof, { proven: true }>, "proven"> };
    if (status === 1) return { proven: false, reason: text };
    const [, which, why] = /^(\d+) (.*)$/s.exec(text)!;
    return { proven: false, reason: `${["the whole module", "the first module"][Number(which)] ?? parts[Number(which) - 2]!.file} cannot be read: ${why}` };
  } catch (error) {
    // A trap: the checker ran out of memory (4 GB at most; it takes about twice the files' size) or stack, or has a defect.
    const size = files.reduce((n, b) => n + b.length, 0);
    return { proven: false, reason: `the checker stopped (${error instanceof Error ? error.message : String(error)}) on ${(size / 1e6).toFixed(1)} MB of modules, using ${Math.round(e.memory.buffer.byteLength / 1048576)} MB of memory` };
  }
}

/** The same for files: `whole` is a build without the split, and the parts are read from beside `first`. */
export async function proveSplitFiles(whole: string, first: string): Promise<SplitProof> {
  const read = async (file: string): Promise<Uint8Array> => new Uint8Array(await readFile(file));
  const [original, start] = await Promise.all([read(whole), read(first)]);
  const module = (b: Uint8Array): boolean => b[0] === 0 && b[1] === 0x61 && b[2] === 0x73 && b[3] === 0x6d;
  for (const [file, bytes] of [[whole, original], [first, start]] as const) if (!module(bytes)) return { proven: false, reason: `${basename(file)} is not a WebAssembly module` };
  const record = splitRecord(start);
  if (record === null) return { proven: false, reason: `${basename(first)} is not the first module of a split build` };
  const parts: { file: string; bytes: Uint8Array }[] = [];
  for (const file of record.parts) {
    // The name is a file beside the first module, never a path.
    if (file !== basename(file)) return { proven: false, reason: `the split record names ${JSON.stringify(file)}, which is not a file beside the module` };
    try { parts.push({ file, bytes: await read(join(dirname(first), file)) }); } catch (e) { return { proven: false, reason: `${file} cannot be read: ${(e as Error).message}` }; }
  }
  return proveSplit(original, start, parts);
}
