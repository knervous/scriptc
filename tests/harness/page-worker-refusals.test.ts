// Worker pieces of a native page program (packages/compiler/src/index.ts buildWorkerPieces), checked without linking (a
// refusal stops the build before the link, so no host archive is needed):
// - a worker module that does not compile: the build reports the refusals of every worker piece and of the page
//   program itself in one result, so a partial build can fence them all in one round;
// - a worker module whose own directory has another config: it compiles under the page program's config;
// - a worker module in another package: it reads the declaration twins the page program reads (its realm);
// - with a worker piece refused, the page program is checked on the LLVM lane the executable builds on;
// - module workers that do not compile as one program compile one piece each, and the build's notes say why.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

test("every worker piece's refusals and the page program's arrive together", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-worker-refusals-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  // Each module mixes a boolean and a string in one logical operator whose checker type is the boolean (SC1042).
  const refused = (name: string) => `const off${name} = false;\nconsole.log(off${name} && "${name}");\n`;
  writeFileSync(join(dir, "main.ts"), `new Worker(new URL("./a.worker.ts", import.meta.url));\nnew Worker(new URL("./b.worker.ts", import.meta.url));\n${refused("main")}`);
  writeFileSync(join(dir, "a.worker.ts"), refused("a"));
  writeFileSync(join(dir, "b.worker.ts"), refused("b"));
  const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main"), outputKind: "exe", backend: "llvm", browser: true, conditions: ["wasmgc"], optimization: "dev" });
  expect(r.ok).toBe(false);
  const where = (r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${(d.loc?.file ?? "").slice(dir.length + 1)}`).sort();
  expect(where).toEqual(["SC1042 a.worker.ts", "SC1042 b.worker.ts", "SC1042 main.ts"]);
}, 600_000);

test("a worker module compiles under the page program's config, not the one beside it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-worker-config-"));
  const outDir = join(dir, "out");
  mkdirSync(join(dir, "app/workers"), { recursive: true });
  mkdirSync(join(dir, "shared"), { recursive: true });
  mkdirSync(outDir);
  // The page program's config maps `@shared/*`; the worker's directory holds a solution-style config with no options.
  writeFileSync(join(dir, "app/tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, paths: { "@shared/*": ["../shared/*"] } } }));
  writeFileSync(join(dir, "app/workers/tsconfig.json"), JSON.stringify({ files: [], references: [{ path: "../tsconfig.json" }] }));
  writeFileSync(join(dir, "shared/twice.ts"), "export function twice(n: number): number { return n * 2; }\n");
  writeFileSync(join(dir, "app/workers/math.worker.ts"), `import { twice } from "@shared/twice";\nself.onmessage = (e: MessageEvent<number>) => { postMessage(twice(e.data)); };\n`);
  // The page refuses (SC1042), so the build stops before the link.
  writeFileSync(join(dir, "app/main.ts"), `new Worker(new URL("./workers/math.worker.ts", import.meta.url));\nconst off = false;\nconsole.log(off && "x");\n`);
  const r = await compile(join(dir, "app/main.ts"), { outDir, outPath: join(outDir, "main"), outputKind: "exe", backend: "llvm", browser: true, conditions: ["wasmgc"], optimization: "dev" });
  const where = (r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${(d.loc?.file ?? "").slice(dir.length + 1)}`);
  expect(where).toEqual(["SC1042 app/main.ts"]);
}, 600_000);

test("a worker module in another package reads the declaration twins the page program reads", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-worker-realm-"));
  const outDir = join(dir, "out");
  mkdirSync(join(dir, "app"), { recursive: true });
  mkdirSync(join(dir, "lib"), { recursive: true });
  mkdirSync(outDir);
  writeFileSync(join(dir, "app/package.json"), JSON.stringify({ name: "app", type: "module" }));
  writeFileSync(join(dir, "app/tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true } }));
  // Another package's JavaScript with a declaration twin that declares a type the JavaScript has no value for. Under
  // the worker's own package (its realm) the twin would give way to the JavaScript and the type would be gone (SC0001);
  // the page program, in another package, reads the twin.
  writeFileSync(join(dir, "lib/package.json"), JSON.stringify({ name: "lib", type: "module" }));
  writeFileSync(join(dir, "lib/shape.js"), "export const unit = 1;\n");
  writeFileSync(join(dir, "lib/shape.d.ts"), "export interface Shape { n: number }\nexport declare const unit: number;\n");
  writeFileSync(join(dir, "lib/calc.worker.ts"), 'import type { Shape } from "./shape.js";\nconst s: Shape = { n: 2 };\npostMessage(s.n);\n');
  // The page refuses (SC1042), so the build stops before the link.
  writeFileSync(join(dir, "app/main.ts"), 'import type { Shape } from "../lib/shape.js";\nconst s: Shape = { n: 1 };\nnew Worker(new URL("../lib/calc.worker.ts", import.meta.url));\nconst off = false;\nconsole.log(off && "x", s.n);\n');
  const r = await compile(join(dir, "app/main.ts"), { outDir, outPath: join(outDir, "main"), outputKind: "exe", backend: "llvm", browser: true, conditions: ["wasmgc"], optimization: "dev" });
  const where = (r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${(d.loc?.file ?? "").slice(dir.length + 1)} ${d.code === "SC0001" ? d.message : ""}`.trim());
  expect(where).toEqual(["SC1042 app/main.ts"]);
}, 600_000);

test("with a worker piece refused, the page program is checked on the LLVM lane the executable builds on", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-worker-lane-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, allowJs: true } }));
  // A native page program compiles a .mjs beside its .d.mts twin (the twin gives way on the LLVM lane). Checked on
  // another lane, the page program read the twin and refused the call of what it declares (SC1090, a binding form with
  // no lowering), a refusal the executable's build does not have.
  writeFileSync(join(dir, "lib.mjs"), 'export function shout(on) {\n  console.log("lib", on);\n}\n');
  writeFileSync(join(dir, "lib.d.mts"), "export declare function shout(on: boolean): void;\n");
  writeFileSync(join(dir, "w.worker.ts"), 'const offw = false;\nconsole.log(offw && "w");\n');
  writeFileSync(join(dir, "main.ts"), 'import { shout } from "./lib.mjs";\nnew Worker(new URL("./w.worker.ts", import.meta.url));\nshout(true);\n');
  const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main"), outputKind: "exe", backend: "llvm", browser: true, conditions: ["wasmgc"], optimization: "dev" });
  const where = (r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${(d.loc?.file ?? "").slice(dir.length + 1)}`).sort();
  expect(where).toEqual(["SC1042 w.worker.ts"]);
}, 600_000);

test("module workers that don't compile as one program compile one piece each, and the build says why", async () => {
  const dir = mkdtempSync(join(tmpdir(), "page-worker-joint-note-"));
  const outDir = join(dir, "out");
  mkdirSync(outDir);
  // Each worker module declares the global `tag`, with types that disagree: alone, each compiles; as one program the
  // two declarations conflict (TS2403), so the workers compile one piece each. Before, nothing said so: the build only
  // came out larger and slower, as when a package only a later worker imports was left out of the joint program.
  // The two share no code, so the build is asked for one program (pageWorkersTogether).
  writeFileSync(join(dir, "a.worker.ts"), 'declare global { var tag: number }\nexport {};\nconsole.log("a");\n');
  writeFileSync(join(dir, "b.worker.ts"), 'declare global { var tag: string }\nexport {};\nconsole.log("b");\n');
  // The page refuses (SC1042), so the build stops before the link.
  writeFileSync(join(dir, "main.ts"), 'new Worker(new URL("./a.worker.ts", import.meta.url), { type: "module" });\nnew Worker(new URL("./b.worker.ts", import.meta.url), { type: "module" });\nconst off = false;\nconsole.log(off && "x");\n');
  const r = await compile(join(dir, "main.ts"), { outDir, outPath: join(outDir, "main"), outputKind: "exe", backend: "llvm", browser: true, conditions: ["wasmgc"], optimization: "dev", pageWorkersTogether: true });
  const where = (r.ok ? [] : r.diagnostics).map((d) => `${d.code} ${(d.loc?.file ?? "").slice(dir.length + 1)}`);
  expect(where).toEqual(["SC1042 main.ts"]);
  expect(r.notes ?? []).toEqual([expect.stringMatching(/^the module workers a\.worker\.ts, b\.worker\.ts compiled one piece each, so the modules they share compile once per worker: as one program they did not compile: SC0001 .*\btag\b.*\(b\.worker\.ts\)$/)]);
}, 600_000);
