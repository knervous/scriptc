/* Numbers the checker infers from untyped arithmetic (every mode; SCRIPTC_JS_SPECULATIVE_TYPES=1 has its own, stricter
 * rule in js-speculative-types.ts).
 *
 * TypeScript gives `a * b` the type number when `a` and `b` are untyped (any), and so `a * b - c * d`, a binding
 * initialized with it, a function returning it, the object property or class field it is stored in. JavaScript gives
 * a BigInt when both operands are BigInts. A JavaScript slot whose type the checker inferred as number from such
 * arithmetic must keep the value as it is (a dyn slot), not check it as a number.
 *
 * Each expression of number type is one of:
 *
 *   trusted  surely a number when it has a value: a literal, a TypeScript or JSDoc-typed declaration (a JSDoc-typed
 *            parameter only while no call passes it a maybe), unary +, `>>>`, Math.* and the other global numeric
 *            functions, and arithmetic with a trusted operand (mixing a BigInt with a number throws)
 *   maybe    a BigInt can arrive: `-` `*` `/` `%` `**` and the bitwise and shift operators (and their compound forms,
 *            unary `-` and `~`) none of whose operands is trusted, `+` of two such, a conditional or logical with such
 *            a branch, and a JavaScript binding, parameter (JSDoc-typed or not), object literal property, `this.x` field
 *            or function return one of whose values is such
 *
 * An expression whose checker type is not a number type is neither (an untyped operand). The proof follows a binding
 * to its writes in its file, a parameter to the arguments of the calls the checker resolves to its function, a property
 * to the declarations the checker merged into it, and a call to the returns of the JavaScript function it resolves to;
 * a cycle assumes trusted (the least fixpoint). */
import * as ts from "../ts7/adapter.js";
import { isJsSourceFile } from "../program.js";
import type { IrType } from "../../ir/ir.js";
import { documentedParameterDoubted } from "./js-untyped-results.js";

/** Whether a slot of this type holds numbers unboxed (an f64, or a union with an f64 arm). */
export function hasNumberArm(t: IrType, arms: (unionId: string) => readonly IrType[] | undefined): boolean {
  return t.kind === "f64" || t.kind === "union" && (arms(t.unionId)?.some((a) => a.kind === "f64") ?? false);
}

type State = "trusted" | "maybe" | "other";

const NUMERIC_BINARY = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken, ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.AsteriskAsteriskToken, ts.SyntaxKind.AmpersandToken, ts.SyntaxKind.BarToken, ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken, ts.SyntaxKind.GreaterThanGreaterThanToken,
]);
const COMPOUND_TO_BINARY = new Map<ts.SyntaxKind, ts.SyntaxKind>([
  [ts.SyntaxKind.PlusEqualsToken, ts.SyntaxKind.PlusToken], [ts.SyntaxKind.MinusEqualsToken, ts.SyntaxKind.MinusToken],
  [ts.SyntaxKind.AsteriskEqualsToken, ts.SyntaxKind.AsteriskToken], [ts.SyntaxKind.SlashEqualsToken, ts.SyntaxKind.SlashToken],
  [ts.SyntaxKind.PercentEqualsToken, ts.SyntaxKind.PercentToken], [ts.SyntaxKind.AsteriskAsteriskEqualsToken, ts.SyntaxKind.AsteriskAsteriskToken],
  [ts.SyntaxKind.AmpersandEqualsToken, ts.SyntaxKind.AmpersandToken], [ts.SyntaxKind.BarEqualsToken, ts.SyntaxKind.BarToken],
  [ts.SyntaxKind.CaretEqualsToken, ts.SyntaxKind.CaretToken], [ts.SyntaxKind.LessThanLessThanEqualsToken, ts.SyntaxKind.LessThanLessThanToken],
  [ts.SyntaxKind.GreaterThanGreaterThanEqualsToken, ts.SyntaxKind.GreaterThanGreaterThanToken],
  [ts.SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken, ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken],
]);

const skip = (e: ts.Expression): ts.Expression => { while (ts.isParenthesizedExpression(e)) e = e.expression; return e; };

