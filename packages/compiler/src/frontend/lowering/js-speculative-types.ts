/* JavaScript values and the types the checker infers for them (SCRIPTC_JS_SPECULATIVE_TYPES=1, off by default).
 *
 * A checker type of JavaScript code (inferred, contextual, from a tuple or array read, or from JSDoc) is a
 * description, not a contract: JavaScript keeps whatever value arrives. A JavaScript slot (a return, a binding) may
 * keep a static scalar representation only when every value that can reach it is proved to be of one of the
 * representation's kinds. The proof here is over the program's syntax, not the checker's types: the checker calls
 * `t[0]` of an untyped `t` a number, and `return n` a number where `n` holds whatever an untyped argument gave it.
 *
 *   surely number   a number literal; unary + (a BigInt throws); `-` `*` `/` `%` `**` and the bitwise and shift
 *                   operators with one surely-number operand (mixing a BigInt with a number throws); `>>>`;
 *                   `+` of two surely-numbers; Math.* / Number() / parseInt() / parseFloat() of the global;
 *                   unary - of a surely-number
 *   surely string   a string or template literal; `+` with a surely-string operand; typeof; String()
 *   surely boolean  true/false; `!`; comparisons, `in`, `instanceof`
 *   surely unit     undefined, null, void
 *   a binding       the union of the kinds of every write to it (its initializer, each assignment, each compound
 *                   update), as a greatest fixpoint; a parameter, an import or a destructured binding is unknown;
 *                   a TypeScript declaration keeps its checker type (TypeScript enforces it)
 *   a call          the kinds of every return of a JavaScript function declaration it resolves to directly
 *
 * Everything else (an element or property read, a parameter, any other call) is unknown. */
import * as ts from "../ts7/adapter.js";
import { isJsSourceFile } from "../program.js";
import { DYN, type IrType } from "../../ir/ir.js";
import { checkedJsdocEnabled } from "../browser-target.js";

let flag: boolean | undefined;
/** Whether the JavaScript boundary rule is on: SCRIPTC_JS_SPECULATIVE_TYPES=1, or experimentalCheckedJsdoc, whose
 * untyped compile it is (checked-jsdoc.ts). */
export function jsSpeculativeTypes(): boolean {
  return (flag ??= process.env["SCRIPTC_JS_SPECULATIVE_TYPES"] === "1") || checkedJsdocEnabled();
}

export type ScalarKind = "number" | "string" | "boolean" | "unit";
type Kinds = ReadonlySet<ScalarKind>;

const NUMBER: Kinds = new Set(["number"]);
const STRING: Kinds = new Set(["string"]);
const BOOLEAN: Kinds = new Set(["boolean"]);
const UNIT: Kinds = new Set(["unit"]);

/** The scalar kinds an IR type's representation holds, or null when it is not a scalar representation. */
export function scalarKindsOf(t: IrType, arms: (unionId: string) => readonly IrType[] | undefined): Set<ScalarKind> | null {
  const one = (a: IrType): ScalarKind | null =>
    a.kind === "f64" ? "number" : a.kind === "string" ? "string" : a.kind === "bool" ? "boolean" :
    a.kind === "undefinedT" || a.kind === "nullT" ? "unit" : null;
  const list = t.kind === "union" ? arms(t.unionId) : [t];
  if (!list) return null;
  const out = new Set<ScalarKind>();
  for (const a of list) { const k = one(a); if (k === null) return null; out.add(k); }
  return out;
}

const union = (a: Kinds | null, b: Kinds | null): Kinds | null => a === null || b === null ? null : new Set([...a, ...b]);
const is = (a: Kinds | null, k: ScalarKind): boolean => a !== null && a.size === 1 && a.has(k);
const within = (a: Kinds | null, allowed: Kinds): boolean => a !== null && [...a].every((k) => allowed.has(k));

/** `source`: what an opaque write takes its value from (a destructured value, a for-of list, the object of a for-in). */
interface Write { kind: "assign" | "compound" | "opaque"; op?: ts.SyntaxKind; value?: ts.Expression; target?: ts.Expression; source?: ts.Expression; keys?: boolean }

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
const COMPARISON = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.LessThanToken, ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.LessThanEqualsToken, ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.InKeyword, ts.SyntaxKind.InstanceOfKeyword,
]);

/** The value-flow proof over one program's checker. */
export class SurelyKinds {
  private readonly writes = new WeakMap<ts.SourceFile, Map<ts.Symbol, Write[]>>();
  /** Results proved without assuming anything still in progress (false results are always kept). */
  private readonly bindingMemo = new Map<ts.Symbol, Kinds | null>();
  private readonly returnMemo = new Map<ts.Node, Kinds | null>();
  private readonly inProgress = new Map<unknown, Kinds>();
  private assumed = 0;

