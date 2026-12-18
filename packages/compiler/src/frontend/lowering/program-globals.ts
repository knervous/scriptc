import * as ts from "../ts7/adapter.js";
import type { IrExpr, IrGlobal, IrStmt } from "../../ir/ir.js";
import { browserTarget } from "../browser-target.js";
import { locOf } from "../program.js";
import type { Lowerer } from "./lowerer.js";
import type { FileParts } from "./lower-modules.js";
import { stdlibGlobalNameOf } from "./surfaces.js";

/* Global variables a program makes itself:
 *
 *   declare global { var document: Page }
 *   globalThis.document = new Page();
 *
 * Each is one slot of the program that starts as undefined, whatever its
 * declared type says. `typeof document` and comparisons with undefined see
 * that; another read of an unset one throws a TypeError (Node: a
 * ReferenceError), or is undefined where the type has that. On the browser target globalThis is the page's, so there
 * the name stays a property of the page. A declared global that no file
 * assigns is the host's, and keeps its own lowering. */

export function collectProgramGlobals(lowerer: Lowerer, parts: readonly FileParts[]): void {
  // Pieces compiled apart would each have a slot of their own.
  if (browserTarget() || lowerer.objectUnit) return;
  const assigned = (name: string): boolean => {
    const write = new RegExp(`\\bglobalThis\\s*\\.\\s*${name.replace(/\$/g, "\\$")}\\s*(\\?\\?=|\\|\\|=|=(?![=>]))`);
    return parts.some((part) => ts.sourceTextMatches(part.sf, write));
  };
  for (const { sf } of parts) {
    if (!ts.sourceTextIncludes(sf, "declare global")) continue;
    for (const augmentation of sf.statements.nodes) {
      if (!ts.isModuleDeclaration(augmentation) || !ts.isIdentifier(augmentation.name) || augmentation.name.text !== "global" || !augmentation.body || !ts.isModuleBlock(augmentation.body)) continue;
      for (const statement of augmentation.body.statements.nodes) {
        if (!ts.isVariableStatement(statement) || (statement.declarationList.flags & ts.NodeFlags.BlockScoped) !== 0) continue;
        for (const { name } of statement.declarationList.declarations.nodes) {
          const symbol = ts.isIdentifier(name) ? lowerer.checker.getSymbolAtLocation(name) : undefined;
          if (!ts.isIdentifier(name) || !symbol || lowerer.globalsBySymbol.has(symbol) || lowerer.isStdlibSymbol(symbol) || !assigned(name.text)) continue;
          const declared = lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(symbol));
          if (!declared || declared.kind === "void") continue;
          const type = declared.kind === "dyn" ? declared : declared.kind === "union" ? lowerer.withUndefinedArmOf(declared) : lowerer.withUndefinedArm(declared);
          if (!type) continue;
          const slot: IrGlobal = { id: `%g.%global.${name.text}`, name: name.text, type, mutable: true };
          lowerer.globalsBySymbol.set(symbol, slot);
          lowerer.globalsList.push(slot);
          // The entry module stores its variables' undefined before its imports run.
          const inits = lowerer.varGlobalEntryInits.get(lowerer.entry) ?? [];
          inits.push(slot);
          lowerer.varGlobalEntryInits.set(lowerer.entry, inits);
        }
      }
    }
  }
}

function programGlobalOf(lowerer: Lowerer, access: ts.PropertyAccessExpression): IrGlobal | null {
  if (browserTarget() || stdlibGlobalNameOf(lowerer, access.expression) !== "globalThis") return null;
  const symbol = lowerer.checker.getSymbolAtLocation(access.name), slot = symbol && lowerer.globalsBySymbol.get(symbol);
  return slot?.id.startsWith("%g.%global.") ? slot : null;
}

/** `globalThis.name` as a value. `raw`: a presence test, which sees undefined. */
export function lowerProgramGlobalRead(lowerer: Lowerer, access: ts.PropertyAccessExpression, raw: boolean): IrExpr | null {
  const slot = programGlobalOf(lowerer, access);
  if (!slot) return null;
  const loc = locOf(access), value: IrExpr = { kind: "varRef", localId: slot.id, type: slot.type, loc }, declared = raw ? null : lowerer.mapTypeOf(lowerer.typeOf(access));
  const helper = declared && declared.kind !== "union" && slot.type.kind === "union" ? lowerer.narrowedArmHelper(slot.type.unionId, declared, loc) : null;
  return helper && declared ? { kind: "call", callee: helper, args: [value], type: declared, loc } : value;
}

/** `globalThis.name = value`. */
export function lowerProgramGlobalWrite(lowerer: Lowerer, target: ts.PropertyAccessExpression, value: ts.Expression): IrStmt | null {
  const slot = programGlobalOf(lowerer, target);
  return slot && { kind: "assign", localId: slot.id, value: lowerer.lowerExprExpecting(value, slot.type), loc: locOf(target) };
}
