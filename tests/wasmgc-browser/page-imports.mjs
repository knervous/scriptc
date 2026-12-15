// What a web page loads from scriptw imports no Node built-in. A static import of `node:fs`, `path` or any other module
// Node builds in stops a page's module graph before anything runs (the page host never starts the program, and the
// gate's own runs, which load the host in Node, cannot see it). This walks the static imports and re-exports from
// every entry a page loads, through relative paths only, and names each import of a Node built-in with the chain that
// reaches it: entry -> ... -> module -> specifier.
//
//   node tests/wasmgc-browser/page-imports.mjs [--repo DIR]     exit 1 when one is found (DIR: another checkout's tree)
//
// The compiler builds with verbatimModuleSyntax, so every import but `import type` / `export type` stays in what tsc
// writes and loads its module, also one whose names are all marked `type`. A dynamic `import()` of a built-in is not
// counted: it runs only where it is called, as the host's Node paths call it; a dynamic import of a relative path is
// followed. A path into the compiler's dist/ is walked in its source (dist/x.js is src/x.ts).
import fs from "node:fs";
import { builtinModules, createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ownRepo = path.resolve(here, "../..");
const ts = createRequire(createRequire(path.join(ownRepo, "packages/compiler/package.json")).resolve("typescript5/package.json"))("./lib/typescript.js");

/** The entries a page loads, repository-relative, with what loads them. */
export const pageEntries = [
  ["npm/wasmgc/lib/host.mjs", "the package's `scriptw/host`: the loader for a built module, in a page or under Node"],
  ["packages/compiler/src/backend/wasmgc/host.ts", "the WasmGC page host (the demo site serves it as /host.js, bundled)"],
  ["packages/compiler/src/backend/wgsl/kernel-host.ts", "the WebGPU kernel host (`createKernelHost`)"],
  ["packages/compiler/src/backend/wasmgc/thread-worker.ts", "a page's module Worker for startWasmGcThreads"],
  ["packages/compiler/src/profile/linked-page.ts", "project-gen's page for an app of linked pieces (/scriptw/profile/linked-page.js)"],
  ["packages/compiler/src/electron/host-entry.ts", "the Electron host runtime (dist/electron/scriptw-host.{mjs,cjs,js})"],
  ["packages/intrinsics/int.ts", "scriptw/int's JavaScript (`default`), for a program run uncompiled"],
  ["packages/intrinsics/math.ts", "scriptw/math's JavaScript"],
  ["packages/intrinsics/layout.ts", "scriptw/layout's JavaScript"],
  ["packages/intrinsics/f16.ts", "scriptw/f16's TypeScript source"],
  ["packages/intrinsics/f16.engine.mjs", "scriptw/f16's JavaScript"],
  ["packages/intrinsics/atomics.ts", "scriptw/atomics's JavaScript"],
  ["packages/simd/simd.intrinsics.ts", "scriptw/simd's JavaScript"],
  ["packages/intrinsics/math3d.ts", "scriptw/math3d's JavaScript"],
  ["packages/intrinsics/kernel.ts", "scriptw/kernel's JavaScript"],
  ["packages/intrinsics/weak.ts", "scriptw/weak's TypeScript source"],
  ["packages/intrinsics/weak.engine.mjs", "scriptw/weak's JavaScript"],
];

const builtins = new Set(builtinModules.flatMap((m) => [m, m.split("/")[0]]));
/** A specifier that names a module Node builds in: `node:x`, or a bare `fs`, `fs/promises`, `path`... */
export const isNodeBuiltin = (spec) => spec.startsWith("node:") || builtins.has(spec) || builtins.has(spec.split("/")[0]);

/** The specifiers a file loads: [specifier, kind] for static imports, re-exports and literal dynamic imports. */
export function importsOf(file, text) {
  const kind = /\.(c|m)?tsx?$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const out = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.importClause?.isTypeOnly) out.push([node.moduleSpecifier.text, "static"]);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      if (!node.isTypeOnly) out.push([node.moduleSpecifier.text, "static"]);
    } else if (ts.isImportEqualsDeclaration(node) && !node.isTypeOnly && ts.isExternalModuleReference(node.moduleReference)
      && ts.isStringLiteral(node.moduleReference.expression)) {
      out.push([node.moduleReference.expression.text, "static"]);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0]
      && ts.isStringLiteralLike(node.arguments[0])) {
      out.push([node.arguments[0].text, "dynamic"]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** The file a relative specifier names: dist/x.js as src/x.ts, x.js as x.ts where only the source exists. The published
 * package carries the compiler beside lib/ (npm/wasmgc/packages/compiler); the repository has it at packages/compiler. */
function resolveRelative(repo, from, spec) {
  let target = path.resolve(path.dirname(from), spec);
  const staged = path.join(repo, "npm/wasmgc/packages") + path.sep;
  if (target.startsWith(staged)) target = path.join(repo, "packages", target.slice(staged.length));
  const dist = path.join(repo, "packages/compiler/dist") + path.sep;
  if (target.startsWith(dist)) target = path.join(repo, "packages/compiler/src", target.slice(dist.length));
  const tries = [target, target.replace(/\.(m|c)?js$/, ".$1ts"), target.replace(/\.js$/, ".tsx"), `${target}.ts`,
    path.join(target, "index.ts")];
  return tries.find((f) => fs.existsSync(f) && fs.statSync(f).isFile()) ?? null;
}

/** Walks from each entry; answers the modules reached and every Node built-in a static import names, with its chain. */
export function walkPageImports(repo = ownRepo, entries = pageEntries.map(([e]) => e)) {
  const rel = (f) => path.relative(repo, f).split(path.sep).join("/");
  const parent = new Map();
  const problems = [], unresolved = [];
  const queue = [];
  for (const e of entries) {
    const file = path.join(repo, e);
    if (!fs.existsSync(file)) { unresolved.push(`${e} (an entry) is missing`); continue; }
    if (!parent.has(file)) { parent.set(file, null); queue.push(file); }
  }
  const chain = (file) => { const out = []; for (let f = file; f; f = parent.get(f)) out.unshift(rel(f)); return out; };
  while (queue.length) {
    const file = queue.shift();
    for (const [spec, kind] of importsOf(file, fs.readFileSync(file, "utf8"))) {
      if (isNodeBuiltin(spec)) {
        if (kind === "static") problems.push({ chain: chain(file), specifier: spec, text: `${chain(file).join(" -> ")} -> ${spec}` });
        continue;
      }
      if (!spec.startsWith(".")) continue;
      const target = resolveRelative(repo, file, spec);
      if (!target) { unresolved.push(`${rel(file)} imports ${spec}, which is no file`); continue; }
      if (!parent.has(target)) { parent.set(target, file); queue.push(target); }
    }
  }
  return { modules: parent.size, problems, unresolved };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--repo");
  const repo = at > 0 ? path.resolve(process.argv[at + 1]) : ownRepo;
  const { modules, problems, unresolved } = walkPageImports(repo);
  for (const u of unresolved) console.log(`unresolved: ${u}`);
  for (const p of problems) console.log(`Node built-in in a page's imports: ${p.text}`);
  console.log(`page-imports: ${pageEntries.length} entries, ${modules} modules, ${problems.length} Node built-in import(s)`);
  process.exit(problems.length || unresolved.length ? 1 : 0);
}