/** Whether a JavaScript declaration carries a JSDoc type of its own (a contract the default mode trusts). */
const jsDocTyped = (node: ts.Node, tag: RegExp): boolean => {
  const sf = node.getSourceFile();
  return tag.test(sf.text.slice(node.pos, node.getStart()));
};

/** SCRIPTC_JS_NUMBER_TAINT_LOG=1: each slot the proof answers "maybe" for, once (to see what it widens). */
const LOG = typeof process !== "undefined" && process.env?.["SCRIPTC_JS_NUMBER_TAINT_LOG"] === "1";
/** SCRIPTC_JS_NO_NUMBER_TAINT=1: the proof answers "trusted" everywhere (to measure what it costs). */
const OFF = typeof process !== "undefined" && process.env?.["SCRIPTC_JS_NO_NUMBER_TAINT"] === "1";
const COMPARISONS = new Set<ts.SyntaxKind>([ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken]);
const BUILT_IN: readonly object[] = [Map.prototype, Set.prototype, Array.prototype, String.prototype, Number.prototype, Function.prototype, Promise.prototype, RegExp.prototype, Date.prototype, Float32Array.prototype, DataView.prototype];
const logged = new Set<ts.Node>();
const note = (what: string, node: ts.Node, out: boolean): boolean => {
  if (LOG && out && !logged.has(node)) {
    logged.add(node);
    const sf = node.getSourceFile(), { line } = sf.getLineAndCharacterOfPosition(node.getStart());
    console.error(`number-taint ${what} ${sf.fileName}:${line + 1} ${node.getText().slice(0, 80).replace(/\s+/g, " ")}`);
  }
  return out;
};

export class NumberTaint {
  private readonly memo = new Map<unknown, boolean>();
  private readonly inProgress = new Set<unknown>();
  private assumed = 0;
  private readonly writes = new WeakMap<ts.SourceFile, Map<ts.Symbol, ts.Expression[]>>();

  constructor(private readonly checker: ts.TypeChecker) {}

  /** Whether a BigInt can arrive where the checker says `e` is a number. */
  maybe(e: ts.Expression): boolean {
    return !OFF && note("value", e, this.state(e) === "maybe");
  }

  /** Whether a JavaScript function without a return annotation (TypeScript or JSDoc) returns such a value. */
  returnsMaybe(decl: ts.SignatureDeclaration): boolean {
    if (OFF) return false;
    if (!isJsSourceFile(decl.getSourceFile()) || decl.type || jsDocTyped(decl, /@returns?\b/)) return false;
    return note("return", decl, this.cached(decl, () => this.returns(decl)));
  }

  /** Whether a JavaScript variable (its initializer and every write in its file) can hold such a value. */
  bindingMaybe(name: ts.Identifier): boolean {
    if (OFF) return false;
    const sym = this.checker.getSymbolAtLocation(name);
    return note("binding", name, !!sym && this.cached(sym, () => this.binding(sym)));
  }

