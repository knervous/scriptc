// hostCallChecks: a host method a native host serves only for some arguments is checked at build time in a native page
// program (the LLVM lane's browser target). A call of the checked method, declared by the checked package, whose first
// argument is a string literal the check's pattern matches compiles; a literal it does not match, or a computed
// argument, is refused (SC2020) with the check's message. A method of the same name another package declares is not
// checked, and the WasmGC lane (a page engine runs the source) checks nothing. Compiled to LLVM IR (no host needed).
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("a checked host method's calls are refused at build time unless the check admits them", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "host-call-checks-")));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  const pkg = (name: string) => {
    mkdirSync(join(dir, "node_modules", name), { recursive: true });
    writeFileSync(join(dir, "node_modules", name, "package.json"), JSON.stringify({ name, types: "index.d.ts" }));
    writeFileSync(join(dir, "node_modules", name, "index.d.ts"),
      "export interface Contents { run(code: string): Promise<unknown>; }\nexport declare const contents: Contents;\n");
  };
  pkg("hostpkg");
  pkg("otherpkg");
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, moduleResolution: "bundler", module: "esnext" }, include: ["."] }));
  writeFileSync(join(dir, "main.ts"), [
    'import { contents } from "hostpkg";',
    'import { contents as other } from "otherpkg";',
    'export async function served(): Promise<unknown> { return contents.run("page.ready"); }',
    'export async function called(): Promise<unknown> { return contents.run("page.go(1, true)"); }',
    'export async function source(): Promise<unknown> { return contents.run("for (;;) {}"); }',
    'export async function computed(code: string): Promise<unknown> { return contents.run(code); }',
    'export async function elsewhere(): Promise<unknown> { return other.run("for (;;) {}"); }',
    'void Promise.all([served(), called(), source(), computed(String(Date.now())), elsewhere()]);',
    "",
  ].join("\n"));
  const check = { module: "hostpkg", method: "run", source: String.raw`^[\w$]+(?:\.[\w$]+)*(?:\(.*\))?$`, message: "run takes no source here; use messages", hint: "a property path or a call" };
  const refusals = async (opts: Record<string, unknown>) => {
    const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main.out"), hostModules: ["hostpkg", "otherpkg"], hostCallChecks: [check], ...opts });
    return r.ok ? [] : r.diagnostics.map((d) => `${d.code} ${d.message}`);
  };
  expect(await refusals({ outputKind: "llvm", backend: "llvm", browser: true, dynModel: "native" })).toEqual([
    'SC2020 run takes no source here; use messages: contents.run("for (;;) {}")',
    "SC2020 run takes no source here; use messages: contents.run(code)",
  ]);
  expect(await refusals({ outputKind: "wasmgc", browser: true, dynModel: "native" })).toEqual([]);
}, 600_000);