  /** roots: bindings proved by the caller (a checked-JSDoc typed clone's trusted parameters, checked-jsdoc.ts), with
   * their kinds. A proof with roots is its own instance, so its results never reach the rootless proof. */
  constructor(private readonly checker: ts.TypeChecker, private readonly roots: ReadonlyMap<ts.Symbol, Kinds> | null = null) {}

  /** Whether every value `decl` returns is of one of `allowed`'s kinds. */
  returnsWithin(decl: ts.SignatureDeclaration, allowed: Kinds): boolean {
    return within(this.top(() => this.returnKinds(decl, allowed), this.returnMemo, decl), allowed);
  }

  /** Whether every value written to the binding `name` names is of one of `allowed`'s kinds. */
  bindingWithin(name: ts.Identifier, allowed: Kinds, trustInitializer = false): boolean {
    const sym = this.checker.getSymbolAtLocation(name);
    if (!sym) return false;
    if (!trustInitializer) return within(this.top(() => this.bindingKinds(sym, allowed), this.bindingMemo, sym), allowed);
    this.trusted.add(sym);
    try { return within(this.top(() => this.bindingKinds(sym, allowed), null, sym), allowed); } finally { this.trusted.delete(sym); }
  }
  /** Bindings whose initializer the caller already proved (by its lowered type). */
  private readonly trusted = new Set<ts.Symbol>();

  /** The kinds `e` surely evaluates to, or null. */
  exprKinds(e: ts.Expression, hint: Kinds = NUMBER): Kinds | null {
    return this.top(() => this.expr(e, hint), null, null);
  }

  private top<K>(run: () => Kinds | null, memo: Map<K, Kinds | null> | null, key: K): Kinds | null {
    if (memo?.has(key)) return memo.get(key)!;
    const before = this.assumed;
    const out = run();
    if (memo && (out === null || this.assumed === before)) memo.set(key, out);
    return out;
  }

