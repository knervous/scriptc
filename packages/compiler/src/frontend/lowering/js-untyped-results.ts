/* Results the checker infers for JavaScript functions although an untyped value can be among them.
 *
 *   function total(list) { let sum = 0; for (const v of list) sum += v; return sum; }
 *
 * `sum` is a number to the checker, because an untyped value may be assigned to any slot. With a text in the list it holds
 * text, and JavaScript returns that. Such a variable already has untyped storage (jsWritesAgree, jsBindingHasOpenWrites);
 * here the function's result follows it, and so does a variable that holds the result.
 *
 * An expression the checker calls a number, a text, a boolean, a BigInt, null or undefined, or a promise, is in doubt when it is
 *   a variable with an untyped value, one in doubt, or one of another kind (`let name = ""; name = null`) among its
 *   writes; or a parameter with a default, which callers can give anything (neither with a JSDoc type)
 *   a member an object literal declares: any code that has the object can write it
 *   a read by key of a dictionary (`Object<string, number>`), which may not have the key
 *   a call of a JavaScript function whose result is in doubt, an await of one, or the parameter of `f` in its `.then(f)`
 *   `+` with an operand in doubt, unless the other is surely text
 *   a choice (`?:`, `&&`, `||`, `??`, a comma, an assignment) with such a branch, or `object && ...`, which answers the null
 *   an object variable or field may hold
 *   a documented (JSDoc) parameter, class field or result that is in doubt, as below
 * Other arithmetic answers a number (js-number-taint.ts knows where it may be a BigInt). Other class fields keep the
 * checker's word: they have typed storage, which refuses the value when it is written. A cycle assumes no doubt.
 *
 * Documentation is a description too. three.js documents a pass's id as a number and passes "r:1:0", and documents text it
 * gives null. A parameter documented as a number, text or a boolean is in doubt, and holds what it is given, when
 *   a JavaScript call passes it another kind of value, a null the documentation leaves out, or such a null is its default
 *   for text and booleans, which gain little from typed storage: a call passes a value in doubt or an untyped one, or calls
 *   the checker does not resolve can reach it (its function or method is read as a value, or its method's name is called on
 *   an untyped receiver with such an argument)
 *   for a number that the function only compares, the same; for any other number, a call by name counts when one class
 *   method has the name (`map.set("k", v)` says nothing about `Vector3.set`), and then only for a value of another kind
 * A class field is in doubt when its class assigns it such a parameter, and a documented result (a union of these kinds
 * too) when the function returns another kind of value, a call of such a function included, or, without a number in it, a
 * value in doubt. */
import * as ts from "../ts7/adapter.js";
import { isJsSourceFile } from "../program.js";
import { DYN, type IrType } from "../../ir/ir.js";
import { surelyKindsFor } from "./js-speculative-types.js";
import { numberTaintFor, type NumberTaint } from "./js-number-taint.js";

const UNTYPED = ts.TypeFlags.Any | ts.TypeFlags.Unknown;
const SCALAR = ts.TypeFlags.NumberLike | ts.TypeFlags.StringLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined;

const CHOICES = new Set<ts.SyntaxKind>([ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.AmpersandAmpersandEqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken]);

/** The kinds of value a checker type names. */
function kinds(type: ts.Type): Set<string> {
  const of = (t: ts.Type): string => t.flags & ts.TypeFlags.NumberLike ? "number" : t.flags & ts.TypeFlags.StringLike ? "text" : t.flags & ts.TypeFlags.BooleanLike ? "boolean"
    : t.flags & ts.TypeFlags.BigIntLike ? "bigint" : t.flags & ts.TypeFlags.Null ? "null" : t.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void) ? "undefined" : t.flags & ts.TypeFlags.Never ? "never" : "object";
  return new Set((type.isUnionType() ? ts.constituentTypes(type) : [type]).map(of));
}

/** The kinds (number, text, boolean) a documented type names, null and undefined aside. Empty when it names any other. */
function documentedKinds(type: ts.Type): string[] {
  const named = [...kinds(type)].filter((k) => k !== "null" && k !== "undefined");
  return named.every((k) => k === "number" || k === "text" || k === "boolean") ? named : [];
}
/** The one such kind. */
function documentedKind(type: ts.Type): string | null {
  const named = documentedKinds(type);
  return named.length === 1 ? named[0]! : null;
}
const EQUALITY = new Set<ts.SyntaxKind>([ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken]);

const documented = (node: ts.Node, tag: RegExp): boolean => tag.test(node.getSourceFile().text.slice(node.pos, node.getStart()));

