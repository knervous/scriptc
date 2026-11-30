// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* The source text Function.prototype.toString answers for a compiled function (IrFunction.sourceText).
 *
 * A compiled function keeps no source text of its own, so only the functions a `.toString` read can name keep theirs:
 * `f.toString()` names f's declaration, and `x.p.toString()` names every function the program binds to the property
 * name `p` (a class method, an object literal's function member, a function assigned to `.p`). Any other compiled
 * function still refuses toString loudly. The text is Node's: the function's own source, from its first token (a
 * method's `async`, `get` or name; not `static`) to its end. */
import * as ts from "../ts7/adapter.js";
import type { Lowerer } from "./lowerer.js";

interface ToStringNames {
  /** Property names whose functions a `x.p.toString` read can reach. */
  names: Set<string>;
  /** Function declarations or expressions a `f.toString` read names directly. */
  nodes: Set<ts.Node>;
}

/** Per program, per compile scope (its entry and module order): a batched program (one TypeScript program for many
 * entries) holds other compiles' files, whose `.toString` reads must not decide this module's functions. */
const scans = new WeakMap<ts.Program, Map<string, ToStringNames>>();

function toStringNames(lowerer: Lowerer): ToStringNames {
  const files = [lowerer.entry, ...lowerer.moduleOrder.filter((sf) => sf !== lowerer.entry)];
  const key = files.map((sf) => sf.fileName).join("\n");
  let perScope = scans.get(lowerer.program);
  if (!perScope) scans.set(lowerer.program, perScope = new Map());
  const known = perScope.get(key);
  if (known) return known;
  const found: ToStringNames = { names: new Set(), nodes: new Set() };
  const visit = (node: ts.Node): undefined => {
    if (ts.isPropertyAccessExpression(node) && node.name.text === "toString") {
      let target: ts.Expression = node.expression;
      while (ts.isParenthesizedExpression(target)) target = target.expression;
      if (ts.isPropertyAccessExpression(target)) found.names.add(target.name.text);
      else if (ts.isIdentifier(target)) {
        const symbol = lowerer.checker.getSymbolAtLocation(target);
        for (const d of symbol ? lowerer.checker.declarationsOf(symbol) : []) {
          if (ts.isFunctionDeclaration(d)) found.nodes.add(d);
          else if (ts.isVariableDeclaration(d) && d.initializer !== undefined) {
            let init: ts.Expression = d.initializer;
            while (ts.isParenthesizedExpression(init)) init = init.expression;
            if (ts.isFunctionExpression(init) || ts.isArrowFunction(init)) found.nodes.add(init);
          }
        }
      }
    }
    return undefined;
  };
  for (const file of files) {
    if (file.isDeclarationFile || lowerer.isStdlibFile(file)) continue;
    ts.walkPreorder(file, visit);
  }
  perScope.set(key, found);
  return found;
}

/** The property name a function expression is bound to (`p: function`, `p() {}`, `x.p = function`), if any. */
function boundName(node: ts.Node): string | undefined {
  let at: ts.Node = node;
  while (at.parent !== undefined && ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const parent = at.parent;
  if (parent === undefined) return undefined;
  if ((ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) && parent.initializer === at &&
      (ts.isIdentifier(parent.name) || ts.isStringLiteral(parent.name))) return parent.name.text;
  if (ts.isBinaryExpression(parent) && parent.right === at && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(parent.left)) return parent.left.name.text;
  return undefined;
}

/** Node's Function.prototype.toString text of `node`: from its first token (skipping a method's `static`) to its end. */
function textOf(node: ts.Node): string {
  const sf = node.getSourceFile();
  let start = node.getStart();
  const isStatic = ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) ?? false);
  if (isStatic) {
    const text = sf.text;
    const at = text.indexOf("static", start);
    if (at >= 0) { start = at + "static".length; while (start < node.end && /\s/.test(text[start]!)) start++; }
  }
  return sf.text.slice(start, node.end);
}

/** The text a function (a declaration, expression, arrow or method) keeps for toString, or undefined when no
 * `.toString` read can name it. */
export function functionSourceText(lowerer: Lowerer, node: ts.Node): string | undefined {
  const scan = toStringNames(lowerer);
  if (scan.names.size === 0 && scan.nodes.size === 0) return undefined;
  if (scan.nodes.has(node)) return textOf(node);
  const name = (ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name !== undefined &&
    (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) ? node.name.text : boundName(node);
  return name !== undefined && scan.names.has(name) ? textOf(node) : undefined;
}