  private expr(e: ts.Expression, hint: Kinds): Kinds | null {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    if (ts.isNumericLiteral(e)) return NUMBER;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isTemplateExpression(e)) return STRING;
    if (e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword) return BOOLEAN;
    if (e.kind === ts.SyntaxKind.NullKeyword || ts.isVoidExpression(e)) return UNIT;
    if (ts.isTypeOfExpression(e)) return STRING;
    if (ts.isPrefixUnaryExpression(e)) {
      if (e.operator === ts.SyntaxKind.ExclamationToken) return BOOLEAN;
      if (e.operator === ts.SyntaxKind.PlusToken) return NUMBER;
      if (e.operator === ts.SyntaxKind.MinusToken || e.operator === ts.SyntaxKind.TildeToken) return is(this.expr(e.operand, NUMBER), "number") ? NUMBER : null;
      // ++x / --x: the binding's own kind decides (a BigInt binding stays a BigInt).
      return null;
    }
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (COMPARISON.has(op)) return BOOLEAN;
      if (op === ts.SyntaxKind.CommaToken) return this.expr(e.right, hint);
      if (op === ts.SyntaxKind.EqualsToken) return this.expr(e.right, hint);
      if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken)
        return union(this.expr(e.left, hint), this.expr(e.right, hint));
      const binary = COMPOUND_TO_BINARY.get(op) ?? op;
      return this.binary(binary, () => this.expr(e.left, NUMBER), () => this.expr(e.right, NUMBER));
    }
    if (ts.isConditionalExpression(e)) return union(this.expr(e.whenTrue, hint), this.expr(e.whenFalse, hint));
    if (ts.isIdentifier(e)) {
      if (e.text === "undefined" || e.text === "NaN" || e.text === "Infinity") {
        const sym = this.checker.getSymbolAtLocation(e);
        const decl = sym ? this.checker.valueDeclarationOf(sym) : undefined;
        if (!decl || !isJsSourceFile(decl.getSourceFile()) && decl.getSourceFile().isDeclarationFile) return e.text === "undefined" ? UNIT : NUMBER;
      }
      const sym = this.checker.getSymbolAtLocation(e);
      return sym ? this.bindingKinds(sym, hint) : null;
    }
    if (ts.isPropertyAccessExpression(e) && e.name.text === "length" && is(this.expr(e.expression, STRING), "string")) return NUMBER;
    if (ts.isCallExpression(e)) return this.call(e, hint);
    return null;
  }

  private binary(op: ts.SyntaxKind, left: () => Kinds | null, right: () => Kinds | null): Kinds | null {
    if (op === ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken) return NUMBER;
    if (op === ts.SyntaxKind.PlusToken) {
      const l = left(), r = right();
      if (is(l, "string") || is(r, "string")) return STRING;
      return is(l, "number") && is(r, "number") ? NUMBER : null;
    }
    if (NUMERIC_BINARY.has(op)) return is(left(), "number") || is(right(), "number") ? NUMBER : null;
    return null;
  }

  private call(e: ts.CallExpression, hint: Kinds): Kinds | null {
    const callee = e.expression;
    const globalDecl = (id: ts.Identifier): boolean => {
      const sym = this.checker.getSymbolAtLocation(id);
      const decls = sym ? this.checker.declarationsOf(sym) : [];
      return decls.length > 0 && decls.every((d) => d.getSourceFile().isDeclarationFile && !isJsSourceFile(d.getSourceFile()));
    };
    if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "Math" && globalDecl(callee.expression)) return NUMBER;
    if (ts.isIdentifier(callee) && globalDecl(callee)) {
      if (callee.text === "Number" || callee.text === "parseInt" || callee.text === "parseFloat") return NUMBER;
      if (callee.text === "String") return STRING;
      if (callee.text === "Boolean" || callee.text === "isNaN" || callee.text === "isFinite") return BOOLEAN;
    }
    if (!ts.isIdentifier(callee)) return null;
    const sym = this.checker.getSymbolAtLocation(callee);
    const decl = sym ? this.checker.valueDeclarationOf(sym) : undefined;
    if (!decl || !ts.isFunctionDeclaration(decl) || !isJsSourceFile(decl.getSourceFile()) || decl.asteriskToken ||
        decl.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) return null;
    // A function declaration's name is a binding too: a reassigned one may be any callable.
    if (this.writesOf(sym!).length > 0) return null;
    return this.returnKinds(decl, hint);
  }

  private returnKinds(decl: ts.SignatureDeclaration, hint: Kinds): Kinds | null {
    if (this.returnMemo.has(decl)) return this.returnMemo.get(decl)!;
    const pending = this.inProgress.get(decl);
    if (pending) { this.assumed++; return pending; }
    const body = (decl as ts.FunctionLikeDeclaration).body;
    if (!body) return null;
    this.inProgress.set(decl, hint);
    try {
      if (!ts.isBlock(body)) return this.expr(body as ts.Expression, hint);
      let out: Kinds | null = new Set();
      let fallsOff = true;
      const visit = (n: ts.Node): void => {
        if (out === null || ts.isFunctionLike(n) || ts.isClassLikeDeclaration(n)) return;
        if (ts.isReturnStatement(n)) out = union(out, n.expression ? this.expr(n.expression, hint) : UNIT);
        ts.forEachChild(n, visit);
      };
      ts.forEachChild(body, visit);
      const last = body.statements.nodes[body.statements.nodes.length - 1];
      if (last && (ts.isReturnStatement(last) || ts.isThrowStatement(last))) fallsOff = false;
      return fallsOff ? union(out, UNIT) : out;
    } finally {
      this.inProgress.delete(decl);
    }
  }

  private bindingKinds(sym: ts.Symbol, hint: Kinds): Kinds | null {
    const root = this.roots?.get(sym);
    if (root !== undefined) return root;
    if (this.bindingMemo.has(sym) && !this.trusted.has(sym)) return this.bindingMemo.get(sym)!;
    const pending = this.inProgress.get(sym);
    if (pending) { this.assumed++; return pending; }
    const decls = this.checker.declarationsOf(sym);
    const decl = this.checker.valueDeclarationOf(sym);
    if (!decl || decls.length !== 1) return null;
    if (!isJsSourceFile(decl.getSourceFile())) {
      // TypeScript enforces its declarations' types.
      if (!ts.isVariableDeclaration(decl) && !ts.isParameter(decl)) return null;
      const f = this.checker.getTypeOfSymbol(sym).flags;
      return f & ts.TypeFlags.NumberLike ? NUMBER : f & ts.TypeFlags.StringLike ? STRING : f & ts.TypeFlags.BooleanLike ? BOOLEAN : null;
    }
    if (!ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) return null;
    // for (x of / in ...) declarations take any element.
    const list = decl.parent;
    if (list && ts.isVariableDeclarationList(list) && list.parent && (ts.isForOfStatement(list.parent) || ts.isForInStatement(list.parent))) return null;
    this.inProgress.set(sym, hint);
    try {
      let out: Kinds | null = this.trusted.has(sym) ? new Set() : decl.initializer ? this.expr(decl.initializer, hint) : UNIT;
      for (const w of this.writesOf(sym)) {
        if (out === null) break;
        if (w.kind === "opaque") return null;
        if (w.kind === "assign") { out = union(out, this.expr(w.value!, hint)); continue; }
        const op = w.op!;
        if (op === ts.SyntaxKind.BarBarEqualsToken || op === ts.SyntaxKind.AmpersandAmpersandEqualsToken || op === ts.SyntaxKind.QuestionQuestionEqualsToken) {
          out = union(out, this.expr(w.value!, hint)); continue;
        }
        if (op === ts.SyntaxKind.PlusPlusToken || op === ts.SyntaxKind.MinusMinusToken) {
          // ++ keeps a number a number and a BigInt a BigInt; under the hypothesis the binding holds numbers.
          out = union(out, is(this.inProgress.get(sym) ?? null, "number") ? NUMBER : null); continue;
        }
        const binary = COMPOUND_TO_BINARY.get(op);
        const self = this.inProgress.get(sym)!;
        out = union(out, binary === undefined ? null : this.binary(binary, () => self, () => this.expr(w.value!, NUMBER)));
      }
      return out;
    } finally {
      this.inProgress.delete(sym);
    }
  }

  /** Every write to `sym` in its declaring file (an ES binding is never written from another module). */
  writesOf(sym: ts.Symbol): readonly Write[] {
    const decl = this.checker.valueDeclarationOf(sym);
    if (!decl) return [];
    const sf = decl.getSourceFile();
    let table = this.writes.get(sf);
    if (!table) {
      const t = new Map<ts.Symbol, Write[]>();
      table = t;
      const note = (id: ts.Node, w: Write): void => {
        if (!ts.isIdentifier(id)) return;
        const s = this.checker.getSymbolAtLocation(id);
        if (!s) return;
        let list = t.get(s);
        if (!list) t.set(s, list = []);
        list.push(w);
      };
      const opaquePattern = (p: ts.Node, source: ts.Expression, keys = false): void => {
        if (ts.isIdentifier(p)) { note(p, { kind: "opaque", source, keys }); return; }
        ts.forEachChild(p, (child) => opaquePattern(child, source, keys));
      };
      const visit = (n: ts.Node): void => {
        if (ts.isBinaryExpression(n)) {
          const op = n.operatorToken.kind;
          let left: ts.Expression = n.left;
          while (ts.isParenthesizedExpression(left)) left = left.expression;
          if (op === ts.SyntaxKind.EqualsToken) {
            if (ts.isIdentifier(left)) note(left, { kind: "assign", value: n.right });
            else if (ts.isArrayLiteralExpression(left) || ts.isObjectLiteralExpression(left)) opaquePattern(left, n.right);
          } else if (op >= ts.SyntaxKind.FirstCompoundAssignment && op <= ts.SyntaxKind.LastCompoundAssignment && ts.isIdentifier(left)) {
            note(left, { kind: "compound", op, value: n.right });
          }
        } else if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
            (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)) {
          let operand: ts.Expression = n.operand;
          while (ts.isParenthesizedExpression(operand)) operand = operand.expression;
          note(operand, { kind: "compound", op: n.operator });
        } else if ((ts.isForOfStatement(n) || ts.isForInStatement(n)) && !ts.isVariableDeclarationList(n.initializer)) {
          opaquePattern(n.initializer, n.expression, ts.isForInStatement(n));
        } else if (ts.isFunctionDeclaration(n) && n.name) {
          // A same-name function declaration or a later var redeclaration is a write the scan cannot follow.
        }
        ts.forEachChild(n, visit);
      };
      visit(sf);
      this.writes.set(sf, table);
    }
    return table.get(sym) ?? [];
  }
}

