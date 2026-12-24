// What a module on shared memory copies on its way to the page: a page function that takes a view of shared memory gets
// the view, one that takes only an ArrayBuffer's gets a copy (WebIDL's [AllowShared]), and short text becomes a string
// without the page's decoder, which has to be given a copy.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { compile, type CompileOptions } from "../src/index.js";
import { instantiateLinked } from "../src/backend/wasmgc/host.js";

const dir = mkdtempSync(join(tmpdir(), "scriptc-shared-copies-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** Builds `source`, whose `go` is the program, as a piece on a shared memory its page made, and runs it: what `go` returned. */
async function run(name: string, source: string): Promise<string> {
  const entry = join(dir, `${name}.ts`), outPath = join(dir, `${name}.wasm`);
  writeFileSync(entry, source);
  const r = await compile(entry, { outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev",
    wasmLink: { namespace: "piece", exports: ["go"], memory: { module: "env", name: "memory", shared: true }, allocator: { module: "lib", alloc: "lib_alloc", free: "lib_free" } } } as CompileOptions);
  if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
  const memory = new WebAssembly.Memory({ initial: 4, maximum: 4096, shared: true });
  let top = 131072;
  const lib = { lib_alloc: (n: number) => { const at = top; top += (n + 15) & ~15; return at; }, lib_free: () => {} };
  const m = await instantiateLinked(new Uint8Array(readFileSync(outPath)), { piece: {} }, { env: { memory }, lib }), e = m.modules["piece"]!.exports as unknown as { main(): unknown; go(): string };
  await e.main();
  return e.go();
}

test("a view of shared memory reaches the page functions that take one, a copy the others", async () => {
  const seen: Record<string, string> = {};
  const take = (name: string) => (data: Float32Array) => { seen[name] = `${data.buffer instanceof SharedArrayBuffer ? "view" : "copy"} ${data.join(",")}`; };
  const page = globalThis as { testQueue?: unknown };
  page.testQueue = { spelledOut: take("spelledOut"), byName: take("byName"), anyBuffer: take("anyBuffer"), source: take("source"), own: take("own") };
  try {
    await run("views", `
declare global { interface GPUQueue {
  spelledOut(data: BufferSource | SharedArrayBuffer): void; byName(data: AllowSharedBufferSource): void; anyBuffer(data: Float32Array<ArrayBufferLike>): void;
  source(data: BufferSource): void; own(data: Float32Array<ArrayBuffer>): void;
} }
function send(queue: GPUQueue): void {
  const f = new Float32Array([1, 2, 3]);
  queue.spelledOut(f); queue.byName(f); queue.anyBuffer(f); queue.source(f); queue.own(f);
}
export function go(): string { send((globalThis as unknown as { testQueue: GPUQueue }).testQueue); return ""; }
`);
  } finally { delete page.testQueue; }
  expect(seen).toEqual({ spelledOut: "view 1,2,3", byName: "view 1,2,3", anyBuffer: "view 1,2,3", source: "copy 1,2,3", own: "copy 1,2,3" });
}, 120000);

test("short text is decoded without the page's decoder", async () => {
  let decodes = 0;
  const decode = TextDecoder.prototype.decode;
  TextDecoder.prototype.decode = function (this: TextDecoder, ...a: Parameters<typeof decode>) { decodes++; return decode.apply(this, a); };
  try {
    const source = (n: number, last: number) => `
export function go(): string {
  const b = new Uint8Array(${n}); for (let i = 0; i < b.length; i++) b[i] = 97 + i % 26; b[b.length - 1] = ${last};
  const s = new TextDecoder().decode(b); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return s.length + " " + h;
}`;
    const text = (n: number, last: number) => { let h = 0; for (let i = 0; i < n; i++) h = (h * 31 + (i === n - 1 ? last : 97 + i % 26)) | 0; return `${n} ${h}`; };
    const counted = async (n: number, last: number, made = last): Promise<number> => { const before = decodes, out = await run(`text${n}-${last}`, source(n, last)); expect(out).toBe(text(n, made)); return decodes - before; };
    const without = await counted(1, 65);
    expect(await counted(40, 65)).toBe(without);
    expect(await counted(256, 65)).toBe(without);
    expect(await counted(257, 65)).toBe(without + 1);
    // A byte past ASCII at the end (here invalid) is the decoder's to read.
    expect(await counted(40, 0xff, 0xfffd)).toBe(without + 1);
  } finally { TextDecoder.prototype.decode = decode; }
}, 120000);
