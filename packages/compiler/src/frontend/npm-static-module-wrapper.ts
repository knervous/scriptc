/* CommonJS package files whose exports cannot be read from their text: a universal module (`typeof module === "object" &&
 * module.exports ? module.exports = factory() : root.lib = factory()`), or one that holds `module` or `exports` as a value
 * (lodash's `freeModule`). A browser build runs such a file as Node does, inside a function with its own `module` and
 * `exports`, and exports what is left in `module.exports`:
 *
 *   module.exports = (function () { var module = { exports: {} }; (function (module, exports) { ...the file...
 *   }).call(module.exports, module, module.exports); return module.exports; })();
 *
 * The opening is on the file's first line, so line numbers hold. The file's unconditional top-level requires move in front
 * of it, where the compiler loads modules, and each call becomes the loaded module's name, at the same length. A require
 * inside a function or a branch stays where it is. `module` has `exports` only: no id, filename, parent or require. */
import * as ts from "./ts7/syntax.js";

const namesOf = (fn: ts.Node): string[] => {
  const params = ts.isSignatureDeclaration(fn) ? fn.parameters.nodes : [];
  return params.flatMap((p) => (ts.isIdentifier(p.name) ? [p.name.text] : []));
};
const isFunction = (node: ts.Node): boolean => ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node) || ts.isConstructorDeclaration(node);

export function applyNpmStaticModuleWrapper(sourceFile: ts.SourceFile, source: string): string | null {
  let moduleValue = false, exportsValue = false, innerWrites = 0, outerWrites = 0, ownNames = false;
  const requires: { start: number; end: number; spec: string }[] = [];
  // `at`: how deep in functions; `branch`: inside a statement or operator that may not run it; `hidden`: names a function shadows.
  const walk = (node: ts.Node, parent: ts.Node | null, at: number, branch: boolean, hidden: ReadonlySet<string>): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isExportAssignment(node)) ownNames = true;
    if (ts.isIdentifier(node) && (node.text === "module" || node.text === "exports") && !hidden.has(node.text) && parent !== null) {
      const property = (ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isPropertyAssignment(parent) && parent.name === node) ||
        ts.isMethodDeclaration(parent) || ts.isGetAccessorDeclaration(parent) || ts.isSetAccessorDeclaration(parent) || ts.isPropertyDeclaration(parent) ||
        (ts.isBindingElement(parent) && parent.propertyName === node) || ts.isLabeledStatement(parent) || ts.isBreakStatement(parent) || ts.isContinueStatement(parent);
      if ((ts.isVariableDeclaration(parent) && parent.name === node) || ts.isFunctionDeclaration(parent) || ts.isClassDeclaration(parent) || (ts.isBindingElement(parent) && parent.name === node)) ownNames = true;
      else if (!property && !ts.isTypeOfExpression(parent)) {
        const member = ts.isPropertyAccessExpression(parent) && parent.expression === node;
        if (node.text === "module" && !(member && parent.name.text === "exports")) moduleValue = true;
        // `factory(exports)`; not Object.defineProperty(exports, ...) or a compiler's __export helper.
        if (node.text === "exports" && ts.isCallExpression(parent) && parent.arguments.nodes.includes(node as ts.Expression) &&
          !/^(Object\s*\.\s*define|_*(tslib_?\d*\.)?_*export)/.test(source.slice(parent.expression.getStart(sourceFile), parent.expression.end))) exportsValue = true;
      }
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && !hidden.has("module") && !hidden.has("exports")) {
      const left = source.slice(node.left.getStart(sourceFile), node.left.end);
      if (/^(module\s*\.\s*exports|exports\s*[.[])/.test(left)) { if (at === 0) outerWrites++; else innerWrites++; }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "require" && node.arguments.nodes.length === 1 && ts.isStringLiteral(node.arguments.nodes[0]!) && at === 0 && !branch)
      requires.push({ start: node.getStart(sourceFile), end: node.end, spec: node.arguments.nodes[0].text });
    const inner = isFunction(node) ? new Set([...hidden, ...namesOf(node)]) : hidden;
    const conditional = branch || ts.isIfStatement(node) || ts.isConditionalExpression(node) || ts.isTryStatement(node) || ts.isSwitchStatement(node) || ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node) ||
      (ts.isBinaryExpression(node) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind));
    ts.forEachChild(node, (child) => walk(child, node, at + (inner === hidden ? 0 : 1), conditional, inner));
  };
  walk(sourceFile, null, 0, false, new Set());
  if (ownNames || !(moduleValue || (outerWrites === 0 && (innerWrites > 0 || exportsValue)))) return null;

  const loaded = new Map<string, string>();
  let text = source;
  for (const call of requires.reverse()) {
    let name = loaded.get(call.spec);
    if (name === undefined) loaded.set(call.spec, name = `$r${loaded.size}`);
    text = text.slice(0, call.start) + name.padEnd(call.end - call.start) + text.slice(call.end);
  }
  const specs = [...loaded].reverse();
  return `${specs.map(([spec, name]) => `const ${name} = require(${JSON.stringify(spec)}); `).join("")}module.exports = (function () { var module = { exports: {} }; (function (module, exports) {${text}\n}).call(module.exports, module, module.exports); return module.exports; })();\n`;
}
