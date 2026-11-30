// Typed loop twins (loop-twins.ts) on small untyped libraries written for these tests: the loops that get a twin, the
// shape of the versioned site, and one refusal per reason.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { compile, deserializeModule } from "../../index.js";
import type { IrModule } from "../../ir/ir.js";
import { twinLoops } from "./loop-twins.js";

async function twins(js: string) {
  const dir = await mkdtemp(join(tmpdir(), "scriptw-loop-twins-"));
  try {
    // Only \`run\` is exported and called: the loop functions are called from inside the module, so discovery finds
    // their parameters' kinds from their callers (a function used as a value hides them).
    await writeFile(join(dir, "main.ts"), `import { run } from "./lib.js";\nconsole.log(run(8));`);
    await writeFile(join(dir, "lib.js"), js);
    const outPath = join(dir, "main.ir.json");
    const r = await compile(join(dir, "main.ts"), { outDir: dir, outPath, outputKind: "ir", browser: true, dynModel: "native" });
    if (!r.ok) throw new Error(r.diagnostics.map((d) => d.message).join("\n"));
    const mod: IrModule = deserializeModule(await readFile(outPath, "utf8"));
    const out = twinLoops(mod);
    const text = (name: string) => JSON.stringify(out.module.functions.find((f) => f.name.endsWith(name))?.body ?? null);
    return { notes: out.notes, text };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const LIB = `
function rebase(out, src, ox, n) {
  for (let i = 0; i < n; i++) { const b = i * 4, a = i * 3; out[b] = src[a] - ox; out[b + 1] = src[a + 1]; out[b + 2] = src[a + 2] * 2; out[b + 3] = 1; }
}
function total(src, n) { let s = 0; for (let i = 0; i < n; i++) s += src[i]; return s; }
function viaField(holder, n) { for (let i = 0; i < n; i++) holder.out[i] = holder.src[i] + 1; }
function typedAlready(n) { const a = new Float32Array(n), b = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = b[i] * 2; return a; }
function callsOut(out, src, n, f) { for (let i = 0; i < n; i++) out[i] = f(src[i]); }
export function run(n) {
  const out = new Float32Array(n * 4), src = new Float64Array(n * 3);
  rebase(out, src, 1, n);
  viaField({ out: new Float32Array(n), src: new Float32Array(n) }, n);
  callsOut(new Float32Array(n), new Float32Array(n), n, (x) => x + 1);
  return total(src, n) + typedAlready(n)[0];
}
`;

describe("typed loop twins", () => {
  test("an untyped map over typed arrays: the guards, the typed twin and the loop as written", async () => {
    const t = await twins(LIB);
    const body = t.text("rebase");
    expect(body).toContain('"fn":"dyn.rawTypedIs"');
    expect(body).toContain('"kind":"bytesSet"');
    expect(body).toContain('"method":"get"');
    // The loop as written stays, behind !ok.
    expect(body).toContain('"callee":"%dyn.class.index.set"');
    expect(t.notes.filter((n) => n.twinned).length).toBeGreaterThanOrEqual(1);
  });
  test("one refusal per reason", async () => {
    const t = await twins(LIB);
    const reasons = t.notes.filter((n) => !n.twinned).map((n) => n.reason);
    expect(reasons).toEqual(expect.arrayContaining(["a reduction"]));
    expect(t.text("typedAlready")).not.toContain("rawTypedIs");
    expect(t.text("callsOut")).not.toContain("rawTypedIs");
    expect(t.text("viaField")).not.toContain("rawTypedIs");
  });
});
