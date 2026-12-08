// Exposing a class's prototype whole (Object.getPrototypeOf of an instance) installs every method on it as a value, and
// a generic method stands in as its erased instance (its type parameters at unknown). One that takes a constructor
// (`make<T>(View: { new (at: number): T; readonly SIZE: number }): T`) has none: with T unknown there is no class to
// construct. Building it anyway refused the method's declaration (SC2001, instantiating 'make' with <unknown>), and with
// it every typed call of it. Such a method now has no erased instance, and the prototype exposure refuses at run time,
// as it does for a member that cannot cross.
// Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const MAIN = `class Row {
  static readonly SIZE = 8;
  constructor(public view: Float64Array, public at: number) {}
  set x(value: number) { this.view[this.at] = value; }
}
class Arena {
  readonly view = new Float64Array(64);
  used = 0;
  make<T>(View: { new (view: Float64Array, at: number): T; readonly SIZE: number }): T {
    const at = this.used;
    this.used += View.SIZE;
    return new View(this.view, at);
  }
}
const arena = new Arena();
arena.make(Row).x = 3;
const proto: unknown = Object.getPrototypeOf(arena);
console.log(typeof proto, arena.view[0], arena.used);
`;

test("a class whose generic method takes a constructor compiles with its prototype exposed in a native page program", async () => {
  const dir = mkdtempSync(join(tmpdir(), "prototype-generic-constructor-"));
  mkdirSync(join(dir, "out"));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", types: [] } }));
  writeFileSync(join(dir, "main.ts"), MAIN);
  const r = await compile(join(dir, "main.ts"), {
    outDir: join(dir, "out"), outPath: join(dir, "out/main.ll"), outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native",
  });
  expect(r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([]);
}, 600_000);
