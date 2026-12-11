import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "../../index.js";

/** Every string constant a module carries: its imports from module "'" (each name is the text). */
function stringConstants(bytes: Uint8Array): string[] {
  const wa = (globalThis as unknown as { WebAssembly: { Module: { new (b: Uint8Array, o?: unknown): object; imports(m: object): { module: string; name: string }[] } } }).WebAssembly;
  const module = new wa.Module(bytes, { builtins: ["js-string"] });
  return wa.Module.imports(module).filter((i) => i.module === "'").map((i) => i.name);
}

/** A package whose `label()` loads its other module with a dynamic import: the namespace carries that module's id. */
function writePackage(folder: string, name: string): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), JSON.stringify({ name, version: "1.0.0", type: "module", main: "index.js", types: "index.d.ts" }));
  writeFileSync(join(folder, "part.js"), `export const part = "${name} part";\n`);
  writeFileSync(join(folder, "index.js"), `export async function label() { const loaded = await import("./part.js"); return loaded.part; }\n`);
  writeFileSync(join(folder, "index.d.ts"), "export declare function label(): Promise<string>;\n");
}

/** A project (its own package.json) importing a package from its node_modules and one from its parent folder's, built
 * as a WasmGC page module, release or dev. */
async function build(release: boolean): Promise<{ root: string; bytes: Buffer; strings: string[] }> {
  const root = mkdtempSync(join(tmpdir(), "release-paths-test-"));
  const app = join(root, "app");
  writePackage(join(app, "node_modules", "near-pkg"), "near-pkg");
  writePackage(join(root, "node_modules", "far-pkg"), "far-pkg");
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "app", private: true, type: "module" }));
  writeFileSync(join(app, "main.ts"), [
    "import { label as nearLabel } from \"near-pkg\";",
    "import { label as farLabel } from \"far-pkg\";",
    "const page: any = globalThis;",
    // A page value checked into a union: its mismatch message names the source site.
    "const value: string | number = page.appValue ?? 1;",
    "console.log(typeof value, await nearLabel(), await farLabel());",
  ].join("\n") + "\n");
  const out = join(app, "main.wasm");
  const r = await compile(join(app, "main.ts"), { outDir: app, outPath: out, outputKind: "wasmgc", browser: true, dynModel: "native", npmStatic: "auto", release });
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics).slice(0, 800));
  const bytes = readFileSync(out);
  return { root, bytes, strings: stringConstants(new Uint8Array(bytes)) };
}

// The folders a release module must not name: the project's, the temporary folder's and the home folder, each also
// as its real path (macOS's /var is /private/var).
const machineFolders = (root: string): string[] => [...new Set([root, realpathSync(root), tmpdir(), realpathSync(tmpdir()), homedir()])];

test("a WasmGC release module names no folder of the machine that built it, byte for byte", async () => {
  const { root, bytes, strings } = await build(true);
  for (const folder of machineFolders(root)) expect({ folder, found: bytes.includes(Buffer.from(folder)) }).toEqual({ folder, found: false });
  // Its runtime text still names sites and modules, from the project's root.
  expect(strings.some((s) => /\bat main\.ts:\d+/.test(s))).toBe(true);
  expect(strings).toContain("file:node_modules/near-pkg/part.js");
  // A package outside the project shows from the folder that holds its node_modules, under a hash of that folder's
  // path from the project (`..`).
  expect(strings.some((s) => /^file:external-[0-9a-f]{8}\/node_modules\/far-pkg\/part\.js$/.test(s))).toBe(true);
}, 240000);

// The same checkout in two places (two machines' folders): the same bytes, the outside package's id included.
test("a WasmGC release module is the same wherever the project sits", async () => {
  const first = await build(true), second = await build(true);
  const far = (strings: string[]): string | undefined => strings.find((s) => s.includes("/node_modules/far-pkg/"));
  expect(far(first.strings)).toBeDefined();
  expect(far(second.strings)).toBe(far(first.strings));
  expect(Buffer.compare(first.bytes, second.bytes)).toBe(0);
}, 240000);

test("a WasmGC dev module keeps the absolute paths a debugger finds the files by", async () => {
  const { root, strings } = await build(false);
  expect(strings.some((s) => s.includes(realpathSync(root)) || s.includes(root))).toBe(true);
}, 240000);
