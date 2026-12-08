// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { BROWSER_IMPORT_META, browserTarget, llvmLaneTarget, sourceSitePath } from "../browser-target.js";
import { JSVAL, UNDEFINED_T, type SrcLoc } from "../../ir/ir.js";
import { dirname } from "node:path";
import * as posix from "node:path/posix";
import { fileURLToPath, pathToFileURL } from "node:url";
import { statSync } from "node:fs";
import { recordProgramAsset } from "../program-assets.js";
import { BOOL, STRING, type IrExpr } from "../../ir/ir.js";
import { wasiGuestPath } from "../../wasi-paths.js";
import { locOf } from "../program.js";
import * as ts from "../ts7/adapter.js";
import { dynUndefinedExpr, type Lowerer } from "./lowerer.js";

export function isImportMeta(expr: ts.Expression): boolean {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  return ts.isMetaProperty(expr) && expr.keywordToken === ts.SyntaxKind.ImportKeyword && expr.name.text === "meta";
}

/** File-backed metadata is fixed by the compiled module graph. Reads share
 * one implementation across dot access, folded keys and selected bindings. */
export function importMetaField(lowerer: Lowerer, node: ts.Node, name: string): IrExpr {
  const sf = node.getSourceFile();
  const fileName = lowerer.targetPlatform === "wasi"
    ? wasiGuestPath(sf.fileName) ?? sf.fileName.replace(/\\/g, "/")
    : sf.fileName;
  const loc = locOf(node);
  // Browser target: import.meta is the host's island object ({ env, url, hot }),
  // supplied by instantiateWasmGc -- what Vite would inline or wire up.
  if (browserTarget()) {
    // A compiled module has no HMR: import.meta.hot is undefined, in its declared type.
    if (name === "hot") {
      const declared = lowerer.mapTypeOf(lowerer.typeOf(node as ts.Expression));
      if (declared) return lowerer.coerceInto(node, { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }, declared);
    }
    // A native page program has no page origin: its module's URL is the module's file, as a native program's is.
    // The host finds a worker module from it (`new Worker(new URL("./w.ts", import.meta.url))`, by its file name), so
    // the file goes through the source path map (sourcePathPrefixMap), as its stack frames do: a remapped build carries
    // no build machine's paths.
    if (name === "url" && llvmLaneTarget()) {
      recordWasmUrl(node, fileName);
      return { kind: "strLit", value: pathToFileURL(sourceSitePath(fileName), { windows: lowerer.targetPlatform === "win32" }).href, type: STRING, loc };
    }
    // The same file as Node gives it (the app code of a native page program is Node's: an Electron main process).
    if ((name === "filename" || name === "dirname") && llvmLaneTarget()) {
      const path = sourceSitePath(fileName);
      return { kind: "strLit", value: name === "filename" ? path : dirname(path), type: STRING, loc };
    }
    return { kind: "jsOp", op: "getProp", name, args: [browserImportMeta(loc)], type: JSVAL, loc };
  }
  switch (name) {
    case "env": return dynUndefinedExpr(loc);
    case "url": return { kind: "strLit", value: pathToFileURL(fileName, { windows: lowerer.targetPlatform === "win32" }).href, type: STRING, loc };
    case "filename": return { kind: "strLit", value: fileName, type: STRING, loc };
    case "dirname": return { kind: "strLit", value: lowerer.targetPlatform === "wasi" ? posix.dirname(fileName) : dirname(fileName), type: STRING, loc };
    case "main": return { kind: "boolLit", value: sf === lowerer.entry, type: BOOL, loc };
    default: lowerer.unsupported("SC1090", node, `'import.meta.${name}' (only url, filename, dirname, and main are supported in static ESM)`);
  }
}

/** `new URL("./x.wasm", import.meta.url)` names a WebAssembly module the program reaches (fetched or read), which ships
 * beside the executable at its mapped URL (program-assets.ts). Other files a `new URL` names are not recorded: a module
 * there is a worker piece, and a page's other files ship with the page. */
function recordWasmUrl(node: ts.Node, fileName: string): void {
  const call = node.parent;
  if (call === undefined || !ts.isNewExpression(call) || call.arguments?.length !== 2 || call.arguments[1] !== node) return;
  if (!ts.isIdentifier(call.expression) || call.expression.text !== "URL") return;
  const spec = call.arguments[0]!;
  if (!ts.isStringLiteral(spec) && !ts.isNoSubstitutionTemplateLiteral(spec)) return;
  let file: string;
  try {
    const url = new URL(spec.text, pathToFileURL(fileName));
    if (url.protocol !== "file:" || url.search !== "" || url.hash !== "") return;
    file = fileURLToPath(url);
  } catch {
    return;
  }
  if (!file.endsWith(".wasm")) return;
  try {
    if (statSync(file).isFile()) recordProgramAsset(file);
  } catch { /* a module that is not there is the program's own failure at run time */ }
}

/** Materialize only the selected data fields. Rest bindings would expose
 * the resolve callable and the mutable metadata object, so remain fenced. */
export function importMetaBindingSource(lowerer: Lowerer, pattern: ts.BindingName, initializer: ts.Expression): IrExpr | null {
  if (!isImportMeta(initializer) || !ts.isObjectBindingPattern(pattern)) return null;
  const fields: { name: string; value: IrExpr }[] = [];
  for (const el of pattern.elements) {
    if (el.dotDotDotToken) lowerer.unsupported("SC1031", el, "rest bindings from import.meta (the metadata object has no static value representation)");
    const key = el.propertyName ?? el.name;
    const name = ts.isIdentifier(key) || ts.isStringLiteralLike(key) || ts.isNumericLiteral(key) ? key.text
      : ts.isComputedPropertyName(key) ? lowerer.foldedStringKeyOf(key.expression) : null;
    if (name === null) lowerer.unsupported("SC1031", el, "import.meta bindings with runtime computed keys");
    if (!fields.some(field => field.name === name)) fields.push({ name, value: importMetaField(lowerer, el, name) });
  }
  const canonical = fields.map(field => ({ name: field.name, type: field.value.type })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const shapeId = lowerer.shapes.intern(canonical, false, undefined, fields.map(field => field.name));
  return { kind: "recordLit", fields, type: { kind: "record", shapeId }, loc: locOf(initializer) };
}

/** Browser target: `import.meta` itself, the host's island object. */
export function browserImportMeta(loc: SrcLoc): IrExpr {
  return { kind: "jsOp", op: "globalGet", name: BROWSER_IMPORT_META, args: [], type: JSVAL, loc };
}
