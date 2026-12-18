// The Node module format of the entry file, which decides the event loop's first checkpoint (IrModule.commonJsEntry).
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as ts from "../ts7/adapter.js";

/** The nearest package.json's "type" ("module", "commonjs") from `dir` up, or null when none says. */
function packageType(dir: string): string | null {
  for (let at = dir; ; ) {
    const file = join(at, "package.json");
    if (existsSync(file)) {
      try {
        const type = (JSON.parse(readFileSync(file, "utf8")) as { type?: unknown }).type;
        return typeof type === "string" ? type : null;
      } catch {
        return null;
      }
    }
    const up = dirname(at);
    if (up === at) return null;
    at = up;
  }
}

/** ES-module syntax Node's detection recognizes: import/export declarations, import.meta, a top-level await. */
function hasModuleSyntax(sf: ts.SourceFile): boolean {
  for (const st of sf.statements.nodes) {
    if (ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) return true;
    if (ts.isExportAssignment(st) && !st.isExportEquals) return true;
    const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) : undefined;
    if (mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) return true;
  }
  return /\bimport\s*\.\s*meta\b/.test(sf.text) || hasTopLevelAwait(sf);
}

function hasTopLevelAwait(sf: ts.SourceFile): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (ts.isFunctionLike(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node)) return;
    if (ts.isAwaitExpression(node) || (ts.isForOfStatement(node) && node.awaitModifier !== undefined)) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return found;
}

/** Whether Node runs this entry file as CommonJS: by its extension, else the nearest package.json's "type", else by
 * syntax detection (no ES-module syntax). */
export function entryIsCommonJs(sf: ts.SourceFile): boolean {
  const name = sf.fileName;
  if (/\.c[jt]s$/.test(name)) return true;
  if (/\.m[jt]s$/.test(name)) return false;
  const type = packageType(dirname(name));
  if (type === "module") return false;
  if (type === "commonjs") return true;
  return !hasModuleSyntax(sf);
}
