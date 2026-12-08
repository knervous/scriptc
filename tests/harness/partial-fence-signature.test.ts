/* A partial build whose refusal is in a method's signature (a parameter type the compiler cannot compile): fencing the
 * method's body leaves the refusal, so the next round fences the method with its signature. The class around it stays,
 * and its other members run. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const outDir = join(import.meta.dirname, "../../node_modules/.cache/scriptc-tests/partial-fence-signature");

const PROGRAM = `class Planes {
  private readonly memory = new ArrayBuffer(64);
  size(): number { return this.memory.byteLength; }
  plane<T extends Float32Array | Uint8Array>(kind: new (buffer: ArrayBuffer, offset: number, length: number) => T, length: number): T {
    return new kind(this.memory, 0, length);
  }
}
const planes = new Planes();
console.log("size", planes.size());
try { console.log(planes.plane(Float32Array, 4).length); } catch (e) { console.log("fenced:", String(e).includes("fenced by a partial build")); }
console.log("after");
`;

test("a refused method signature fences the method, not its class", async () => {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, "main.ts");
  writeFileSync(file, PROGRAM);
  const r = await compile(file, { outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native", experimentalUndefinedSlots: false, partial: true, outPath: join(outDir, "main.ll"), outDir });
  expect((r.diagnostics ?? []).map((d) => `${d.code}: ${d.message}`)).toEqual([]);
  expect(r.ok).toBe(true);
  const fences = (r as { partial?: { name: string; kind: string }[] }).partial ?? [];
  expect(fences.map((f) => `${f.kind} ${f.name}`)).toContain("function plane");
  expect(fences.some((f) => f.kind === "class")).toBe(false);
});
