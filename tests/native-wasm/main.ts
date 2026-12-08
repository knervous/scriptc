// A native page program using WebAssembly (the host's `wasm` service, native/host/crates/scriptc-host-core/src/wasm.rs):
// it loads fixture.wasm and importer.wasm from its document root and prints one line per check. run.mjs compiles it,
// precompiles the modules beside the executable, runs it, and compares the lines with main.expected. Lines starting
// "@@TIME" are measurements, printed and not compared.
//
// The wasm objects are `any`, as wasm-bindgen's glue holds them. i64 values cross as BigInts, as V8's do.
/* eslint-disable @typescript-eslint/no-explicit-any -- the wasm objects are untyped, as glue code holds them */

const bytesOf = (text: string): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
};
const describe = (e: any): string => `${e.name}: ${e.message}`;
const isError = (e: any, ctor: any): string => `${e instanceof ctor} ${e instanceof Error}`;

class Token {
  constructor(public name: string) {}
}

let logged: string[] = [];
let memory: any = null;
let heldView: Uint8Array | null = null;
const decoder = new TextDecoder();

async function main(): Promise<void> {
  // validate, and the errors bytes give.
  console.log("validate empty", WebAssembly.validate(bytesOf("\0asm\x01\0\0\0")));
  console.log("validate junk", WebAssembly.validate(bytesOf("not wasm")));
  try {
    new WebAssembly.Module(bytesOf("not wasm"));
  } catch (e: any) {
    console.log("junk module", e.name, isError(e, WebAssembly.CompileError));
  }
  try {
    await WebAssembly.compile(bytesOf("\0asm\x01\0\0\0"));
    console.log("unprecompiled compiled (a JIT host)");
  } catch (e: any) {
    console.log("unprecompiled", e.name, isError(e, WebAssembly.CompileError), String(e.message).includes("precompiled"));
  }

  // instantiate from bytes, with imports that call the program back.
  const response = await fetch("/fixture.wasm");
  const bytes = await response.arrayBuffer();
  console.log("fetched", bytes.byteLength, WebAssembly.validate(bytes));
  const env: any = {
    log: (ptr: number, len: number): void => {
      if (heldView !== null) logged.push(`held view ${heldView.byteLength}`);
      logged.push(decoder.decode(new Uint8Array(memory.buffer, ptr, len)));
    },
    twice: (x: number): number => {
      if (x < 0) throw new Error("negative " + x);
      // Reentrant: back into the instance while it calls us.
      return exportsOf.add(x, x);
    },
    big: (x: bigint): bigint => x * 1000n,
    base: new WebAssembly.Global({ value: "i32", mutable: false }, 7),
  };
  let exportsOf: any = null;
  const source: any = await WebAssembly.instantiate(bytes, { env });
  const instance: any = source.instance;
  const module: any = source.module;
  exportsOf = instance.exports;
  memory = exportsOf.memory;
  console.log("kinds", module instanceof WebAssembly.Module, instance instanceof WebAssembly.Instance, memory instanceof WebAssembly.Memory, exportsOf.tbl instanceof WebAssembly.Table, exportsOf.counter instanceof WebAssembly.Global);
  console.log("exports", WebAssembly.Module.exports(module).map((d: any) => `${d.name}:${d.kind}`).join(" "));
  console.log("imports", WebAssembly.Module.imports(module).map((d: any) => `${d.module}.${d.name}:${d.kind}`).join(" "));
  console.log("custom sections", WebAssembly.Module.customSections(module, "name").length);
  console.log("same exports", instance.exports === instance.exports, typeof exportsOf.add, exportsOf.add.length);

  // Calls, both ways.
  console.log("add", exportsOf.add(2, 3), exportsOf.sub(2, 3), exportsOf.add(0x7fffffff, 1), exportsOf.add(2.9, "4"));
  console.log("viaImport", exportsOf.viaImport(20));
  try {
    exportsOf.viaImport(-1);
  } catch (e: any) {
    console.log("import threw", describe(e), e instanceof Error);
  }
  exportsOf.hello();
  console.log("hello", logged.join(" | "));
  logged = [];
  console.log("fib", exportsOf.fib(20));

  // Memory: views over memory.buffer, text, growth.
  const buffer = memory.buffer;
  console.log("buffer", buffer.byteLength, buffer === memory.buffer, exportsOf.size());
  const view = new Uint8Array(memory.buffer);
  view.set([1, 2, 3, 250], 1000);
  console.log("sum", exportsOf.sum(1000, 4));
  new DataView(memory.buffer).setInt32(2000, -123456, true);
  console.log("load", exportsOf.load(2000));
  console.log("text", decoder.decode(new Uint8Array(memory.buffer, 16, 15)));
  console.log("grow", memory.grow(1), buffer.byteLength, view.byteLength, view.length, memory.buffer.byteLength, buffer === memory.buffer);
  const after = memory.buffer;
  console.log("grow in wasm", exportsOf.grow(2), after.byteLength, memory.buffer.byteLength, exportsOf.size());
  heldView = new Uint8Array(memory.buffer);
  exportsOf.growThenLog();
  heldView = null;
  console.log("grow during a call", logged.join(" | "), memory.buffer.byteLength);
  logged = [];
  console.log("grow past maximum", exportsOf.grow(100));
  try {
    memory.grow(100);
  } catch (e: any) {
    console.log("memory.grow past maximum", e.name);
  }

  // i64 as BigInt: ToBigInt64 (modulo 2^64) in, a BigInt out, through an import too.
  console.log("mul64", exportsOf.mul64(6n, 7n), exportsOf.mul64(-3n, 1000000000n), exportsOf.mul64(4294967296n, 4294967296n), exportsOf.bigPlusOne(5n));
  console.log("i64 wraps", exportsOf.mul64(9223372036854775807n, 2n), exportsOf.mul64(18446744073709551615n, 1n), exportsOf.mul64(2n ** 100n + 3n, 1n));
  console.log("i64 from other values", exportsOf.mul64("6", " 7 "), exportsOf.mul64(true, 5n), exportsOf.mul64("0x10", 2n), typeof exportsOf.mul64(1n, 1n));
  const typed: bigint = exportsOf.mul64(3n, 3n);
  console.log("i64 typed", typed + 1n, BigInt.asUintN(64, exportsOf.mul64(-1n, 1n)), exportsOf.mul64(-1n, 1n) === -1n);
  for (const [label, run] of [
    ["a number", () => exportsOf.mul64(6, 7)],
    ["a fraction", () => exportsOf.mul64(1.5, 2n)],
    ["undefined", () => exportsOf.mul64(undefined, 2n)],
    ["a non-integer string", () => exportsOf.mul64("1.5", 2n)],
  ] as [string, () => unknown][]) {
    try {
      run();
      console.log("mul64 of", label, "did not throw");
    } catch (e: any) {
      console.log("mul64 of", label, describe(e));
    }
  }
  const g64 = new WebAssembly.Global({ value: "i64", mutable: true }, 5n);
  const before = g64.value;
  g64.value = -7n;
  console.log("i64 global", before, g64.value, new WebAssembly.Global({ value: "i64" }).value);

  // Table: funcrefs out and in, calls through it, growth.
  const tbl = exportsOf.tbl;
  console.log("table", tbl.length, tbl.get(0) === exportsOf.add, tbl.get(0)(10, 5), tbl.get(1)(10, 5), tbl.get(2));
  tbl.set(2, exportsOf.sub);
  console.log("callTable", exportsOf.callTable(0, 9, 4), exportsOf.callTable(2, 9, 4));
  try {
    exportsOf.callTable(3, 1, 1);
  } catch (e: any) {
    console.log("null entry", describe(e), isError(e, WebAssembly.RuntimeError));
  }
  console.log("table grow", tbl.grow(2), tbl.length, tbl.get(5));
  try {
    tbl.get(10);
  } catch (e: any) {
    console.log("table get out of range", e.name);
  }
  try {
    tbl.set(0, () => 1);
  } catch (e: any) {
    console.log("table set non-wasm", e.name);
  }

  // Globals.
  const counter = exportsOf.counter;
  console.log("global", counter.value, exportsOf.bump(), counter.value, exportsOf.pi.value, exportsOf.getBase());
  counter.value = 10;
  console.log("global set", exportsOf.bump(), counter.value);
  try {
    exportsOf.pi.value = 1;
  } catch (e: any) {
    console.log("immutable global", e.name);
  }

  // externref: a class instance crosses by reference, and comes back as itself.
  const token = new Token("token");
  const back = exportsOf.echo(token);
  console.log("externref", back === token, back.name, exportsOf.echo(null), exportsOf.echo("text"), exportsOf.echo(5));

  // Traps.
  for (const [label, run] of [
    ["unreachable", () => exportsOf.trap()],
    ["divide by zero", () => exportsOf.div(1, 0)],
    ["overflow", () => exportsOf.div(-2147483648, -1)],
    ["out of bounds", () => exportsOf.load(0x7ffffff0)],
  ] as [string, () => unknown][]) {
    try {
      run();
      console.log(label, "did not trap");
    } catch (e: any) {
      console.log(label, describe(e), isError(e, WebAssembly.RuntimeError));
    }
  }
  try {
    exportsOf.deep(1);
  } catch (e: any) {
    console.log("stack", describe(e));
  }
  console.log("after traps", exportsOf.add(1, 1));

  // A module linked to a memory the program made and to the first instance's export.
  const mem = new WebAssembly.Memory({ initial: 1, maximum: 2 });
  const importer = await (await fetch("/importer.wasm")).arrayBuffer();
  const linked: any = (await WebAssembly.instantiate(importer, { env: { mem, add: exportsOf.add } })).instance.exports;
  linked.poke(8, 1234);
  console.log("linked", new Int32Array(mem.buffer)[2], linked.callAdd(40, 2), mem.grow(1), mem.buffer.byteLength);
  try {
    await WebAssembly.instantiate(importer, { env: { add: exportsOf.add } });
  } catch (e: any) {
    console.log("missing import", e.name, isError(e, WebAssembly.LinkError));
  }

  // A shared memory (the threads proposal) the program made, imported by a module built for threads that uses atomics
  // on it. It grows as the web's does: the old buffer and its views keep their length.
  try {
    new WebAssembly.Memory({ initial: 1, shared: true });
  } catch (e: any) {
    console.log("shared without maximum", describe(e));
  }
  const shared = new WebAssembly.Memory({ initial: 1, maximum: 4, shared: true });
  const threaded: any = (await WebAssembly.instantiate(await (await fetch("/shared.wasm")).arrayBuffer(), { env: { mem: shared } })).instance.exports;
  const sharedBuffer = shared.buffer;
  const words = new Int32Array(sharedBuffer);
  words[4] = 40;
  console.log("shared", threaded.addAt(16, 2), threaded.load(16), words[4], threaded.notify(16), sharedBuffer === shared.buffer);
  console.log("shared grow", shared.grow(1), sharedBuffer.byteLength, words.length, shared.buffer.byteLength, threaded.grow(1), shared.buffer.byteLength);
  try {
    await WebAssembly.instantiate(await (await fetch("/shared.wasm")).arrayBuffer(), { env: { mem } });
  } catch (e: any) {
    console.log("unshared for shared", e.name);
  }

  // Instantiating a Module gives an Instance; instantiateStreaming takes a fetch.
  const again: any = await WebAssembly.instantiate(module, { env });
  console.log("from module", again instanceof WebAssembly.Instance, again.exports.add(4, 4), again.exports.memory === memory);
  const streamed: any = await WebAssembly.instantiateStreaming(fetch("/fixture.wasm"), { env });
  console.log("streamed", streamed.module instanceof WebAssembly.Module, streamed.instance.exports.fib(10));
  const compiled = await WebAssembly.compileStreaming(fetch("/importer.wasm"));
  console.log("compileStreaming", compiled instanceof WebAssembly.Module);
  try {
    await WebAssembly.instantiateStreaming(fetch("/missing.wasm"), { env });
  } catch (e: any) {
    console.log("streamed 404", e.name);
  }
  const table = new WebAssembly.Table({ element: "anyfunc", initial: 2 });
  table.set(1, exportsOf.add);
  console.log("new Table", table.length, table.get(0), table.get(1)(1, 2));

  // The boundary's costs: 1 MiB in and out of the memory, and element access through a view.
  const MiB = 1 << 20;
  while (memory.buffer.byteLength < 65536 + MiB) memory.grow(1);
  const big = new Uint8Array(memory.buffer);
  const src = new Uint8Array(MiB);
  for (let i = 0; i < MiB; i++) src[i] = i & 255;
  let t = performance.now();
  for (let r = 0; r < 16; r++) new Uint8Array(memory.buffer, 65536, MiB).set(src);
  const copyIn = (performance.now() - t) / 16;
  t = performance.now();
  let out: Uint8Array = src;
  for (let r = 0; r < 16; r++) out = new Uint8Array(memory.buffer).slice(65536, 65536 + MiB);
  const copyOut = (performance.now() - t) / 16;
  t = performance.now();
  for (let i = 0; i < MiB; i++) big[65536 + i] = (i * 7) & 255;
  const writes = (performance.now() - t) * 1e6 / MiB;
  t = performance.now();
  let total = 0;
  for (let i = 0; i < MiB; i++) total += big[65536 + i];
  const reads = (performance.now() - t) * 1e6 / MiB;
  t = performance.now();
  const wasmSum = exportsOf.sum(65536, MiB);
  const inWasm = (performance.now() - t) * 1e6 / MiB;
  t = performance.now();
  for (let i = 0; i < 100000; i++) exportsOf.add(i, 1);
  const call = (performance.now() - t) * 1e6 / 100000;
  t = performance.now();
  for (let i = 0; i < 100000; i++) exportsOf.viaImport(i & 1023);
  const callBack = (performance.now() - t) * 1e6 / 100000;
  console.log("measured", out.length, total === wasmSum);
  console.log(`@@TIME copy in 1 MiB ${copyIn.toFixed(3)} ms; copy out 1 MiB ${copyOut.toFixed(3)} ms; view write ${writes.toFixed(2)} ns/element; view read ${reads.toFixed(2)} ns/element; wasm sum ${inWasm.toFixed(2)} ns/byte; export call ${call.toFixed(0)} ns; export calling an import ${callBack.toFixed(0)} ns`);
}

main().then(
  () => console.log("done"),
  (e: any) => console.log("failed", e?.name, e?.message),
);