class UntypedResults {
  private readonly memo = new Map<unknown, boolean>();
  private readonly inProgress = new Set<unknown>();
  private assumed = 0;

  constructor(private readonly checker: ts.TypeChecker, private readonly uses: NumberTaint) {}

  /** Whether a documented parameter can be given something its type leaves out (the head comment's rule). */
  parameter(param: ts.ParameterDeclaration): boolean {
    const fn = param.parent;
    if (!this.uses.scoped || param.dotDotDotToken || !ts.isIdentifier(param.name) || !fn || !ts.isFunctionLike(fn) || !isJsSourceFile(fn.getSourceFile())) return false;
    const type = this.checker.getTypeAtLocation(param), kind = documentedKind(type);
    return kind !== null && this.cached(param, () => {
      const index = fn.parameters.nodes.indexOf(param), takes = kinds(type), proved = kind !== "number" || this.onlyCompared(param);
      if (param.initializer && this.other(param.initializer, takes)) return true;
      if (param.initializer) takes.add("undefined");
      const given = (untyped: boolean) => (c: ts.CallExpression | ts.NewExpression): boolean => {
        const arg = c.arguments?.nodes.slice(0, index + 1).some(ts.isSpreadElement) ? undefined : c.arguments?.nodes[index];
        if (!arg || !isJsSourceFile(c.getSourceFile())) return false;
        const type = this.checker.getTypeAtLocation(arg);
        // What may be a number is no evidence: `new Matrix4(n11, n12)` passes its optional numbers on once n11 is there, and
        // `makeTranslation(x, y, z)` its `number|Vector3` after a test the checker does not follow.
        return !(kind === "number" && kinds(type).has("number")) && this.other(arg, takes) || proved && (untyped || (type.flags & UNTYPED) === 0) && this.doubt(arg);
      };
      if (this.uses.callsOf(fn).some(given(true))) return true;
      if (!ts.isMethodDeclaration(fn)) return proved && this.uses.usedAsValue(fn);
      return proved && this.uses.readAsValue(fn) || ts.isIdentifier(fn.name) && (proved || this.uses.onlyMethod(fn.name.text)) && this.uses.untypedCallsOf(fn.name.text).some(given(false));
    });
  }
  /** Whether the checker knows `e` as a value of a kind not among `takes`, or it is a parameter in doubt, a call of a
   * function that returns another kind than the number it documents, or a choice with such a branch. */
  private other(e: ts.Expression, takes: ReadonlySet<string>): boolean {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    const type = this.checker.getTypeAtLocation(e);
    if ((type.flags & UNTYPED) === 0 && [...kinds(type)].some((k) => k !== "never" && !takes.has(k))) return true;
    if (ts.isConditionalExpression(e)) return this.other(e.whenTrue, takes) || this.other(e.whenFalse, takes);
    if (ts.isCallExpression(e)) {
      const signature = this.checker.getResolvedSignature(e), decl = signature ? this.checker.signatureDeclaration(signature) : undefined;
      return decl !== undefined && ts.isFunctionLike(decl) && (decl.type !== undefined || documented(decl, /@returns?\b/)) && kinds(type).has("number") && this.returns(decl);
    }
    const symbol = ts.isIdentifier(e) ? this.checker.getSymbolAtLocation(e) : undefined, decl = symbol && this.checker.valueDeclarationOf(symbol);
    return !!decl && ts.isParameter(decl) && this.parameter(decl);
  }
  /** Whether a function only compares a parameter (`===`, a switch): typed storage would gain it nothing. */
  private onlyCompared(param: ts.ParameterDeclaration): boolean {
    const body = (param.parent as ts.FunctionLikeDeclaration).body, symbol = this.checker.getSymbolAtLocation(param.name);
    let uses = 0, compared = 0;
    const visit = (n: ts.Node): void => {
      if (ts.isIdentifier(n) && n.text === (param.name as ts.Identifier).text && this.checker.getSymbolAtLocation(n) === symbol) {
        const p = n.parent;
        uses++;
        if (p && (ts.isBinaryExpression(p) && EQUALITY.has(p.operatorToken.kind) || ts.isSwitchStatement(p) && p.expression === n)) compared++;
      }
      ts.forEachChild(n, visit);
    };
    if (body) visit(body);
    return uses > 0 && uses === compared;
  }
  /** Whether a JavaScript class field is assigned a parameter in doubt by its class (`this.passId = passId`). */
  field(symbol: ts.Symbol): boolean {
    return this.uses.scoped && this.checker.declarationsOf(symbol).some((d) => {
      if (!isJsSourceFile(d.getSourceFile())) return false;
      const set = ts.isBinaryExpression(d) ? d : d.parent && ts.isBinaryExpression(d.parent) && d.parent.left === d ? d.parent : undefined;
      if (!set || set.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !ts.isIdentifier(set.right)) return false;
      const from = this.checker.getSymbolAtLocation(set.right), decl = from && this.checker.valueDeclarationOf(from);
      return !!decl && ts.isParameter(decl) && this.parameter(decl);
    });
  }

