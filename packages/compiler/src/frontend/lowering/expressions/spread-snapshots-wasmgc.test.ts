// A merge of two partial records on the WasmGC emitter keeps the fork's form: one snapshot local per field. The rebased
// lowering split each pending field into a value and a presence flag, a second local and a second test per field, which
// took the two-Partial merges of wide records past V8's Liftoff budget (locals x ifs).
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile, deserializeModule, serializeModule } from "../../../index.js";
import type { IrFunction, IrModule } from "../../../ir/ir.js";

async function lower(source: string): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-spread-snapshots-"));
  try {
    const entry = join(dir, "main.ts"), outPath = join(dir, "main.wasm");
    await writeFile(entry, source);
    let lowered: IrModule | undefined;
    const result = await compile(entry, {
      outDir: dir, outPath, outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev",
      objectIrSink: (m: IrModule) => { lowered = m; },
    });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    return deserializeModule(serializeModule(lowered!));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const kinds = ["number", "string", "boolean", '"on" | "off"'];
const FIELDS = 24;
const fieldList = Array.from({ length: FIELDS }, (_, i) => `  k${i}: ${kinds[i % kinds.length]};`).join("\n");

test("a two-Partial merge snapshots each field once", async () => {
  const mod = await lower(`interface Wide {
${fieldList}
}
function merge(a: Partial<Wide>, b: Partial<Wide>): Partial<Wide> { return { ...a, ...b }; }
function mergeOver(a: Partial<Wide> | null, b: Partial<Wide>): Partial<Wide> { return { ...a, ...b }; }
console.log(JSON.stringify(merge({ k0: 1 }, { k1: "x" })), JSON.stringify(mergeOver(null, { k2: true })));
`);
  // The pending fields' snapshots, and the sources' own: records, and one union for the nullable source.
  const snapshots = (f: IrFunction): string[] =>
    f.locals.filter((l) => l.name === "%spreadValue" && l.type.kind !== "record").map((l) => l.type.kind);
  for (const name of ["merge", "mergeOver"]) {
    const kinds = snapshots(mod.functions.find((f) => f.name === name)!);
    expect(kinds.filter((k) => k === "bool"), name).toEqual([]);
    expect(kinds.length, name).toBe(name === "merge" ? FIELDS : FIELDS + 1);
  }
});