/** The JavaScript returns rule: a JavaScript function without a TypeScript annotation whose checker return maps to
 * a scalar representation keeps it only when every value it returns is surely of one of its kinds; otherwise its
 * return is dyn. JSDoc tags do not count as annotations. Answers the type to use. */
export function jsSpeculativeReturn(
  proof: SurelyKinds,
  decl: ts.SignatureDeclaration,
  mapped: IrType,
  arms: (unionId: string) => readonly IrType[] | undefined,
): IrType | null {
  if (!jsSpeculativeTypes() || !isJsSourceFile(decl.getSourceFile())) return null;
  if (decl.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) || (decl as ts.FunctionLikeDeclaration).asteriskToken) return null;
  const allowed = scalarKindsOf(mapped, arms);
  if (allowed === null) return null;
  return proof.returnsWithin(decl, allowed) ? null : DYN;
}

const proofs = new WeakMap<ts.TypeChecker, SurelyKinds>();
let rootedProof: SurelyKinds | null = null;
/** The proof for a checker (one per program), or the rooted proof of the checked-JSDoc typed clone lowering now. */
export function surelyKindsFor(checker: ts.TypeChecker): SurelyKinds {
  if (rootedProof !== null) return rootedProof;
  let p = proofs.get(checker);
  if (!p) proofs.set(checker, p = new SurelyKinds(checker));
  return p;
}

