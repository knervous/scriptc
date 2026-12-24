import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { IrModule, IrType } from "../../ir/ir.js";
import { compile } from "../../index.js";

/** What `Options` is to the function `mask` that reads it, in a program that ends with `uses`: its layouts by their fields. */
async function layouts(uses: string): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-literal-arms-"));
  try {
    const entry = join(dir, "main.ts");
    await writeFile(entry, `
interface Options { name?: string; size?: number; hidden?: boolean }
interface Entry { readonly id: number; readonly options: Options }
function mask(o: Options): number { return (o.name !== undefined ? 1 : 0) | (o.size !== undefined ? 2 : 0) | (o.hidden !== undefined ? 4 : 0); }
const yes = Date.now() > 5;
${uses}
`);
    let lowered: IrModule | undefined;
    const result = await compile(entry, {
      outDir: dir, outPath: join(dir, "main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native",
      interfaceClassArms: true, onLowered: (mod) => { lowered = mod; },
    });
    if (!result.ok) throw new Error(result.diagnostics.map((item) => `${item.code}: ${item.message}`).join("\n"));
    const module = lowered!, fn = module.functions.find((f) => f.name.endsWith("mask"))!, type = fn.params[0]!.type;
    const fieldsOf = (t: IrType): string => t.kind !== "record" ? t.kind
      : module.records!.find((r) => r.id === t.shapeId)!.fields.map((f) => f.name + (f.type.kind === "union" ? "?" : "")).join();
    return (type.kind === "union" ? module.unions!.find((u) => u.id === type.unionId)!.arms : [type]).map(fieldsOf).sort();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const OWN = "hidden?,name?,size?";

// interface-class-arms.ts record: a literal is built as the type it is written for, wherever it stands.
test("literals in branches, beside operators and below other literals are no layouts of the type they are written for", async () => {
  expect(await layouts(`console.log(mask(yes ? { hidden: true } : { hidden: true, name: "a" }));`)).toEqual([OWN]);
  expect(await layouts(`const given = (o?: Options): number => mask(o ?? { size: 1 }) + mask(o || { hidden: true }); console.log(given());`)).toEqual([OWN]);
  expect(await layouts(`const list: Entry[] = [{ id: 1, options: { hidden: true } }, { id: 2, options: yes ? { size: 1 } : { name: "b" } }]; console.log(list.map((e) => mask(e.options)).join());`)).toEqual([OWN]);
});

test("a record held under its own type stays a layout of the wider type", async () => {
  expect(await layouts(`const held = { hidden: true }; console.log(mask(held), mask({ size: 1 }), held.hidden);`)).toHaveLength(2);
  expect(await layouts(`const held = { hidden: true }; const e: Entry = { id: 1, options: held }; console.log(mask(e.options), mask({ size: 1 }), held.hidden);`)).toHaveLength(2);
  expect(await layouts(`const held = { hidden: true }; console.log(mask(yes ? held : { size: 1 }), held.hidden);`)).toHaveLength(2);
});
