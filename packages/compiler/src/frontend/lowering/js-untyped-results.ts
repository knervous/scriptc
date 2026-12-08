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
 *   a call of a JavaScript function whose result is in doubt, an await of one, or the parameter of `f` in its `.then(f)`
 *   `+` with an operand in doubt, unless the other is surely text
 *   a choice (`?:`, `&&`, `||`, `??`, a comma, an assignment) with such a branch
 * Other arithmetic answers a number (js-number-taint.ts knows where it may be a BigInt). Class fields keep the checker's
 * word: they have typed storage, which refuses the value when it is written. A cycle assumes no doubt. */
import * as ts from "../ts7/adapter.js";
import { isJsSourceFile } from "../program.js";
import { DYN, type IrType } from "../../ir/ir.js";
import { surelyKindsFor } from "./js-speculative-types.js";

const UNTYPED = ts.TypeFlags.Any | ts.TypeFlags.Unknown;
const SCALAR = ts.TypeFlags.NumberLike | ts.TypeFlags.StringLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined;

const CHOICES = new Set<ts.SyntaxKind>([ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.AmpersandAmpersandEqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken]);

/** The kinds of value a checker type names. */
function kinds(type: ts.Type): Set<string> {
  const of = (t: ts.Type): string => t.flags & ts.TypeFlags.NumberLike ? "number" : t.flags & ts.TypeFlags.StringLike ? "text" : t.flags & ts.TypeFlags.BooleanLike ? "boolean"
    : t.flags & ts.TypeFlags.BigIntLike ? "bigint" : t.flags & ts.TypeFlags.Null ? "null" : t.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void) ? "undefined" : t.flags & ts.TypeFlags.Never ? "never" : "object";
  return new Set((type.isUnionType() ? ts.constituentTypes(type) : [type]).map(of));
}

const documented = (node: ts.Node, tag: RegExp): boolean => tag.test(node.getSourceFile().text.slice(node.pos, node.getStart()));

class UntypedResults {
  private readonly memo = new Map<unknown, boolean>();
  private readonly inProgress = new Set<unknown>();
  private assumed = 0;

  constructor(private readonly checker: ts.TypeChecker) {}

  /** Whether a JavaScript function without a declared result can return something the checker's type of it leaves out. */
  returns(decl: ts.SignatureDeclaration): boolean {
    const body = (decl as ts.FunctionLikeDeclaration).body;
    if (!body || !isJsSourceFile(decl.getSourceFile()) || decl.type || (decl as ts.FunctionLikeDeclaration).asteriskToken || documented(decl, /@returns?\b/)) return false;
    return this.cached(decl, () => {
      if (!ts.isBlock(body)) return this.doubt(body as ts.Expression);
      let found = false;
      const visit = (n: ts.Node): void => {
        if (found || ts.isFunctionLike(n) || ts.isClassLikeDeclaration(n)) return;
        if (ts.isReturnStatement(n) && n.expression && this.doubt(n.expression)) found = true;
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
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken)
        return this.doubt(e.left, defaults) || this.doubt(e.right, defaults);
      return (op === ts.SyntaxKind.PlusToken || op === ts.SyntaxKind.PlusEqualsToken) && this.sum(e.left, e.right, defaults);
    }
    if (ts.isIdentifier(e)) {
      const symbol = this.checker.getSymbolAtLocation(e), decl = symbol ? this.checker.valueDeclarationOf(symbol) : undefined;
      if (!symbol || !decl || !isJsSourceFile(decl.getSourceFile())) return false;
      if (ts.isParameter(decl)) return this.settled(decl) || defaults && decl.initializer !== undefined && !decl.type && !documented(decl, /@(?:param|type)\b/) && !(decl.parent && documented(decl.parent, /@param\b/));
      return this.variable(symbol, defaults);
    }
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) {
      return this.literalMember(this.checker.getSymbolAtLocation(ts.isPropertyAccessExpression(e) ? e.name : e.argumentExpression));
    }
    if (ts.isAwaitExpression(e)) return this.doubt(e.expression, defaults);
    if (!ts.isCallExpression(e)) return false;
    const signature = this.checker.getResolvedSignature(e), decl = signature ? this.checker.signatureDeclaration(signature) : undefined;
    return decl !== undefined && ts.isFunctionLike(decl) && this.returns(decl);
  }

  private literalMember(symbol: ts.Symbol | undefined): boolean {
    return symbol !== undefined && this.checker.declarationsOf(symbol).some((d) => (ts.isPropertyAssignment(d) || ts.isShorthandPropertyAssignment(d)) &&
      isJsSourceFile(d.getSourceFile()) && !documented(d, /@type\b/));
  }

  /** What `const { key } = object` gives a name its pattern declares. */
  private taken(element: ts.BindingElement): boolean {
    const key = element.propertyName ?? element.name, pattern = element.parent, source = pattern?.parent;
    if (!source || !ts.isObjectBindingPattern(pattern) || !ts.isVariableDeclaration(source) || !source.initializer || element.dotDotDotToken || !ts.isIdentifier(key) && !ts.isStringLiteral(key)) return false;
    return this.literalMember(this.checker.getPropertyOfType(this.checker.getTypeAtLocation(source.initializer), key.text) ?? undefined);
  }

  /** The first parameter of `f` in `p.then(f)`, where `p` is such a call. */
  private settled(decl: ts.ParameterDeclaration): boolean {
    const f = decl.parent, call = f?.parent;
    return f !== undefined && call !== undefined && (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) && f.parameters[0] === decl && !decl.type &&
      ts.isCallExpression(call) && call.arguments[0] === f && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === "then" &&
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

const analyses = new WeakMap<ts.TypeChecker, UntypedResults>();
function untypedResultsFor(checker: ts.TypeChecker): UntypedResults {
  let a = analyses.get(checker);
  if (!a) analyses.set(checker, a = new UntypedResults(checker));
  return a;
}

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
