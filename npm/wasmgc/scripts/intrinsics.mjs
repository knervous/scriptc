// The intrinsic libraries (docs/intrinsics.md) as the package ships them, under intrinsics/ beside its subpath exports
// (scriptw/int, scriptw/math, ...): assemble.mjs stages them into the package, and test/cli-default.test.mjs into an
// installed copy that the command line's default build reads from a source checkout.
//
// Each library ships three ways: the TypeScript source under the `wasmgc` condition, which scriptw adds for every
// build so the compiler reads the source (and recognises the library by its pragma); plain JavaScript (`default`) for
// Node and browsers running the program uncompiled; and declarations (`types`). Two libraries' JavaScript entries are
// files of their own: f16.engine.mjs uses the engine's binary16 conversion where it has one, weak.engine.mjs its
// WeakRef and FinalizationRegistry.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

/** Each library's subpath name and its source in the repository. */
export const INTRINSIC_SOURCES = {
  int: "packages/intrinsics/int.ts", math: "packages/intrinsics/math.ts", layout: "packages/intrinsics/layout.ts",
  f16: "packages/intrinsics/f16.ts", atomics: "packages/intrinsics/atomics.ts", simd: "packages/simd/simd.intrinsics.ts",
  math3d: "packages/intrinsics/math3d.ts", kernel: "packages/intrinsics/kernel.ts", weak: "packages/intrinsics/weak.ts",
};

// Relative imports between the libraries name the .ts sources; the JavaScript and the declarations name theirs.
const relink = (text, ext) => text.replace(/(from\s+["']\.\/[a-z0-9-]+)\.ts(["'])/g, `$1${ext}$2`);

/** Writes the libraries into `dir`: each one's .ts source, .mjs JavaScript and .d.ts declarations, and the two engine
 * entries. Answers the declaration emit's errors as text (none: an empty list). */
export function stageIntrinsics(dir) {
  const fromCompiler = createRequire(path.join(repo, "packages/compiler/package.json"));
  const ts5 = createRequire(fromCompiler.resolve("typescript5/package.json"))("./lib/typescript.js");
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, rel] of Object.entries(INTRINSIC_SOURCES)) {
    // In the repository the SIMD library sits in its own directory; staged, every library is a sibling.
    const source = fs.readFileSync(path.join(repo, rel), "utf8").replaceAll('"../simd/simd.intrinsics.ts"', '"./simd.ts"');
    fs.writeFileSync(path.join(dir, `${name}.ts`), source);
    const js = ts5.transpileModule(source, { compilerOptions: { module: ts5.ModuleKind.ESNext, target: ts5.ScriptTarget.ES2022, verbatimModuleSyntax: false }, fileName: `${name}.ts` }).outputText;
    fs.writeFileSync(path.join(dir, `${name}.mjs`), relink(js, ".mjs"));
  }
  for (const name of ["f16.engine.mjs", "weak.engine.mjs"])
    fs.writeFileSync(path.join(dir, name), relink(fs.readFileSync(path.join(repo, "packages/intrinsics", name), "utf8"), ".mjs"));
  const files = Object.keys(INTRINSIC_SOURCES).map((name) => path.join(dir, `${name}.ts`));
  const program = ts5.createProgram(files, {
    declaration: true, emitDeclarationOnly: true, allowImportingTsExtensions: true, strict: true, skipLibCheck: true,
    target: ts5.ScriptTarget.ES2022, module: ts5.ModuleKind.ESNext, moduleResolution: ts5.ModuleResolutionKind.Bundler, lib: ["lib.es2024.d.ts"],
  });
  const emitted = program.emit(undefined, (file, text) => fs.writeFileSync(file, relink(text, ".js")));
  return ts5.getPreEmitDiagnostics(program).concat(emitted.diagnostics).map((d) => ts5.flattenDiagnosticMessageText(d.messageText, "\n"));
}
