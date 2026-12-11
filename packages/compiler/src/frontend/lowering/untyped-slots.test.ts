import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { IrModule, IrType } from "../../ir/ir.js";

// The LLVM lane's native any is chosen when the compiler loads (tests/typed-source/run.mjs sets it the same way).
process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
const { compile } = await import("../../index.js");

/** The module's IR as the native page lane with the untyped fallback lowers it (onLowered; the LLVM text is not used). */
async function lower(source: string): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-untyped-slots-"));
  try {
    const entry = join(dir, "main.ts");
    await writeFile(entry, source);
    let lowered: IrModule | undefined;
    const result = await compile(entry, {
      outDir: dir, outPath: join(dir, "main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", nodeHost: true,
      projectLib: true, experimentalTsNativeAny: true, experimentalTsUntyped: true, onLowered: (mod) => { lowered = mod; },
    });
    if (!result.ok) throw new Error(result.diagnostics.map((item) => `${item.code}: ${item.message}`).join("\n"));
    if (!lowered) throw new Error("no lowered module");
    return lowered;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The kind of a class's field, by the class's source name. */
function fieldKind(module: IrModule, className: string, field: string): IrType["kind"] {
  const cls = module.classes?.find((c) => c.name === className || c.name.endsWith(`.${className}`) || c.jsName === className);
  const found = cls?.fields.find((f) => f.name === field);
  if (!found) throw new Error(`no field ${className}.${field}`);
  return found.type.kind;
}

// untyped-slots.ts: a collection field that a subclass narrows, or that is assigned a collection of other elements, is
// untyped (tests/typed-source/untyped/collections-that-subclasses-narrow). A list and a readonly list of the same elements
// are the same collection: such a field keeps its typed list.
test("a readonly list field given a list of the same elements stays a typed list; one given other elements is untyped", async () => {
  const module = await lower(`
interface Row { readonly name: string; size: number }
class Table {
  rows: readonly Row[] = [];
  set(list: Row[]): void { this.rows = list; }
  total(): number { let n = 0; for (const row of this.rows) n += row.size; return n; }
}
class Tree { id = "t"; }
class Leaf extends Tree { line = 1; }
class Group extends Tree { size = 2; }
class Model {
  groups = new Map<string, Group>();
  children = new Map<string, Group | Leaf>();
  flatten(): number { this.children = this.groups; return this.children.size; }
}
const t = new Table(), m = new Model();
t.set([{ name: "a", size: 1 }]);
console.log(t.total(), m.flatten(), new Leaf().line);
`);
  expect(fieldKind(module, "Table", "rows")).toBe("array");
  expect(fieldKind(module, "Model", "children")).toBe("dyn");
  expect(fieldKind(module, "Model", "groups")).toBe("map");
});
