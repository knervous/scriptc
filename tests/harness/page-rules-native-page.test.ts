// The rules a native page program (the browser target on the LLVM backend) shares with a WasmGC page: what the page has,
// and how the fork reads a generic class, a union or an assertion. The front-end rebase (2026-12-18) kept many of them
// under wasmGcEmitterTarget(), which is false here, so a large client was refused, and page globals were answered as
// Node's (`typeof DecompressionStream` folded to "function" on a host without one). They ask wasmGcLaneTarget() now.
// Compiled to LLVM IR (no host needed); tests/fixtures/host-island/generic/dyn runs the same forms against Node.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";

// The LLVM lane's native any is chosen when the compiler loads.
process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
const { compile } = await import("@scriptc/compiler");

const fixtures = join(import.meta.dirname, "../fixtures/host-island/generic/dyn");

/** The LLVM IR of a program of these files (`main.ts` its entry), as the native client's pieces compile. */
async function ir(files: Record<string, string>): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "page-rules-native-page-"));
  mkdirSync(join(dir, "out"));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", allowImportingTsExtensions: true, noEmit: true, types: [] } }));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const outPath = join(dir, "out/main.ll");
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath, outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", hostHandles: true, interfaceClassArms: true,
    experimentalTsNativeAny: true,
  });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  return readFileSync(outPath, "utf8");
}

for (const fixture of [
  "table-class-by-literal-key",
  "number-container-buffer",
  "asserted-view-write",
  "conditional-spread-over-earlier",
  "variadic-stored-callback",
  "list-asserted-to-view",
  "union-field-write",
  "union-destructure",
  "conditional-asserted",
  "match-captures",
  "filter-sparse-class-list",
  "rejected-promise-arm",
  "typed-array-undefined-index",
  "optional-call-receiver",
  "prototype-named-field",
  "node-held-as-base",
])
  test(`${fixture} compiles on the native page lane`, async () => {
    // And with no refusal left for run time (an undefined typed-array index threw one in the middle of a loop).
    expect(await ir({ "main.ts": readFileSync(join(fixtures, `${fixture}.ts`), "utf8") })).not.toContain("not supported yet [SC");
  }, 600_000);

test("a class reached only through import type is a page type, as a generic class's argument too", async () => {
  await ir({
    "vec.ts": `export class Vec { x = 0; constructor(x = 0) { this.x = x; }
  toArray(array: number[] | Float32Array, index = 0): this { array[index] = this.x; return this; }
  static From<T extends Vec>(source: Vec, result: T): T { result.x = source.x; return result; } }
console.log("vec.ts must not run");
`,
    "main.ts": `import type { Vec } from "./vec.ts";
class Channel<T> {
  private handlers: Array<(payload: T) => void> = [];
  add(handler: (payload: T) => void): void { this.handlers.push(handler); }
  emit(payload: T): void { for (const handler of this.handlers.slice()) handler(payload); }
}
const moved = new Channel<Vec>();
moved.add((v) => console.log(v.x));
moved.emit({ x: 3 } as never);
`,
  });
}, 600_000);

test("page globals are the page's: probed, read and constructed there, never answered as Node's", async () => {
  const text = await ir({
    "main.ts": `export function probes(): string {
  return [typeof DecompressionStream, typeof AudioContext === "undefined", typeof crypto.subtle, "BroadcastChannel" in globalThis].join();
}
export function made(bytes: Uint8Array<ArrayBuffer>): unknown[] {
  const form = new FormData();
  form.append("a", "b");
  return [form, new Blob([bytes]).stream(), new Event("resize"), new CustomEvent("x", { detail: 4 }), new EventTarget()];
}
export async function digest(bytes: Uint8Array<ArrayBuffer>): Promise<number> {
  return (await crypto.subtle.digest("SHA-256", bytes)).byteLength;
}
window.dispatchEvent(new Event("resize"));
console.log(probes(), made(new Uint8Array([1])).length);
void digest(new Uint8Array([1])).then((n) => console.log(n));
`,
  });
  // Each name is read off the page, not folded or built by the runtime.
  for (const name of ["DecompressionStream", "FormData", "Blob", "Event", "CustomEvent"]) expect(text).toContain(`${name}\\00`);
  expect(text).not.toMatch(/@scr_(event_new|custom_event_new|event_target_new|blob_new|webcrypto\w*)\b/);
}, 600_000);

test("a page's compression streams and transferred buffers are the host's: no zlib engine, no detachable-buffer checks", async () => {
  const text = await ir({
    "main.ts": `export async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer | null> {
  if (typeof DecompressionStream === "undefined") return null;
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
const port = new MessageChannel().port1;
const sent = new Float32Array([1, 2, 3]);
port.postMessage({ sent }, [sent.buffer]);
export function total(values: Float32Array): number { let sum = 0; for (let i = 0; i < values.length; i++) sum += values[i]!; return sum; }
console.log(total(sent));
void inflate(new Uint8Array([1])).then((b) => console.log(b === null));
`,
  });
  expect(text).not.toMatch(/@scr_(zlib_compression_stream|webstream_install|js_bytes_require_live|js_buffers_arm\w*)\b/);
}, 600_000);

test("a keyed write to a dictionary and a field named prototype leave every method a direct call", async () => {
  const text = await ir({ "main.ts": readFileSync(join(fixtures, "prototype-named-field.ts"), "utf8") });
  // The replaceable-method test reads the instance's properties into these locals before each call.
  expect(text).not.toMatch(/callbackBag|callbackUnreplaced/);
}, 600_000);

test("a class arm's guard asks the object's class where a base class's arm can hold it, and the tag alone elsewhere", async () => {
  const program = readFileSync(join(fixtures, "node-held-as-base.ts"), "utf8");
  expect(await ir({ "main.ts": program })).toMatch(/; narrow \S*MeshObject$/m);
  // The same interfaces, implemented by classes that are no kin.
  const apart = program.replace(/class (Mesh|Light)Object extends SceneNodeObject (implements \w+) \{/g,
    "class $1Object $2 {\n  children: SceneNode[] = [];\n  parent: SceneNode | null = null;\n  constructor(public name: string) {}");
  expect(apart).not.toContain("extends SceneNodeObject");
  expect(await ir({ "main.ts": apart })).not.toMatch(/; narrow \S*Object$/m);
}, 600_000);
