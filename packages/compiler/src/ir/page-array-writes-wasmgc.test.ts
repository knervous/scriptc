import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile, deserializeModule, serializeModule } from "../index.js";
import type { IrModule } from "./ir.js";
import { syncPageArrayWrites } from "./page-array-writes-wasmgc.js";
import { everyStmtList } from "./traverse.js";

/** The calls the pass adds to function `name` of `source`, in order. */
async function added(source: string, name: string): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-page-arrays-"));
  try {
    const entry = join(dir, "main.ts");
    await writeFile(entry, source);
    let lowered: IrModule | undefined;
    const result = await compile(entry, { outDir: dir, outPath: join(dir, "main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native", objectIrSink: (m: IrModule) => { lowered = m; } });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    const out: string[] = [], fn = syncPageArrayWrites(deserializeModule(serializeModule(lowered!))).mod.functions.find((f) => f.name === name || f.name === `%${name}`)!;
    everyStmtList(fn.body, { stmt: () => true, expr: (e) => { if (e.kind === "libCall" && e.fn.startsWith("bytes.page")) out.push(e.fn.slice("bytes.page".length)); return true; } });
    return out;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const PAGE = "interface Page { readonly data: Float32Array; paint(d: Float32Array): void }\ndeclare function page(): Page;\n";

test("arrays only the program can have made are written as before", async () => {
  expect(await added(`
    const table = new Float32Array(8), bits = new Uint32Array(table.buffer), tail = table.subarray(4);
    function fill(x: Float32Array, v: number): Float32Array { for (let i = 0; i < x.length; i++) x[i] = v; x[0] = 1; x.set([2, 3], 1); return x; }
    export function run(n: number): number {
      const own = fill(new Float32Array(4), n), part = own.subarray(1), copy = table.slice();
      bits[0] = n; tail[1] = n; own[2] = n; part[0] = n; copy[3] = n; new DataView(own.buffer).setInt8(0, n);
      return fill(own, 2)[0]!;
    }
    console.log(run(3));`, "run")).toEqual([]);
}, 60000);

test("a parameter that a page's array reaches is followed, the same function's own arrays are not", async () => {
  expect(await added(`${PAGE}
    function put(x: Float32Array, v: number): void { const own = new Float32Array(2); own[0] = v; x[1] = own[0]!; }
    put(page().data, 2); put(new Float32Array(3), 4);`, "put")).toEqual(["SyncAt"]);
}, 60000);

test("one sync after a loop that fills a stretch, one flush after any other loop of the program's own arithmetic, one per other write or run", async () => {
  const writes = (body: string): Promise<string[]> => added(`${PAGE}
    const next = (i: number): number => i * 3 % 7, said = (i: number): number => String(i).length;
    interface Point { x: number; y: number }
    function put(x: Float32Array, n: number, p: Point, list: Point[]): void { ${body} }
    put(page().data, next(2), { x: 1, y: 2 }, []);`, "put");
  expect(await writes("for (let i = 0; i < n; i++) x[i] = Math.sqrt(i) + x[i + 1]!;")).toEqual(["SyncSpan"]);
  expect(await writes("for (let i = 2; i <= n; i += 2) { x[n + i * 2] = p.x; x[n + i * 2 + 1] = 1; x[n + i * 2 + 3] = 3; x[n + i * 2 + 2] = p.y; }")).toEqual(["SyncSpan"]);
  expect(await writes("for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) x[y * n + i] = i;")).toEqual(["NoteSpan", "Flush"]);
  // Not all of a stretch, more than one, or a read that may throw after a write.
  for (const body of ["x[i * 2] = i;", "if (i > 2) x[i] = i;", "x[i] = list[i]!.x;", "x[i % 3] = i;"]) expect(await writes(`for (let i = 0; i < n; i++) ${body}`)).toEqual(["NoteAt", "Flush"]);
  expect(await writes("for (let i = 0; i < n; i++) x[i] = next(i);")).toEqual(["NoteAt", "Flush"]);
  expect(await writes("for (let i = 0; i < n; i++) x[i] = said(i);")).toEqual(["SyncAt"]);
  expect(await writes("x[1] = n; x[0] = n * 2; x[2] = 3; x[3] = 4;")).toEqual(["SyncRange"]);
  expect(await writes("for (let i = 0; i < n; i++) { const o = said(i) * 4; x[o] = 1; x[o + 1] = 2; x[o + 2] = 3; }")).toEqual(["SyncSpan"]);
  expect(await writes("x[0] = n; x[5] = 3;")).toEqual(["SyncAt", "SyncAt"]);
  expect(await writes("x[0] = n; x[1] = p.x;")).toEqual(["SyncAt", "SyncAt"]);
  expect(await writes("x.set(new Float32Array(n), 2);")).toEqual(["SyncRange"]);
  expect(await writes("x.fill(n); x.copyWithin(0, 2);")).toEqual(["SyncFill", "SyncMove"]);
}, 240000);

test("a call that hands the array to the page lends it, once around a loop that reads nothing it may hold", async () => {
  const lent = (body: string): Promise<string[]> => added(`${PAGE}
    declare function paint(d: Float32Array, v: number): void;
    function show(d: Float32Array): void { ${body} }
    show(page().data);`, "show");
  expect(await lent("paint(d, 1); paint(new Float32Array(2), 2);")).toEqual(["Lend", "Return"]);
  expect(await lent("for (let i = 0; i < 9; i++) paint(d, i);")).toEqual(["Lend", "Return"]);
  expect(await lent("let sum = 0; for (let i = 0; i < 9; i++) { paint(d, i); sum += d[i]!; } paint(d, sum);")).toEqual(["Lend", "Return", "Lend", "Return"]);
}, 120000);
