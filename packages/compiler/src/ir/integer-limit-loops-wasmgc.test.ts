import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../index.js";
import { versionIntegerLimitLoops } from "./integer-limit-loops-wasmgc.js";
import type { IrModule, IrStmt } from "./ir.js";
import { everyStmtList } from "./traverse.js";

/** Untyped functions of one JavaScript module, by name, in the IR the WasmGC emitter runs this pass on. */
async function lower(functions: Record<string, string>): Promise<IrModule> {
  const dir = await mkdtemp(join(tmpdir(), "scriptc-limit-loops-"));
  try {
    const names = Object.keys(functions);
    await writeFile(join(dir, "loops.js"), `// @ts-nocheck\n${names.map((n) => `export function ${n}${functions[n]}`).join("\n")}\n`);
    await writeFile(join(dir, "main.ts"), `import { ${names.join(", ")} } from "./loops.js";\nconst any = (v: unknown): any => v;\n` +
      names.map((n) => `console.log(String(${n}(any([1, 2]), any([3, 4]), any(2))));`).join("\n"));
    let lowered: IrModule | undefined;
    const result = await compile(join(dir, "main.ts"), { outDir: dir, outPath: join(dir, "main.wasm"), outputKind: "wasmgc", browser: true, dynModel: "native",
      objectIrSink: (m: IrModule) => { lowered = m; } });
    if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
    return lowered!;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Which functions get a second loop, counting to a limit held as a number (`<limit>$int`). */
function versioned(mod: IrModule, untypedLimits: boolean): string[] {
  const out: string[] = [];
  for (const f of versionIntegerLimitLoops(mod, untypedLimits).functions) {
    let held = false;
    everyStmtList(f.body, { stmt: (s: IrStmt) => (held ||= s.kind === "varDecl" && /\$int\d*$/.test(s.localId), true), expr: () => true });
    if (held) out.push(f.name.replace(/^.*\./, ""));
  }
  return out;
}

test("a tight loop over an untyped limit gets a version that counts to a number, and no other loop does", async () => {
  const mod = await lower({
    copy: "(a, b, n) { for (let i = 0, l = n; i < l; i++) a[i] = b[i]; return a; }",
    until: "(a, b, n) { let s = 0; for (let i = 0, l = n; i !== l; i++) s = s + a[i]; return s; }",
    // The limit changes in the loop, the counter does, or the body calls something.
    moves: "(a, b, n) { let c = 0; for (let i = 0, l = n; i < l; i++) { a[i] = i; l = 1; c = c + 1; } return c; }",
    skips: "(a, b, n) { let s = 0; for (let i = 0, l = n; i < l; i++) { s = s + a[i]; i = i + 1; } return s; }",
    calls: "(a, b, n) { for (let i = 0, l = n; i < l; i++) a[i] = b.at(i); return a; }",
    // `i !== l` counts past a limit below its start, and a loop with no element access gains nothing.
    past: "(a, b, n) { let s = 0; for (let i = 1, l = n; i !== l; i++) s = s + a[i]; return s; }",
    counts: "(a, b, n) { let s = 0; for (let i = 0, l = n; i < l; i++) s = s + i; return s; }",
  });
  expect(versioned(mod, true)).toEqual(["copy", "until"]);
  expect(versioned(mod, false)).toEqual([]);
}, 60_000);