  /** Whether a JavaScript function can return something the checker's type of it, inferred or documented, leaves out. */
  returns(decl: ts.SignatureDeclaration): boolean {
    const body = (decl as ts.FunctionLikeDeclaration).body;
    if (!body || !isJsSourceFile(decl.getSourceFile()) || decl.type && !this.uses.scoped || (decl as ts.FunctionLikeDeclaration).asteriskToken) return false;
    let takes: Set<string> | null = null;
    if (decl.type || documented(decl, /@returns?\b/)) {
      if (!this.uses.scoped || decl.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) return false;
      const signature = this.checker.getSignatureFromDeclaration(decl), type = signature && this.checker.getReturnTypeOfSignature(signature);
      if (!type || documentedKinds(type).length === 0) return false;
      takes = kinds(type);
    }
    const typed = takes, wrong = (e: ts.Expression): boolean => typed === null ? this.doubt(e) : this.other(e, typed) || !typed.has("number") && this.doubt(e);
    return this.cached(decl, () => {
      if (!ts.isBlock(body)) return wrong(body as ts.Expression);
      let found = false;
      const visit = (n: ts.Node): void => {
        if (found || ts.isFunctionLike(n) || ts.isClassLikeDeclaration(n)) return;
        if (ts.isReturnStatement(n) && n.expression && wrong(n.expression)) found = true;
        ts.forEachChild(n, visit);
      };
      ts.forEachChild(body, visit);
      return found;
    });
  }

  /** Whether the variable `name` declares can hold such a value. A parameter's default does not count here: the variable
   * keeps its type, since most are indexes and lengths that loops compare with. */
  holds(name: ts.Identifier): boolean {
    const symbol = this.checker.getSymbolAtLocation(name);
    return symbol !== undefined && this.variable(symbol);
  }

