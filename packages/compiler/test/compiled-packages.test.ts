/* A package compiled into a browser build (npmStatic): its browser files are the ones compiled, migration edits and a
 * partial build's fences reach them as the build reads them, and nothing is written into node_modules. */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { format } from "node:util";
import { afterAll, expect, test } from "vitest";
import { compile } from "../src/index.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";
import { planMigration, writeMigration } from "../src/migrate/engine.js";

const root = realpathSync(mkdtempSync(join(tmpdir(), "scriptc-compiled-packages-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function project(name: string, files: Record<string, string>): string {
  const dir = join(root, name);
  const all: Record<string, string> = {
    "package.json": JSON.stringify({ type: "module" }),
    "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", target: "es2022", noEmit: true } }),
    ...files,
  };
  for (const [file, text] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

async function printed(dir: string, options: object, entry = "main.ts"): Promise<string[]> {
  const out = join(dir, "out.wasm");
  const result = await compile(join(dir, entry), { outputKind: "wasmgc", browser: true, dynModel: "native", optimization: "dev", outDir: dir, outPath: out, npmStatic: ["pkg"], ...options } as never) as { ok: boolean; diagnostics?: { message: string }[] };
  expect(result.ok ? [] : result.diagnostics?.map((d) => d.message)).toEqual([]);
  const lines: string[] = [], log = console.log;
  console.log = (...args: unknown[]) => { lines.push(format(...args)); };
  try {
    const instance = await instantiateWasmGc(readFileSync(out), {}) as unknown as { exports: { main(): void; exn: WebAssembly.Tag; exnText(value: unknown): string } };
    try { instance.exports.main(); } catch (e) {
      if (!(e instanceof WebAssembly.Exception)) throw e;
      lines.push(`uncaught ${instance.exports.exnText(e.getArg(instance.exports.exn, 0))}`);
    }
  } finally { console.log = log; }
  return lines;
}

test("a browser build compiles a package's browser and module files, not its node ones", async () => {
  const dir = project("conditions", {
    "main.ts": 'import { build } from "pkg";\nimport { build as esm } from "pkg/esm";\nconsole.log(build(), esm());\n',
    "node_modules/pkg/package.json": JSON.stringify({ name: "pkg", version: "1.0.0", type: "module", exports: {
      ".": { node: "./node.js", browser: "./browser.js", default: "./other.js" },
      "./esm": { node: { import: "./node.js", require: "./node.cjs" }, module: "./module.js", default: "./other.js" },
    } }),
    "node_modules/pkg/node.js": "export const build = () => 'node';\n",
    "node_modules/pkg/browser.js": "export const build = () => 'browser';\n",
    "node_modules/pkg/module.js": "export const build = () => 'module';\n",
    "node_modules/pkg/other.js": "export const build = () => 'other';\n",
  });
  expect(await printed(dir, {})).toEqual(["browser module"]);
}, 60_000);

test("migration edits reach a compiled package as it is read; its files stay as they are", async () => {
  const source = "export function count() { return arguments.length; }\n";
  const dir = project("migrate", {
    "main.ts": 'import { count } from "pkg";\nconsole.log((count as (...a: number[]) => number)(1, 2, 3));\n',
    "node_modules/pkg/package.json": JSON.stringify({ name: "pkg", version: "1.0.0", type: "module", main: "index.js" }),
    "node_modules/pkg/index.js": source,
  });
  const file = join(dir, "node_modules/pkg/index.js");
  const plan = planMigration(join(dir, "main.ts"), { npmStatic: ["pkg"], rules: ["arguments-rest"] });
  expect(plan.kept.map((e) => [e.file, e.rule])).toEqual([[file, "arguments-rest"]]);
  expect(writeMigration(plan)).toEqual([]);
  expect(planMigration(join(dir, "main.ts"), { rules: ["arguments-rest"] }).kept).toEqual([]);
  expect(await printed(dir, { migrate: "exact" })).toEqual(["3"]);
  const list = JSON.parse(readFileSync(join(dir, "out.wasm.migrate.json"), "utf8")) as { applied: { rule: string }[] };
  expect(list.applied.map((e) => e.rule)).toEqual(["arguments-rest"]);
  expect(readFileSync(file, "utf8")).toBe(source);
}, 60_000);

test.each([
  ["JavaScript", "main.js", {}],
  ["JavaScript, partial build", "main.js", { partial: true }],
  ["TypeScript with runtime fences", "main.ts", { experimentalTsFences: true }],
  ["TypeScript, partial build", "main.ts", { partial: true }],
])("a refused statement in a function called through .call throws when it runs; it is not skipped (%s)", async (_, name, options) => {
  const ts = name.endsWith(".ts"), any = ts ? ": any" : "";
  const dir = project(`trial-${name}-${Object.keys(options).join("")}`, { [name]: `let made${any};
(function (${ts ? "this: any" : ""}) {
  function probe(v${any})${any} { v.seen = true; return new Function("return 1")(); }
  made = probe;
}).call(globalThis);
console.log("returned", made({}));
` });
  // A program cannot catch a fence, so it ends the program.
  expect(await printed(dir, options, name)).toEqual([expect.stringMatching(/^uncaught .*SC2020/)]);
}, 60_000);