/** Runs `body` with a proof whose roots are `roots` (checked-jsdoc.ts: a typed clone's trusted parameters). */
export function withRootedProof<T>(checker: ts.TypeChecker, roots: ReadonlyMap<ts.Symbol, ScalarKind>, body: () => T): T {
  const was = rootedProof;
  rootedProof = new SurelyKinds(checker, new Map([...roots].map(([sym, kind]) => [sym, new Set([kind]) as Kinds])));
  try { return body(); } finally { rootedProof = was; }
}

/** The JavaScript bindings rule: a JavaScript variable keeps a scalar representation only when its initializer's lowered
 * value is not dyn (`init`, null when the caller has none) and every other write to it is surely of the
 * representation's kinds. JSDoc tags do not count. Answers whether the binding must be dyn instead. */
export function jsSpeculativeBindingIsDyn(
  proof: SurelyKinds,
  name: ts.Node,
  type: IrType,
  init: IrType | null,
  arms: (unionId: string) => readonly IrType[] | undefined,
): boolean {
  if (!jsSpeculativeTypes() || !ts.isIdentifier(name) || !isJsSourceFile(name.getSourceFile()) || type.kind === "dyn") return false;
  if (jsScalarArray(type, arms)) return true;
  const allowed = scalarKindsOf(type, arms);
  if (allowed === null) return false;
  if (init !== null && init.kind === "dyn") return true;
  return !proof.bindingWithin(name, allowed, init !== null);
}

/** Whether a JavaScript declaration's checker type (JSDoc included: tsgo reparses JSDoc tags into type nodes) is a
 * description only under SCRIPTC_JS_SPECULATIVE_TYPES=1. */
export function jsTypeIsDescription(node: ts.Node): boolean {
  return jsSpeculativeTypes() && isJsSourceFile(node.getSourceFile());
}

/** A JSDoc tag test that the JavaScript boundary rule turns off: under SCRIPTC_JS_SPECULATIVE_TYPES=1 a JSDoc type
 * is a description, so no declaration keeps a checked type because of it. */
export function jsDocTagged(tag: RegExp, text: string): boolean {
  return !jsSpeculativeTypes() && tag.test(text);
}

/** An array of scalars (or a tuple of them): JavaScript code can store any value in it. */
export function jsScalarArray(t: IrType, arms: (unionId: string) => readonly IrType[] | undefined): boolean {
  return t.kind === "array" && scalarKindsOf(t.elem, arms) !== null;
}

/** Whether a JavaScript slot of this type would refuse values: a scalar or an array of scalars. */
export function jsDescribedStorage(t: IrType, arms: (unionId: string) => readonly IrType[] | undefined): boolean {
  return scalarKindsOf(t, arms) !== null || jsScalarArray(t, arms);
}

/** Whether the contextual type of a literal comes from a JavaScript declaration (a JSDoc parameter or property type):
 * a description, which must not decide a TypeScript literal's representation either. Covers a literal passed as an
 * argument and one nested as a property of an object literal that is itself so placed. */
export function jsContextualDescription(checker: ts.TypeChecker, expr: ts.Expression): boolean {
  if (!jsSpeculativeTypes()) return false;
  let node: ts.Node = expr;
  while (node.parent && ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isPropertyAssignment(parent) && parent.initializer === node && ts.isObjectLiteralExpression(parent.parent)) {
    const ctx = checker.getContextualType(parent.parent);
    const name = ts.isIdentifier(parent.name) || ts.isStringLiteral(parent.name) ? parent.name.text : null;
    const prop = ctx && name !== null ? checker.getPropertyOfType(ctx, name) : undefined;
    if (prop && checker.declarationsOf(prop).some((d) => isJsSourceFile(d.getSourceFile()))) return true;
    return jsContextualDescription(checker, parent.parent);
  }
  if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.arguments?.nodes.some((a) => a === node)) {
    const sig = checker.getResolvedSignature(parent);
    const decl = sig ? checker.signatureDeclaration(sig) : undefined;
    return decl !== undefined && isJsSourceFile(decl.getSourceFile());
  }
  return false;
}