  /** Whether `e` can be something its checker type leaves out. */
  doubt(e: ts.Expression, defaults = true): boolean {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isLiteralExpression(e)) return false;
    const type = this.checker.getTypeAtLocation(e);
    if (type.flags & UNTYPED) return true;
    if (!(type.isUnionType() ? ts.constituentTypes(type) : [type]).every((t) => (t.flags & SCALAR) !== 0 || t.getSymbol()?.name === "Promise")) return false;
    if (ts.isConditionalExpression(e)) return this.doubt(e.whenTrue, defaults) || this.doubt(e.whenFalse, defaults);
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.CommaToken || op === ts.SyntaxKind.EqualsToken) return this.doubt(e.right, defaults);
      if (op === ts.SyntaxKind.AmpersandAmpersandToken && this.emptyObject(e.left, type)) return true;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken)
        return this.doubt(e.left, defaults) || this.doubt(e.right, defaults);
      return (op === ts.SyntaxKind.PlusToken || op === ts.SyntaxKind.PlusEqualsToken) && this.sum(e.left, e.right, defaults);
    }
    if (ts.isIdentifier(e)) {
      const symbol = this.checker.getSymbolAtLocation(e), decl = symbol ? this.checker.valueDeclarationOf(symbol) : undefined;
      if (!symbol || !decl || !isJsSourceFile(decl.getSourceFile())) return false;
      if (ts.isParameter(decl)) return this.parameter(decl) || this.settled(decl) || defaults && decl.initializer !== undefined && !decl.type && !documented(decl, /@(?:param|type)\b/) && !(decl.parent && documented(decl.parent, /@param\b/));
      return this.variable(symbol, defaults);
    }
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) {
      const symbol = this.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e) ? e.name : e.argumentExpression);
      return this.literalMember(symbol) || symbol !== undefined && this.field(symbol) || readsDictionary(this.checker, e);
    }
    if (ts.isAwaitExpression(e)) return this.doubt(e.expression, defaults);
    if (!ts.isCallExpression(e)) return false;
    const signature = this.checker.getResolvedSignature(e), decl = signature ? this.checker.signatureDeclaration(signature) : undefined;
    return decl !== undefined && ts.isFunctionLike(decl) && this.returns(decl);
  }

  /** Whether `e && ...`, of type `type`, can answer a null or undefined `e` holds where its type names an object:
   * JavaScript's fields and variables hold either before their object, whatever their type says. */
  private emptyObject(e: ts.Expression, type: ts.Type): boolean {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    const answers = kinds(type);
    return (ts.isIdentifier(e) || ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isCallExpression(e)) &&
      !(answers.has("null") && answers.has("undefined")) && kinds(this.checker.getTypeAtLocation(e)).has("object");
  }

  private literalMember(symbol: ts.Symbol | undefined): boolean {
    return symbol !== undefined && this.checker.declarationsOf(symbol).some((d) => (ts.isPropertyAssignment(d) || ts.isShorthandPropertyAssignment(d)) &&
      isJsSourceFile(d.getSourceFile()) && !documented(d, /@type\b/));
  }

  /** What `const { key } = object` gives a name its pattern declares. */
  private taken(element: ts.BindingElement): boolean {
    const key = element.propertyName ?? element.name, pattern = element.parent, source = pattern?.parent;
    if (!source || !ts.isObjectBindingPattern(pattern) || !ts.isVariableDeclaration(source) || !source.initializer || element.dotDotDotToken || !ts.isIdentifier(key) && !ts.isStringLiteral(key)) return false;
    const symbol = this.checker.getPropertyOfType(this.checker.getTypeAtLocation(source.initializer), key.text) ?? undefined;
    return this.literalMember(symbol) || symbol !== undefined && this.field(symbol);
  }

  /** The first parameter of `f` in `p.then(f)`, where `p` is such a call. */
  private settled(decl: ts.ParameterDeclaration): boolean {
    const f = decl.parent, call = f?.parent;
    return f !== undefined && call !== undefined && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && f.parameters.nodes[0] === decl && !decl.type &&
      ts.isCallExpression(call) && call.arguments.nodes[0] === f && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === "then" &&
      this.doubt(call.expression.expression, false);
  }

  private sum(left: ts.Expression, right: ts.Expression, defaults: boolean): boolean {
    const l = this.doubt(left, defaults), r = this.doubt(right, defaults);
    const text = (e: ts.Expression, doubted: boolean): boolean => !doubted && (this.checker.getTypeAtLocation(e).flags & ts.TypeFlags.StringLike) !== 0;
    return (l || r) && !text(left, l) && !text(right, r);
  }

  private variable(symbol: ts.Symbol, defaults = false): boolean {
    const decl = this.checker.valueDeclarationOf(symbol);
    if (!decl || !isJsSourceFile(decl.getSourceFile()) || !ts.isVariableDeclaration(decl) && !ts.isBindingElement(decl) || !ts.isIdentifier(decl.name)) return false;
    let list: ts.Node | undefined = decl;
    while (list && (ts.isBindingElement(list) || ts.isObjectBindingPattern(list) || ts.isArrayBindingPattern(list) || ts.isVariableDeclaration(list))) list = list.parent;
    if (!list || !ts.isVariableDeclarationList(list) || ts.isVariableDeclaration(decl) && decl.type || documented(list.parent ?? list, /@type\b/)) return false;
    const element = ts.isBindingElement(decl) ? decl : null;
    // Where the variable itself is untyped, only a test of its value (`typeof x === "number"`) or a typed write makes a read
    // a number: an untyped write is no doubt about those.
    const type = this.checker.getTypeOfSymbol(symbol), untyped = (type.flags & UNTYPED) !== 0, declared = kinds(type);
    const value = (e: ts.Expression): boolean => {
      const given = this.checker.getTypeAtLocation(e);
      if (untyped && (given.flags & UNTYPED) !== 0) return false;
      return !untyped && [...kinds(given)].some((k) => k !== "never" && !declared.has(k)) || this.doubt(e, defaults);
    };
    return this.cached(defaults ? symbol : decl, () => decl.initializer !== undefined && value(decl.initializer) || element !== null && !untyped && this.taken(element) ||
      surelyKindsFor(this.checker).writesOf(symbol).some((w) => {
        // A pattern's or a loop's: only an untyped source, or a key where the variable is no text.
        if (w.kind === "opaque") return !untyped && (w.keys ? !declared.has("text") : w.source !== undefined && (this.checker.getTypeAtLocation(w.source).flags & UNTYPED) !== 0);
        if (w.value !== undefined && (w.op === undefined || CHOICES.has(w.op))) return value(w.value);
        if (untyped) return false;
        if (w.value !== undefined && w.op === ts.SyntaxKind.PlusEqualsToken)
          return this.sum(decl.name as ts.Identifier, w.value, defaults) || !declared.has("text") && kinds(this.checker.getTypeAtLocation(w.value)).has("text");
        return !declared.has("number") && !declared.has("bigint");
      }));
  }

  private cached(key: unknown, run: () => boolean): boolean {
    const known = this.memo.get(key);
    if (known !== undefined) return known;
    if (this.inProgress.has(key)) { this.assumed++; return false; }
    const before = this.assumed;
    this.inProgress.add(key);
    let out: boolean;
    try { out = run(); } finally { this.inProgress.delete(key); }
    // A doubt is final; an answer that assumed something still in progress may change once that settles.
    if (out || this.assumed === before) this.memo.set(key, out);
    return out;
  }
}

