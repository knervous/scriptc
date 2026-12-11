// Writes the esbuild helper corpus into ../cases: each program in sources/ as every esbuild in the workspace's store
// (node_modules/.pnpm/esbuild@*) emits it for the targets below, so the untyped-js run compiles esbuild's runtime helpers
// as bundles ship them (__decorateElement, __privateGet/Set/Add/Method, __publicField, __export, __toESM, __toCommonJS,
// __async, __require, __name, __spreadValues, __objRest, __using, a class held in an alias, a base held in a temporary).
// Outputs that two versions emit alike are written once. Run it again when the sources or the store's versions change.
// PENDING names the programs whose output the native build does not run as Node does yet: they are written only with
// --all (to work on them), so the suite holds what passes.
//
// usage: node tests/untyped-js/esbuild-helpers/gen.mjs [--all]
import { readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), store = join(here, "../../../node_modules/.pnpm"), cases = join(here, "../cases");
const versions = readdirSync(store).filter((d) => /^esbuild@\d/.test(d)).sort()
  .map((d) => createRequire(join(store, d, "node_modules/esbuild/package.json"))("esbuild"));
/** Each program, how it is built, and the targets it is built for. */
const PROGRAMS = [
  { name: "decorators", targets: ["es2022", "es2020"] },
  { name: "private-members", targets: ["es2020"] },
  { name: "class-fields", targets: ["es2020"] },
  { name: "async-lowered", targets: ["es2017", "es2016"] },
  { name: "class-alias", targets: ["es2020"], keepNames: true },
  { name: "static-super", targets: ["es2020"] },
  { name: "spread-rest", targets: ["es2017"] },
  { name: "using", targets: ["es2022"] },
  { name: "modules", entry: "modules/entry.js", targets: ["es2020"], bundle: true },
  { name: "modules-require", entry: "modules/entry.js", targets: ["es2020"], bundle: true,
    banner: "import { createRequire } from \"node:module\";\nconst require = createRequire(import.meta.url);" },
];
/** Not yet as Node runs them, by program or program@target: standard decorators (`__decorateElement`), a known gap for
 * 0.5.0 (docs/electron-native.md, "Standard decorators do not compile to native"): the decorated members would have to be
 * dispatched through the class's prototype object, as a function-local class's are. */
const PENDING = new Set(["decorators"]);
const all = process.argv.includes("--all");
for (const file of readdirSync(cases)) if (file.startsWith("esbuild-")) rmSync(join(cases, file));
let written = 0;
for (const program of PROGRAMS) for (const target of program.targets.filter((t) => all || !PENDING.has(program.name) && !PENDING.has(`${program.name}@${t}`))) {
  const outputs = new Map();
  for (const esbuild of versions) {
    const result = esbuild.buildSync({
      entryPoints: [join(here, "sources", program.entry ?? `${program.name}.js`)], bundle: program.bundle ?? false, write: false, format: "esm",
      platform: "node", target, keepNames: program.keepNames ?? false, charset: "utf8", logLevel: "error", ...(program.banner ? { banner: { js: program.banner } } : {}),
    });
    const code = result.outputFiles[0].text;
    outputs.set(code, [...(outputs.get(code) ?? []), esbuild.version]);
  }
  for (const [code, made] of outputs) {
    const file = `esbuild-${program.name}-${target}${outputs.size > 1 ? `-${made.join("-")}` : ""}.js`;
    writeFileSync(join(cases, file), `// @ts-nocheck\n// esbuild ${made.join(", ")} (format esm, platform node, target ${target}${program.keepNames ? ", keepNames" : ""}${program.bundle ? ", bundled" : ""}) from tests/untyped-js/esbuild-helpers/sources; written by gen.mjs.\n${code}`);
    written++;
  }
}
console.log(`${written} cases from esbuild ${versions.map((e) => e.version).join(", ")}`);