  /** Whether `e` is an array some element of which can be such a value (an array literal's element, an element write
   * `a[i] = v` to a JavaScript variable holding it, an array a function returns or a property holds). */
  elementsMaybe(e0: ts.Expression): boolean {
    if (OFF) return false;
    const e = skip(e0);
    if (ts.isArrayLiteralExpression(e))
      return e.elements.nodes.some((x) => ts.isSpreadElement(x) ? this.elementsMaybe(x.expression) : !ts.isOmittedExpression(x) && this.state(x) === "maybe");
    if (ts.isConditionalExpression(e)) return this.elementsMaybe(e.whenTrue) || this.elementsMaybe(e.whenFalse);
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.CommaToken || op === ts.SyntaxKind.EqualsToken) return this.elementsMaybe(e.right);
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken)
        return this.elementsMaybe(e.left) || this.elementsMaybe(e.right);
      return false;
    }
    if (ts.isIdentifier(e)) {
      const sym = this.checker.getSymbolAtLocation(e);
      return !!sym && this.cached(this.keyOf(sym), () => this.bindingElements(sym));
    }
    if (ts.isPropertyAccessExpression(e)) {
      const sym = this.checker.getSymbolAtLocation(e.name);
      return !!sym && this.cached(this.keyOf(sym), () => this.propertyValues(sym).some((v) => this.elementsMaybe(v)));
    }
    if (ts.isCallExpression(e)) {
      const sig = this.checker.getResolvedSignature(e);
      const decl = sig ? this.checker.signatureDeclaration(sig) : undefined;
      if (!decl || !ts.isFunctionLike(decl) || !isJsSourceFile(decl.getSourceFile())) return false;
      return this.cached(this.keyOf(decl), () => this.returnValues(decl).some((v) => this.elementsMaybe(v)));
    }
    return false;
  }
  private readonly keys = new Map<unknown, object>();
  /** A memo key for the element question about `x` (distinct from the value question about it). */
  private keyOf(x: unknown): object { let k = this.keys.get(x); if (!k) this.keys.set(x, k = {}); return k; }

  /** Whether a JavaScript function's parameter (one the checker types as a number, by JSDoc or otherwise) is passed such
   * a value by some JavaScript call that resolves to the function. Needs the program (setProgram); false without it. */
  paramMaybe(param: ts.ParameterDeclaration): boolean {
    if (!OFF && documentedParameterDoubted(this.checker, param)) return note("parameter of another kind", param, true);
    if (OFF || !ts.isIdentifier(param.name) || (this.checker.getTypeAtLocation(param).flags & ts.TypeFlags.NumberLike) === 0) return false;
    const sym = this.checker.getSymbolAtLocation(param.name);
    return note("parameter", param, !!sym && this.cached(sym, () => this.binding(sym)));
  }
  /** Whether the compile's files are known (setProgram): the calls below are all of them. */
  get scoped(): boolean { return !OFF && this.program !== null; }
  private untypedCalls: Map<string, ts.CallExpression[]> | null = null;
  private valueMethods: Set<ts.Node> | null = null;
  private methodNames = new Map<string, number>();
  untypedCallsOf(name: string): readonly ts.CallExpression[] { this.readMethodUses(); return this.untypedCalls!.get(name) ?? []; }
  readAsValue(method: ts.Node): boolean { this.readMethodUses(); return this.valueMethods!.has(method); }
  /** Whether one class method in the program has this name, and no built-in does: an untyped call of it is a call of that method. */
  onlyMethod(name: string): boolean { this.readMethodUses(); return this.methodNames.get(name) === 1 && !BUILT_IN.some((p) => name in p); }
  /** The JavaScript calls on receivers the checker does not type, by method name, and the class methods read as values. */
  private readMethodUses(): void {
    if (this.valueMethods) return;
    const calls = new Map<string, ts.CallExpression[]>(), values = new Set<ts.Node>(), reads: ts.PropertyAccessExpression[] = [], methods = this.methodNames;
    for (const sf of this.files) {
      if (sf.isDeclarationFile || !isJsSourceFile(sf)) continue;
      const visit = (n: ts.Node): void => {
        if (ts.isMethodDeclaration(n) && ts.isIdentifier(n.name)) methods.set(n.name.text, (methods.get(n.name.text) ?? 0) + 1);
        else if (ts.isPropertyAccessExpression(n)) {
          const p = n.parent;
          if (p && ts.isCallExpression(p) && p.expression === n) {
            if (this.checker.getTypeAtLocation(n.expression).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) { const l = calls.get(n.name.text); if (l) l.push(p); else calls.set(n.name.text, [p]); }
          } else if (!(p && (ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) && p.expression === n) &&
              !(p && ts.isBinaryExpression(p) && (p.left === n && p.operatorToken.kind === ts.SyntaxKind.EqualsToken || COMPARISONS.has(p.operatorToken.kind)))) reads.push(n);
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    for (const read of reads) {
      if (!methods.has(read.name.text)) continue;
      const sym = this.checker.getSymbolAtLocation(read.name), decl = sym && this.checker.valueDeclarationOf(sym);
      if (decl && ts.isMethodDeclaration(decl)) values.add(decl);
    }
    this.untypedCalls = calls;
    this.valueMethods = values;
  }
  /** Whether a JavaScript function (not a method), or a constructor's class, is used other than by calling its name: passed,
   * stored, or returned. By the name alone, over the files compiled: a like-named value elsewhere counts too. */
  usedAsValue(fn: ts.Node): boolean {
    let name: ts.Node | undefined;
    if (ts.isConstructorDeclaration(fn)) {
      const c = fn.parent as ts.ClassLikeDeclaration;
      name = c.name ?? (c.parent && ts.isVariableDeclaration(c.parent) ? c.parent.name : undefined);
      if (!name) return true;
      this.valueNamesOf();
      return ts.isIdentifier(name) && this.classValueNames.has(name.text);
    }
    if (ts.isFunctionDeclaration(fn)) name = fn.name;
    else if (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) {
      let at: ts.Node = fn;
      while (at.parent && ts.isParenthesizedExpression(at.parent)) at = at.parent;
      if (at.parent && ts.isCallExpression(at.parent) && at.parent.expression === at) return false;
      if (!at.parent || !ts.isVariableDeclaration(at.parent)) return true;
      name = at.parent.name;
    } else return false;
    return !!name && ts.isIdentifier(name) && this.valueNamesOf().has(name.text);
  }
  private valueNames: Set<string> | null = null;
  /** The same without `extends X`, `x instanceof X` and `X.member`, which make no instance. */
  private readonly classValueNames = new Set<string>();
  private valueNamesOf(): Set<string> {
    if (this.valueNames) return this.valueNames;
    const names = new Set<string>();
    for (const sf of this.files) {
      if (sf.isDeclarationFile || !isJsSourceFile(sf)) continue;
      const visit = (n: ts.Node): void => {
        if (ts.isIdentifier(n)) {
          const p: ts.Node = n.parent ?? sf;
          const naming = (ts.isCallExpression(p) || ts.isNewExpression(p)) && p.expression === n || ts.isPropertyAccessExpression(p) && p.name === n ||
            ts.isImportSpecifier(p) || ts.isExportSpecifier(p) || ts.isImportClause(p) || ts.isNamespaceImport(p) || "name" in p && p.name === n && !ts.isShorthandPropertyAssignment(p);
          if (!naming) names.add(n.text);
          if (!naming && !ts.isExpressionWithTypeArguments(p) && !(ts.isPropertyAccessExpression(p) && p.expression === n) &&
              !(ts.isBinaryExpression(p) && p.right === n && p.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword)) this.classValueNames.add(n.text);
          return;
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    return this.valueNames = names;
  }
  /** A JavaScript parameter: its default, the arguments the JavaScript calls resolving to its function pass it, and
   * every write to it in its file. A call through a function value the checker cannot resolve is not seen. */
  private parameter(param: ts.ParameterDeclaration, sym: ts.Symbol): boolean {
    const fn = param.parent;
    if (!this.program || param.dotDotDotToken || !fn || !ts.isFunctionLike(fn)) return false;
    const index = fn.parameters.nodes.indexOf(param);
    if (index < 0) return false;
    if (param.initializer && this.state(param.initializer) === "maybe") return true;
    if (this.callsOf(fn).some((c) => { const arg = c.arguments?.nodes[index]; return !!arg && !ts.isSpreadElement(arg) && this.state(arg) === "maybe"; })) return true;
    return this.writesOf(sym).some((w) => this.state(w) === "maybe");
  }
  private program: ts.Program | null = null;
  /** The source files this compile lowers (its entry and module order): the calls and untyped writes the analysis
   * sees. A batched program (the gate's, one TypeScript program for many entries) holds other compiles' files too,
   * whose writes must not decide this module's types. */
  private files: readonly ts.SourceFile[] = [];
  /** The scope this instance was made for (numberTaintFor replaces it when the scope changes). */
  scopeKey: string | null = null;
  private calls: Map<ts.Node, (ts.CallExpression | ts.NewExpression)[]> | null = null;
  /** The program and the compile's own files whose JavaScript calls and writes the analysis looks at (set once,
   * before any type is mapped). */
  setProgram(program: ts.Program, files: readonly ts.SourceFile[]): void { if (!this.program) { this.program = program; this.files = files; } }
  callsOf(fn: ts.Node): (ts.CallExpression | ts.NewExpression)[] {
    if (!this.calls) {
      const index = new Map<ts.Node, (ts.CallExpression | ts.NewExpression)[]>();
      for (const sf of this.files) {
        if (sf.isDeclarationFile) continue;
        const visit = (n: ts.Node): void => {
          if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
            const sig = this.checker.getResolvedSignature(n), decl = sig ? this.checker.signatureDeclaration(sig) : undefined;
            if (decl) { const l = index.get(decl); if (l) l.push(n); else index.set(decl, [n]); }
          }
          ts.forEachChild(n, visit);
        };
        visit(sf);
      }
      this.calls = index;
    }
    return this.calls.get(fn) ?? [];
  }

  /** Whether some JavaScript write through a receiver the checker does not type (`o.count = a * b`, `o["count"] = v`,
   * with `o` untyped) gives a property of this name such a value. The checker ties such a write to no declaration, so a
   * class field of the name may be its target. A write under a computed key (`o[k] = v`) is not seen. Needs the program
   * (setProgram); false without it. */
  untypedWriteMaybe(name: string, at: ts.Node): boolean {
    if (OFF || !this.program) return false;
    const values = this.untypedWritesOf().get(name);
    return note(`field by name '${name}'`, at, !!values && this.cached(this.keyOf(`name:${name}`), () => values.some((v) => this.state(v) === "maybe")));
  }
  private untypedWrites: Map<string, ts.Expression[]> | null = null;
  private untypedWritesOf(): Map<string, ts.Expression[]> {
    if (this.untypedWrites) return this.untypedWrites;
    const index = new Map<string, ts.Expression[]>();
    for (const sf of this.files) {
      if (sf.isDeclarationFile) continue;
      const visit = (n: ts.Node): void => {
        if (ts.isBinaryExpression(n)) {
          const left = skip(n.left), op = n.operatorToken.kind;
          if (op === ts.SyntaxKind.EqualsToken || op >= ts.SyntaxKind.FirstCompoundAssignment && op <= ts.SyntaxKind.LastCompoundAssignment) {
            const key = ts.isPropertyAccessExpression(left) ? left.name.text
              : ts.isElementAccessExpression(left) && ts.isStringLiteralLike(left.argumentExpression) ? left.argumentExpression.text : undefined;
            if (key !== undefined && (this.checker.getTypeAtLocation((left as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression).flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) {
              const value = op === ts.SyntaxKind.EqualsToken ? n.right : n;
              const l = index.get(key); if (l) l.push(value); else index.set(key, [value]);
            }
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
    }
    return this.untypedWrites = index;
  }

  /** Whether a JavaScript property (an object literal's, a `this.x` field) can hold such a value. */
  propertyMaybe(sym: ts.Symbol): boolean {
    if (OFF) return false;
    return this.cached(sym, () => this.property(sym));
  }

  private cached(key: unknown, run: () => boolean): boolean {
    const known = this.memo.get(key);
    if (known !== undefined) return known;
    if (this.inProgress.has(key)) { this.assumed++; return false; }
    const before = this.assumed;
    this.inProgress.add(key);
    let out: boolean;
    try { out = run(); } finally { this.inProgress.delete(key); }
    // A "maybe" is final; a "trusted" that assumed something still in progress may change once that settles.
    if (out || this.assumed === before) this.memo.set(key, out);
    return out;
  }

  private numberTyped(e: ts.Node): boolean {
    const t = this.checker.getTypeAtLocation(e);
    if (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return false;
    if (t.flags & ts.TypeFlags.NumberLike) return true;
    return t.isUnionType() && ts.constituentTypes(t).some((p) => (p.flags & ts.TypeFlags.NumberLike) !== 0);
  }

  private state(e0: ts.Expression): State {
    const e = skip(e0);
    if (!this.numberTyped(e)) return "other";
    if (ts.isNumericLiteral(e)) return "trusted";
    if (ts.isPrefixUnaryExpression(e)) {
      if (e.operator === ts.SyntaxKind.PlusToken) return "trusted";
      if (e.operator === ts.SyntaxKind.MinusToken || e.operator === ts.SyntaxKind.TildeToken) return this.state(e.operand) === "trusted" ? "trusted" : "maybe";
      if (e.operator === ts.SyntaxKind.PlusPlusToken || e.operator === ts.SyntaxKind.MinusMinusToken) return this.state(e.operand);
      return "trusted";
    }
    if (ts.isPostfixUnaryExpression(e)) return this.state(e.operand);
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.CommaToken || op === ts.SyntaxKind.EqualsToken) return this.state(e.right);
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken)
        return this.state(e.left) === "maybe" || this.state(e.right) === "maybe" ? "maybe" : "trusted";
      const binary = COMPOUND_TO_BINARY.get(op) ?? op;
      if (binary === ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken) return "trusted";
      if (binary === ts.SyntaxKind.PlusToken || NUMERIC_BINARY.has(binary))
        return this.state(e.left) === "trusted" || this.state(e.right) === "trusted" ? "trusted" : "maybe";
      return "trusted";
    }
    if (ts.isConditionalExpression(e)) return this.state(e.whenTrue) === "maybe" || this.state(e.whenFalse) === "maybe" ? "maybe" : "trusted";
    if (ts.isIdentifier(e)) {
      const sym = this.checker.getSymbolAtLocation(e);
      return sym && this.cached(sym, () => this.binding(sym)) ? "maybe" : "trusted";
    }
    if (ts.isElementAccessExpression(e) && this.elementsMaybe(e.expression)) return "maybe";
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) {
      const sym = this.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e) ? e.name : e.argumentExpression);
      return sym && this.propertyMaybe(sym) ? "maybe" : "trusted";
    }
    if (ts.isCallExpression(e)) {
      const sig = this.checker.getResolvedSignature(e);
      const decl = sig ? this.checker.signatureDeclaration(sig) : undefined;
      return decl && ts.isFunctionLike(decl) && this.returnsMaybe(decl) ? "maybe" : "trusted";
    }
    return "trusted";
  }

  /** A JavaScript variable without a JSDoc type: its initializer and every write in its file. */
  private binding(sym: ts.Symbol): boolean {
    const decl = this.checker.valueDeclarationOf(sym);
    if (decl && ts.isParameter(decl) && isJsSourceFile(decl.getSourceFile())) return this.parameter(decl, sym);
    if (!decl || !isJsSourceFile(decl.getSourceFile()) || !ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) return false;
    const list = decl.parent;
    if (list && jsDocTyped(ts.isVariableDeclarationList(list) && list.parent ? list.parent : decl, /@type\b/)) return false;
    if (decl.initializer && this.state(decl.initializer) === "maybe") return true;
    return this.writesOf(sym).some((w) => this.state(w) === "maybe");
  }

  /** A JavaScript property: the values of the declarations the checker merged into it. */
  private property(sym: ts.Symbol): boolean {
    return this.propertyValues(sym).some((v) => this.state(v) === "maybe");
  }
  /** The values a JavaScript property's declarations give it (none when one is TypeScript or JSDoc-typed). */
  private propertyValues(sym: ts.Symbol): ts.Expression[] {
    const out: ts.Expression[] = [];
    for (const d of this.checker.declarationsOf(sym)) {
      if (!isJsSourceFile(d.getSourceFile()) || jsDocTyped(d, /@type\b/)) return [];
      const value = ts.isPropertyAssignment(d) ? d.initializer
        : ts.isShorthandPropertyAssignment(d) ? d.name
        : ts.isPropertyDeclaration(d) ? d.initializer
        // `this.x = v` / `o.x = v` (a JavaScript assignment declaration): the assignment's value.
        : (ts.isPropertyAccessExpression(d) || ts.isElementAccessExpression(d)) && d.parent && ts.isBinaryExpression(d.parent) && d.parent.left === d ? d.parent.right
        : ts.isBinaryExpression(d) ? d.right
        : undefined;
      if (value && !ts.isComputedPropertyName(value)) out.push(value as ts.Expression);
    }
    return out;
  }

  private returns(decl: ts.SignatureDeclaration): boolean {
    return this.returnValues(decl).some((v) => this.state(v) === "maybe");
  }
  /** The values a function returns (its expression body, or each `return` of its own body). */
  private returnValues(decl: ts.SignatureDeclaration): ts.Expression[] {
    const body = (decl as ts.FunctionLikeDeclaration).body;
    if (!body) return [];
    if (!ts.isBlock(body)) return [body as ts.Expression];
    const out: ts.Expression[] = [];
    const visit = (n: ts.Node): void => {
      if (ts.isFunctionLike(n) || ts.isClassLikeDeclaration(n)) return;
      if (ts.isReturnStatement(n) && n.expression) out.push(n.expression);
      ts.forEachChild(n, visit);
    };
    ts.forEachChild(body, visit);
    return out;
  }

  /** A JavaScript variable's array values (its initializer and writes) and the values written into its elements. */
  private bindingElements(sym: ts.Symbol): boolean {
    const decl = this.checker.valueDeclarationOf(sym);
    if (!decl || !isJsSourceFile(decl.getSourceFile()) || !ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) return false;
    if (decl.initializer && this.elementsMaybe(decl.initializer)) return true;
    if (this.writesOf(sym).some((w) => this.elementsMaybe(w))) return true;
    return this.elementWritesOf(sym).some((w) => this.state(w) === "maybe");
  }

  private readonly elementWrites = new WeakMap<ts.SourceFile, Map<ts.Symbol, ts.Expression[]>>();
  /** The values written into elements of the variable `sym` names (`a[i] = v`, `a[i] op= v` as the operation). */
  private elementWritesOf(sym: ts.Symbol): ts.Expression[] {
    const decl = this.checker.valueDeclarationOf(sym);
    if (!decl) return [];
    this.writesOf(sym);
    return this.elementWrites.get(decl.getSourceFile())?.get(sym) ?? [];
  }
  /** The values written to `sym` in its declaring file: assignments, and compound assignments as the operation. */
  private writesOf(sym: ts.Symbol): ts.Expression[] {
    const decl = this.checker.valueDeclarationOf(sym);
    if (!decl) return [];
    const sf = decl.getSourceFile();
    let table = this.writes.get(sf);
    if (!table) {
      const t = new Map<ts.Symbol, ts.Expression[]>(), el = new Map<ts.Symbol, ts.Expression[]>();
      table = t;
      const add = (m: Map<ts.Symbol, ts.Expression[]>, id: ts.Expression, v: ts.Expression) => {
        const s = this.checker.getSymbolAtLocation(id);
        if (s) { let l = m.get(s); if (!l) m.set(s, l = []); l.push(v); }
      };
      const visit = (n: ts.Node): void => {
        if (ts.isBinaryExpression(n)) {
          const left = skip(n.left), op = n.operatorToken.kind;
          if (op === ts.SyntaxKind.EqualsToken || op >= ts.SyntaxKind.FirstCompoundAssignment && op <= ts.SyntaxKind.LastCompoundAssignment) {
            const value = op === ts.SyntaxKind.EqualsToken ? n.right : n;
            if (ts.isIdentifier(left)) add(t, left, value);
            else if (ts.isElementAccessExpression(left) && ts.isIdentifier(skip(left.expression))) add(el, skip(left.expression), value);
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
      this.writes.set(sf, table);
      this.elementWrites.set(sf, el);
    }
    return table.get(sym) ?? [];
  }
}

/** Whether a JavaScript binding of this type (a number, or an array of numbers) can be given a value untyped arithmetic
 * produced that may be a BigInt; such a binding is dyn. */
export function numberBindingTainted(checker: ts.TypeChecker, name: ts.Identifier, t: IrType, arms: (unionId: string) => readonly IrType[] | undefined): boolean {
  if (!isJsSourceFile(name.getSourceFile())) return false;
  const taint = numberTaintFor(checker);
  if (hasNumberArm(t, arms)) return taint.bindingMaybe(name);
  if (t.kind === "array" && hasNumberArm(t.elem, arms)) return taint.elementsMaybe(name);
  return false;
}

/** SCRIPTC_JS_NUMBER_TAINT_SCAN=1 (a measurement): the property names untyped receivers are given a maybe-BigInt
 * under (`o.count = a * b`), and the JSDoc-typed number parameters calls pass one to: what widening those slots by
 * name or by caller would reach. Printed once per program. */
export function numberTaintScan(program: ts.Program, checker: ts.TypeChecker): void {
  if (typeof process === "undefined" || process.env?.["SCRIPTC_JS_NUMBER_TAINT_SCAN"] !== "1") return;
  const taint = numberTaintFor(checker), names = new Map<string, string[]>(), params = new Map<string, string[]>();
  const where = (n: ts.Node) => { const sf = n.getSourceFile(); return `${sf.fileName.replace(/^.*node_modules\//, "")}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`; };
  const add = (m: Map<string, string[]>, k: string, at: string) => { const l = m.get(k); if (l) l.push(at); else m.set(k, [at]); };
  for (const sf of program.getSourceFiles()) {
    if (!isJsSourceFile(sf) || sf.isDeclarationFile) continue;
    const visit = (n: ts.Node): void => {
      if (ts.isBinaryExpression(n) && ts.isPropertyAccessExpression(n.left)) {
        const op = n.operatorToken.kind;
        const assigns = op === ts.SyntaxKind.EqualsToken || op >= ts.SyntaxKind.FirstCompoundAssignment && op <= ts.SyntaxKind.LastCompoundAssignment;
        const recvType = checker.getTypeAtLocation(n.left.expression);
        if (assigns && (recvType.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0 && taint.maybe(op === ts.SyntaxKind.EqualsToken ? n.right : n)) add(names, n.left.name.text, where(n));
      }
      if (ts.isCallExpression(n)) {
        const sig = checker.getResolvedSignature(n), decl = sig ? checker.signatureDeclaration(sig) : undefined;
        if (decl && ts.isFunctionLike(decl) && isJsSourceFile(decl.getSourceFile())) n.arguments.nodes.forEach((arg, i) => {
          const p = decl.parameters.nodes[i];
          if (p && jsDocTyped(decl, /@param\b/) && (checker.getTypeAtLocation(p).flags & ts.TypeFlags.NumberLike) !== 0 && taint.maybe(arg))
            add(params, `${decl.name?.getText() ?? "(anonymous)"}#${p.name.getText()} @ ${where(decl)}`, where(n));
        });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  console.error(`number-taint scan: ${names.size} property names written a maybe-BigInt through untyped receivers: ${[...names].map(([k, v]) => `${k} (${v.length}: ${v.slice(0, 2).join(", ")})`).join("; ")}`);
  console.error(`number-taint scan: ${params.size} JSDoc number parameters passed one: ${[...params].map(([k, v]) => `${k} (${v.length})`).join("; ")}`);
}

const taints = new WeakMap<ts.TypeChecker, NumberTaint>();
/** The proof for a checker (one per program). */
export function numberTaintFor(checker: ts.TypeChecker): NumberTaint {
  let t = taints.get(checker);
  if (!t) taints.set(checker, t = new NumberTaint(checker));
  return t;
}
/** The analysis for one compile: the checker's instance, made afresh when the compile's files differ from the ones it
 * was made for (a batched program's next entry), so no cached answer crosses from one module to another. */
export function scopeNumberTaint(checker: ts.TypeChecker, program: ts.Program, files: readonly ts.SourceFile[]): void {
  const key = files.map((sf) => sf.fileName).join("\n");
  let t = taints.get(checker);
  if (!t || (t.scopeKey !== null && t.scopeKey !== key)) taints.set(checker, t = new NumberTaint(checker));
  t.scopeKey = key;
  t.setProgram(program, files);
}
