/* The npm packages a window's script reaches. Electron loads such a script from a file, with no bundler and no loader that
 * could answer `import "pkg"`, so the generator compiles them into the layer's module. */
import { createRequire } from "node:module";
import type ts from "typescript5";
import { configPathsMap } from "../frontend/program.js";
import { pageProgramConfig, programModule } from "../frontend/page-worker-pieces.js";
import { isNodeModulesPath } from "../frontend/resolve.js";
import { pageModules } from "./page-styles.js";

const require = createRequire(import.meta.url);
const PACKAGE = /.*[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/;

/** The packages `script` and its modules import, with the packages those need. */
export function pagePackages(script: string): string[] {
  const { transpileModule, ScriptTarget, ModuleKind, JsxEmit } = require("typescript5") as typeof ts;
  const config = pageProgramConfig(script), paths = config ? configPathsMap(config) : null;
  const { modules } = pageModules([script], (from, spec) => (isNodeModulesPath(from) ? null : programModule(from, spec, paths)),
    (fileName, text) => transpileModule(text, { fileName, compilerOptions: { target: ScriptTarget.ESNext, module: ModuleKind.ESNext, jsx: JsxEmit.Preserve } }).outputText);
  const names = modules.map(({ file }) => PACKAGE.exec(file)?.[1]!.replace("\\", "/")).filter((name) => name !== undefined);
  return [...new Set(names)].sort();
}
