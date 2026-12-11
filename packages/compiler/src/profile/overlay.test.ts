// project-gen's overlay: a TypeScript copy is a file beside its module while the module is unchanged, and the build knows
// which module each copy stands for (the program's entry builds from its copy: nothing imports the entry).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { readOverlay, writeOverlay } from "./overlay.js";

const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

test("a TypeScript copy reads beside its module, and names the module it stands for, until the module changes", () => {
  const root = mkdtempSync(join(tmpdir(), "scriptw-overlay-")); dirs.push(root);
  const main = join(root, "main.js"), lib = join(root, "lib.js"), out = join(root, ".scriptw/gen");
  writeFileSync(main, "import { f } from './lib.js'\nconsole.log(f(1))\n");
  writeFileSync(lib, "export function f(x) { return x }\n");
  writeOverlay(out, root, new Map([
    [main, { base: "import { f } from './lib.js'\nconsole.log(f(1))\n", text: "import { f } from './lib.js'\nconsole.log(f(1))\n", edits: 0, fences: 0, as: join(root, "main.ts") }],
    [lib, { base: "export function f(x) { return x }\n", text: "export function f(x: number) { return x }\n", edits: 1, fences: 0, as: join(root, "lib.ts") }],
  ]));
  const o = readOverlay(out)!;
  expect(o.copyOf.get(main)).toBe(join(root, "main.ts"));
  expect(o.virtual.get(join(root, "lib.ts"))).toBe("export function f(x: number) { return x }\n");
  // An edited module: its copy is stale, and no longer stands for it.
  writeFileSync(lib, "export function f(x) { return x + 1 }\n");
  const again = readOverlay(out)!;
  expect(again.copyOf.has(lib)).toBe(false);
  expect([...again.stale]).toEqual([lib]);
});