// By number proof: scopeNumberTaint makes a new one for each compile's files, whose calls decide these answers too.
const analyses = new WeakMap<NumberTaint, UntypedResults>();
function untypedResultsFor(checker: ts.TypeChecker): UntypedResults {
  const uses = numberTaintFor(checker);
  let a = analyses.get(uses);
  if (!a) analyses.set(uses, a = new UntypedResults(checker, uses));
  return a;
}
/** Whether `e` reads a dictionary of the checker's by a key it may not have: JavaScript answers undefined then, which the
 * type leaves out. A `||` or `??` gives such a read's fallback; a choice, either of its values. */
export function readsDictionary(checker: ts.TypeChecker, e: ts.Expression): boolean {
  while (ts.isParenthesizedExpression(e)) e = e.expression;
  if (ts.isConditionalExpression(e)) return readsDictionary(checker, e.whenTrue) || readsDictionary(checker, e.whenFalse);
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    return (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.CommaToken) && readsDictionary(checker, e.right);
  }
  if (!ts.isElementAccessExpression(e) && !ts.isPropertyAccessExpression(e)) return false;
  const from = checker.getTypeAtLocation(e.expression);
  if (from.flags & UNTYPED || checker.isArrayType(from) || checker.isTupleType(from)) return false;
  const key = ts.isPropertyAccessExpression(e) ? e.name : e.argumentExpression;
  if ((ts.isIdentifier(key) && ts.isPropertyAccessExpression(e) || ts.isStringLiteral(key) || ts.isNumericLiteral(key)) && checker.getPropertyOfType(from, key.text) !== undefined) return false;
  return checker.getIndexInfosOfType(from).some((info) => (info.keyType.flags & ts.TypeFlags.StringLike) !== 0);
}
/** Whether a documented JavaScript parameter, or class field, holds what it is given (the head comment's rule). */
export const documentedParameterDoubted = (checker: ts.TypeChecker, param: ts.ParameterDeclaration): boolean => untypedResultsFor(checker).parameter(param);
export const documentedFieldDoubted = (checker: ts.TypeChecker, symbol: ts.Symbol): boolean => untypedResultsFor(checker).field(symbol);

type Arms = (unionId: string) => readonly IrType[] | undefined;
const KINDS = new Set<IrType["kind"]>(["f64", "string", "bool", "bigint", "undefinedT", "nullT"]);
const scalar = (type: IrType, arms: Arms): boolean => type.kind === "union" ? arms(type.unionId)?.every((arm) => KINDS.has(arm.kind)) ?? false : KINDS.has(type.kind);

/** The result type of a JavaScript function that can return a value its inferred type leaves out: untyped, or a promise of
 * an untyped value. `type` otherwise. */
export function untypedResult(checker: ts.TypeChecker, decl: ts.SignatureDeclaration, type: IrType, arms: Arms): IrType {
  const value = type.kind === "promise" ? type.inner : type;
  if (!isJsSourceFile(decl.getSourceFile()) || !scalar(value, arms) || !untypedResultsFor(checker).returns(decl)) return type;
  return type.kind === "promise" ? { kind: "promise", inner: DYN } : DYN;
}

/** The type of a JavaScript variable that can hold the result of such a function, in the same way. */
export function untypedVariable(checker: ts.TypeChecker, name: ts.Identifier, type: IrType, arms: Arms): IrType {
  if (!isJsSourceFile(name.getSourceFile()) || !scalar(type.kind === "promise" ? type.inner : type, arms) || !untypedResultsFor(checker).holds(name)) return type;
  return type.kind === "promise" ? { kind: "promise", inner: DYN } : DYN;
}

/** Whether an untyped value read by `node` is one the checker's type can leave out, so the read takes it as it is. */
export function readsUntypedResult(checker: ts.TypeChecker, node: ts.Node): boolean {
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (!isJsSourceFile(node.getSourceFile()) || !(ts.isIdentifier(node) || ts.isCallExpression(node) || ts.isAwaitExpression(node))) return false;
  return untypedResultsFor(checker).doubt(node, false);
}
