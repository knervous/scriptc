import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "node:util";
import { afterAll, expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";
import { setDeclarationRoot } from "../src/frontend/dts-paths.js";

// An installed compiler keeps its own declaration files (the ambient, override and Node fallback declarations) inside
// the package that installed it, as the npm package does (node_modules/<package>/packages/compiler/ambient). A program
// that imports that package compiles the package in, and a compiled-in package's declaration files are hidden from the
// checker so its JavaScript types itself. The compiler's own files stay: without them `console` resolves to nothing.
const project = realpathSync(mkdtempSync(join(tmpdir(), "scriptc-installed-declarations-")));
const pkg = join(project, "node_modules/toolbox");
const files: Record<string, string> = {
  "package.json": JSON.stringify({ type: "module" }),
  "main.ts": 'import { twice } from "toolbox";\nconsole.log(twice(21), typeof twice);\n',
  "node_modules/toolbox/package.json": JSON.stringify({ name: "toolbox", version: "1.0.0", type: "module", main: "index.js", types: "index.d.ts" }),
  "node_modules/toolbox/index.js": "export function twice(n) { return n * 2; }\n",
  "node_modules/toolbox/index.d.ts": "export declare function twice(n: number): number;\n",
};
for (const [file, text] of Object.entries(files)) {
  mkdirSync(dirname(join(project, file)), { recursive: true });
  writeFileSync(join(project, file), text);
}
// The compiler's declarations, relocated into the package (as a distribution supplies its declaration directory).
const declarations = join(pkg, "compiler/ambient");
cpSync(fileURLToPath(new URL("../ambient", import.meta.url)), declarations, { recursive: true });
setDeclarationRoot(declarations);

afterAll(() => rmSync(project, { recursive: true, force: true }));

test("compiling in the package that holds the compiler's declarations keeps them in the program", async () => {
  const outDir = join(project, "out");
  const outPath = join(outDir, "main.wasm");
  const r = await compile(join(project, "main.ts"), { outputKind: "wasmgc", outDir, outPath });
  expect(r.ok, r.ok ? "" : r.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")).toBe(true);
  const stdout: string[] = [];
  const m = await instantiateWasmGc(readFileSync(outPath), { log: (...v: unknown[]) => stdout.push(format(...v) + "\n") });
  await m.main();
  expect(stdout.join("")).toBe("42 function\n");
}, 120_000);
