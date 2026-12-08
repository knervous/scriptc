/* Programs checked against JavaScript nobody typed, on the lanes with native any: a compiled-in package that publishes no
 * declarations, and the program's own unchecked JavaScript. */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { format } from "node:util";
import { afterAll, expect, test, vi } from "vitest";
import { compile, planBuildMigration } from "../src/index.js";
import { formatMigration } from "../src/migrate/engine.js";
import { instantiateWasmGc } from "../src/backend/wasmgc/host.js";

const root = realpathSync(mkdtempSync(join(tmpdir(), "scriptc-untyped-packages-")));
afterAll(() => rmSync(root, { recursive: true, force: true }));

// What inference from JavaScript misses: members defined through Object.defineProperties and through an alias of `this`.
const shapes = `
export class Node3 {
  constructor() { Object.defineProperties(this, { position: { enumerable: true, value: { x: 0, y: 0 } } }); this.children = []; }
  add(child) { this.children.push(child); return this; }
}
function Renderer(options = {}) { const scope = this; scope.shadow = { enabled: false }; this.size = options.size !== undefined ? options.size : 1; this.setSize = function (n) { scope.size = n; }; }
export { Renderer };
`;

function project(name: string, files: Record<string, string>, options: Record<string, unknown> = {}): string {
  const dir = join(root, name);
  const all: Record<string, string> = {
    "package.json": JSON.stringify({ type: "module" }),
    "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true, module: "esnext", moduleResolution: "bundler", target: "es2022", lib: ["es2022", "dom"], noEmit: true, ...options } }),
    "node_modules/shapes/package.json": JSON.stringify({ name: "shapes", version: "1.0.0", type: "module", exports: "./index.js" }),
    "node_modules/shapes/index.js": shapes,
    ...files,
  };
  for (const [file, text] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

async function build(dir: string, entry: string, npmStatic: string[] = []): Promise<{ ok: boolean; errors: string[]; wasm: string }> {
  const wasm = join(dir, "out", "p.wasm");
  const r = await compile(join(dir, entry), { outputKind: "wasmgc", outDir: join(dir, "out"), outPath: wasm, browser: true, dynModel: "native", experimentalTsNativeAny: true, ...(npmStatic.length ? { npmStatic } : {}) });
  return { ok: r.ok, errors: (r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${d.message}`), wasm };
}

/** What the program logs (a page build logs through the page's own console). */
async function output(wasm: string): Promise<string[]> {
  const lines: string[] = [];
  const log = vi.spyOn(console, "log").mockImplementation((...v: unknown[]) => { lines.push(format(...v)); });
  try {
    const m = await instantiateWasmGc(readFileSync(wasm), { onUncaught: (e: unknown) => lines.push(`uncaught ${String(e)}`) });
    await m.main();
    m.stopTimers();
  } finally { log.mockRestore(); }
  return lines;
}

test("typed code over a compiled-in package without types compiles where only the inferred types refuse it", async () => {
  const dir = project("typed", { "main.ts": `
import { Node3, Renderer } from "shapes";
class Box extends Node3 { side = 2; move(x: number) { this.position.x = x; return this; } }
const renderer = new Renderer({ size: 3 });
renderer.shadow.enabled = true;
renderer.setSize(8);
const box = new Box().move(5);
const scene = new Node3().add(box);
scene.children.forEach((child) => console.log(child.position.x, child.side));
console.log(renderer.size, renderer.shadow.enabled, box.position.y);
` });
  const built = await build(dir, "main.ts", ["shapes"]);
  expect(built.errors).toEqual([]);
  expect(await output(built.wasm)).toEqual(["5 2", "8 true 0"]);
});

test("the program's own errors, and an import the package does not export, still stop it", async () => {
  const own = await build(project("own", { "main.ts": `import { Renderer } from "shapes";\nconst r = new Renderer({ size: 1 });\nr.shadow.enabled = true;\nconst n: number = "one";\nconsole.log(n, r.size);\n` }), "main.ts", ["shapes"]);
  expect(own.ok).toBe(false);
  expect(own.errors.length).toBe(1);
  expect(own.errors[0]).toContain("Type 'string' is not assignable to type 'number'");
  const missing = await build(project("missing", { "main.ts": `import { Renderer, Missing } from "shapes";\nconsole.log(new Renderer().size, Missing);\n` }), "main.ts", ["shapes"]);
  expect(missing.ok).toBe(false);
  expect(missing.errors.join()).toContain("Missing");
});

test("the program's own JavaScript is type-checked only where the project asks for it", async () => {
  // `@readonly` is for readers: the field is written later.
  const files = { "main.js": `class A { constructor() {\n/**\n * @type {number}\n * @readonly\n */\nthis.n = 1; } }\nconst a = new A();\na.n = 2;\nconsole.log(a.n);\n` };
  const built = await build(project("js", files), "main.js");
  expect(built.errors).toEqual([]);
  expect(await output(built.wasm)).toEqual(["2"]);
  expect((await build(project("js-checked", files, { allowJs: true, checkJs: true }), "main.js")).errors.join()).toContain("read-only property");
  expect((await build(project("js-asks", { "main.js": `// @ts-check\n${files["main.js"]}` }), "main.js")).errors.join()).toContain("read-only property");
  expect((await build(project("js-twice", { "main.js": "let a = 1;\nlet a = 2;\nconsole.log(a);\n" }), "main.js")).errors.join()).toContain("redeclare");
});

test("an installed package whose entry is not there is named as unbuilt", async () => {
  const dir = project("unbuilt", {
    "main.ts": `import { a } from "later";\nconsole.log(a);\n`,
    "node_modules/later/package.json": JSON.stringify({ name: "later", version: "1.0.0", type: "module", exports: { ".": "./dist/index.js" } }),
    "node_modules/later/src/index.ts": "export const a = 1;\n",
  });
  expect((await build(dir, "main.ts")).errors.join("\n")).toMatch(/installed, but its entry .*dist\/index\.js does not exist/);
});

test("a migration plan reads a page program as one and lists what the program fails on", async () => {
  const dir = project("plan", { "main.ts": `document.title = "a";\nconst n: number = "one";\nconsole.log(n);\n` }, { lib: ["es2022"] });
  const planned = (options: object) => planBuildMigration(join(dir, "main.ts"), { level: "exact" }, options as Parameters<typeof planBuildMigration>[2]);
  const plan = await planned({});
  expect([plan.browser, (await planned({ browser: false })).browser]).toEqual([true, false]);
  expect(formatMigration(plan, dir)).toContain("Type 'string' is not assignable to type 'number'");
});
