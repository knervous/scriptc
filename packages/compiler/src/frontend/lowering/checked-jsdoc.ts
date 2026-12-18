/* Checked JSDoc (experimentalCheckedJsdoc, browser target; private design note DESIGN-checked-jsdoc-1130).
 *
 * With the option on, every JSDoc type in JavaScript is a description (the untyped compile is the
 * SCRIPTC_JS_SPECULATIVE_TYPES lowering, js-speculative-types.ts): no JavaScript declaration keeps a checked type
 * because of its JSDoc, so no JavaScript value is refused by a type JavaScript never enforced.
 *
 * A JavaScript function declaration F is VERIFIED when the compile's own checker (checkJs) reports no diagnostic in
 * its span, its file is checked, its body suppresses no diagnostic (@ts-ignore, @ts-expect-error) and it has the
 * simple shape this pass handles: not async, not a generator, not generic, identifier parameters with no default,
 * rest or `?`, no `arguments`, `this` (a method's receiver is its own), `super` or `new.target`, no nested function or
 * class, and a bounded size. A method is an instance method of a class declaration; its receiver is the first
 * parameter of both versions. A parameter of a verified F
 * is TRUSTED when its JSDoc type is number, string or boolean, or one class the program's JavaScript declares (each a
 * type with an exact run-time test that converts nothing and runs no user code: for a class, that the value is a
 * compiled instance of it or of a subclass, so its fields and methods are the class's) and the body never writes it.
 *
 * A verified F with a trusted parameter gets a typed clone F%t: the same declaration lowered a second time with the
 * trusted parameters at their JSDoc types, which also root the surely-kind proof (a binding initialized from them,
 * the returns built from them). Everything else in the clone follows the speculative rules. F itself is lowered
 * untyped and keeps everything a function value has (identity, prototype, length, name, properties); its body starts
 * with the entry check: when every trusted argument is of its type (dynTest: no conversion, no user code), F returns
 * what F%t returns for them; otherwise its untyped body runs. F%t is never a value.
 *
 * A direct call of F whose trusted arguments the compiler already holds at their types (a verified caller: the
 * checker proved the call and the representation proves the values) calls F%t (rewriteCheckedJsdocCalls). Every
 * other call reaches F's entry check.
 *
 * Decisions read only the declaration, its file's diagnostics and the declaration's own syntax, so they do not
 * depend on which other roots a batched program has. */
import * as ts from "../ts7/adapter.js";
import { checkedJsdocEnabled } from "../browser-target.js";
import { isJsSourceFile } from "../program.js";
import { bodyReadsArguments } from "../arguments-usage.js";
import { withRootedProof, type ScalarKind } from "./js-speculative-types.js";
import { BOOL, DYN, STRING, typeKey, type IrExpr, type IrFunction, type IrStmt, type IrType } from "../../ir/ir.js";
import { PoisonError, type Lowerer } from "./lowerer.js";
import type { ParamShape } from "./call-signatures.js";
import { transformStmtList } from "../../ir/traverse.js";

export const TYPED_CLONE_SUFFIX = "%t";

/** What a trusted parameter is: a scalar kind, or "class" (one JavaScript class, instances of its subclasses included). */
export type TrustedKind = ScalarKind | "class";

/** Module globals whose type was decided at registration (lower-modules.ts collectGlobals), before any body read them:
 * by the JavaScript boundary rule, or made dyn as an untyped JavaScript binding. Their declaration statement does not
 * decide again. */
export const boundaryDecidedGlobals = new WeakSet<object>();
/** Small and medium bodies: a clone of a large one costs more code than its types save. */
const MAX_NODES = 1500;

/** The trusted parameters of the typed clone lowering now, by kind (paramShape reads them). */
let typedPass: ReadonlyMap<ts.ParameterDeclaration, TrustedKind> | null = null;

/** Whether `param` is a trusted parameter of the typed clone lowering now: its JSDoc type is its type. */
export function checkedJsdocTrustedParam(param: ts.ParameterDeclaration): boolean {
  return typedPass !== null && typedPass.has(param);
}

/** A trusted class parameter's type in the typed clone: an instance of its class, which the entry check proved (the
 * browser target's rule that JavaScript objects stay untyped is for values no check has seen). Null for any other
 * parameter. */
export function checkedJsdocClassParamType(lowerer: Lowerer, param: ts.ParameterDeclaration): IrType | null {
  if (typedPass?.get(param) !== "class") return null;
  // A JavaScript class has no static mapping of its checker type: its compiled class is the declaration's own.
  const symbol = lowerer.typeOf(param.name).getSymbol();
  const decl = symbol ? lowerer.checker.declarationsOf(symbol).find((d) => ts.isClassDeclaration(d)) as ts.ClassDeclaration | undefined : undefined;
  if (!decl) return null;
  const className = lowerer.classNamer(decl);
  return lowerer.classes.has(className) ? { kind: "object", className } : null;
}

/** Per program: each checked file's diagnostics by start, and each declaration's plan. */
interface State {
  diagStarts: Map<ts.SourceFile, number[] | null>;
  plans: Map<ts.Node, Map<ts.ParameterDeclaration, TrustedKind> | null>;
}
const states = new WeakMap<ts.Program, State>();
const stateOf = (program: ts.Program): State => {
  let s = states.get(program);
  if (!s) states.set(program, s = { diagStarts: new Map(), plans: new Map() });
  return s;
};

/** The starts of `sf`'s diagnostics, or null when checkJs does not check the file (its zero diagnostics prove nothing). */
function diagnosticStarts(program: ts.Program, sf: ts.SourceFile): number[] | null {
  const state = stateOf(program);
  if (state.diagStarts.has(sf)) return state.diagStarts.get(sf)!;
  const header = sf.text.slice(0, 4096);
  const checkJs = program.getCompilerOptions().checkJs === true;
  const checked = /@ts-nocheck\b/.test(sf.text) ? false : checkJs || /\/\/\s*@ts-check\b/.test(header);
  const out = checked
    ? [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)].map((d) => (d as { pos?: number; start?: number }).pos ?? (d as { start?: number }).start ?? 0)
    : null;
  state.diagStarts.set(sf, out);
  return out;
}

const KIND_OF_FLAGS: [number, ScalarKind][] = [
  [ts.TypeFlags.Number, "number"], [ts.TypeFlags.String, "string"], [ts.TypeFlags.Boolean, "boolean"],
];

/** The trusted parameters of `decl` by kind, or null when it is not verified (or trusts nothing). */
export function checkedJsdocPlan(lowerer: Lowerer, decl: ts.FunctionDeclaration | ts.MethodDeclaration): Map<ts.ParameterDeclaration, TrustedKind> | null {
  if (!checkedJsdocEnabled()) return null;
  const state = stateOf(lowerer.program);
  if (state.plans.has(decl)) return state.plans.get(decl)!;
  const plan = planOf(lowerer, decl);
  state.plans.set(decl, plan);
  return plan;
}

/** Whether `t` is the instance type of one non-generic class a JavaScript file of the program declares. */
function jsClassInstanceType(lowerer: Lowerer, t: ts.Type): boolean {
  if (t.isUnionType() || (t.flags & ts.TypeFlags.Object) === 0) return false;
  const symbol = t.getSymbol();
  if (!symbol) return false;
  const classes = lowerer.checker.declarationsOf(symbol).filter((d) => ts.isClassDeclaration(d));
  if (classes.length !== 1 || !isJsSourceFile(classes[0]!.getSourceFile()) || (classes[0] as ts.ClassDeclaration).typeParameters) return false;
  return lowerer.checker.getDeclaredTypeOfSymbol(symbol) === t;
}

function planOf(lowerer: Lowerer, decl: ts.FunctionDeclaration | ts.MethodDeclaration): Map<ts.ParameterDeclaration, TrustedKind> | null {
  const sf = decl.getSourceFile();
  if (!isJsSourceFile(sf) || !decl.body || !decl.name || decl.typeParameters || decl.asteriskToken) return null;
  // A method: an instance method of a class declaration, whose receiver both versions take as their first parameter.
  const method = ts.isMethodDeclaration(decl);
  if (method && (!ts.isClassDeclaration(decl.parent) || decl.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.StaticKeyword) ||
      !ts.isIdentifier(decl.name))) return null;
  if (decl.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) return null;
  if (decl.parameters.nodes.length === 0) return null;
  for (const p of decl.parameters.nodes) if (!ts.isIdentifier(p.name) || p.dotDotDotToken || p.initializer || p.questionToken) return null;
  if (bodyReadsArguments(decl)) return null;
  // The span's own text: a suppression comment hides a diagnostic the rule would count.
  const start = decl.getStart(sf), end = decl.getEnd();
  if (/@ts-(?:ignore|expect-error)\b/.test(sf.text.slice(decl.getFullStart(), end))) return null;
  // Shape: no `this`, no nested function or class, bounded size.
  let nodes = 0, shapeOk = true;
  const params = new Set(decl.parameters.nodes.map((p) => lowerer.checker.getSymbolAtLocation(p.name)));
  const written = new Set<ts.Symbol | undefined>();
  const note = (target: ts.Node): void => {
    if (ts.isIdentifier(target)) { const s = lowerer.checker.getSymbolAtLocation(target); if (params.has(s)) written.add(s); return; }
    // A destructuring target: every identifier inside it may be written.
    target.forEachChild(note);
  };
  const visit = (n: ts.Node): void => {
    if (!shapeOk) return;
    if (++nodes > MAX_NODES) { shapeOk = false; return; }
    // `this`, `super` and `new.target` belong to F's own invocation, which the clone does not have.
    if ((n.kind === ts.SyntaxKind.ThisKeyword && !method) || n.kind === ts.SyntaxKind.SuperKeyword || ts.isMetaProperty(n)) { shapeOk = false; return; }
    if (n !== decl && (ts.isFunctionLike(n) || ts.isClassDeclaration(n) || ts.isClassExpression(n))) { shapeOk = false; return; }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) note(n.left);
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)) note(n.operand);
    if ((ts.isForOfStatement(n) || ts.isForInStatement(n)) && !ts.isVariableDeclarationList(n.initializer)) note(n.initializer);
    n.forEachChild(visit);
  };
  decl.body.forEachChild(visit);
  if (!shapeOk) return null;
  // Zero diagnostics in the span, from a file checkJs checks.
  const starts = diagnosticStarts(lowerer.program, sf);
  if (starts === null || starts.some((pos) => pos >= start && pos < end)) return null;
  const out = new Map<ts.ParameterDeclaration, TrustedKind>();
  for (const p of decl.parameters.nodes) {
    if (!p.type) continue; // no JSDoc type (tsgo reparses a @param type into the parameter's type)
    const sym = lowerer.checker.getSymbolAtLocation(p.name);
    if (!sym || written.has(sym)) continue;
    const t = lowerer.checker.getTypeOfSymbol(sym);
    const kind = KIND_OF_FLAGS.find(([flag]) => (t.flags & flag) !== 0 && (t.flags & ~flag & ~ts.TypeFlags.Union) === 0)?.[1];
    if (kind === undefined) {
      if (jsClassInstanceType(lowerer, t)) out.set(p, "class");
      continue;
    }
    if (kind === "boolean" ? lowerer.checker.typeToString(t) !== "boolean" : (t.flags & ts.TypeFlags.Union) !== 0) continue;
    out.set(p, kind);
  }
  return out.size > 0 ? out : null;
}

/** Runs `body` as the typed clone's lowering of `decl`: its trusted parameters take their JSDoc types and root the proof. */
export function withTypedPass<T>(lowerer: Lowerer, plan: Map<ts.ParameterDeclaration, TrustedKind>, body: () => T): T {
  const was = typedPass;
  typedPass = plan;
  // A class parameter roots no scalar proof: its type is its own.
  const roots = new Map<ts.Symbol, ScalarKind>();
  for (const [p, kind] of plan) { const s = lowerer.checker.getSymbolAtLocation(p.name); if (s && kind !== "class") roots.set(s, kind); }
  try { return withRootedProof(lowerer.checker, roots, body); } finally { typedPass = was; }
}

const TEST_OF: Record<ScalarKind, "number" | "string" | "boolean" | "undefined"> = { number: "number", string: "string", boolean: "boolean", unit: "undefined" };

/** Whether the typed clone's parameter and return types are ones the entry check and the call rewrite handle: each
 * trusted parameter at its scalar type or as an instance of its class, every other parameter as F takes it, and a
 * return F's return holds. `kinds`: the trusted parameters' kinds, in `trustedAt`'s order. */
export function typedCloneFits(fn: IrFunction, clone: IrFunction, trustedAt: readonly number[], kinds: readonly TrustedKind[]): boolean {
  if (fn.params.length !== clone.params.length) return false;
  const scalar = (t: IrType): boolean => t.kind === "f64" || t.kind === "string" || t.kind === "bool";
  for (let i = 0; i < fn.params.length; i++) {
    const a = fn.params[i]!.type, b = clone.params[i]!.type, at = trustedAt.indexOf(i);
    if (at >= 0) { if (a.kind !== "dyn" || !(kinds[at] === "class" ? b.kind === "object" : scalar(b))) return false; }
    else if (JSON.stringify(a) !== JSON.stringify(b)) return false;
  }
  const r = fn.returnType, rc = clone.returnType;
  return JSON.stringify(r) === JSON.stringify(rc) || r.kind === "dyn" && (scalar(rc) || rc.kind === "object");
}

/** F's entry check, put before its body: when every trusted argument has its type, the typed clone's result. */
export function entryCheck(fn: IrFunction, clone: IrFunction, trustedAt: readonly number[], kinds: readonly TrustedKind[]): IrStmt {
  const loc = fn.loc;
  const ref = (i: number): IrExpr => ({ kind: "varRef", localId: fn.params[i]!.localId, type: fn.params[i]!.type, loc });
  // A class parameter: a compiled instance of the class or of a subclass (one subtype test).
  const tests = trustedAt.map((i, k) => (kinds[k] === "class"
    ? { kind: "libCall", fn: "dyn.classInstanceOf", args: [ref(i), { kind: "strLit", value: typeKey(clone.params[i]!.type), type: STRING, loc }], type: BOOL, loc }
    : { kind: "dynTest", test: TEST_OF[kinds[k] as ScalarKind], value: ref(i), type: BOOL, loc }) as IrExpr);
  const cond = tests.reduce((acc, t) => ({ kind: "logical", op: "&&", left: acc, right: t, type: BOOL, loc }) as IrExpr);
  const args = fn.params.map((_, i) => trustedAt.includes(i) ? { kind: "dynCheck", value: ref(i), type: clone.params[i]!.type, loc } as IrExpr : ref(i));
  const call: IrExpr = { kind: "call", callee: clone.name, args, type: clone.returnType, loc };
  const then: IrStmt[] = clone.returnType.kind === "void"
    ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }]
    : [{ kind: "return", value: toType(call, fn.returnType, loc), loc }];
  return { kind: "if", cond, then, else_: [], loc } as IrStmt;
}

function toType(e: IrExpr, to: IrType, loc: IrExpr["loc"]): IrExpr {
  if (JSON.stringify(e.type) === JSON.stringify(to)) return e;
  return { kind: "dynFrom", value: e, type: DYN, loc } as IrExpr;
}

/** A clone's record: F's name, the clone's name, the trusted positions and F's return type. */
export interface TypedClone { fn: string; clone: string; trustedAt: number[]; cloneParams: IrType[]; fnReturn: IrType; cloneReturn: IrType }

/** Lowers `decl` again as F's typed clone (`lowerTyped`, given the typed pass's parameter shapes and return type) and
 * puts F's entry check before F's body. `receiver`: F's IR parameters start with a receiver the declaration does not
 * list (a method's `this`). Nothing changes when the clone does not lower cleanly or its signature is not one the
 * entry check takes. */
export function addTypedClone(lowerer: Lowerer, decl: ts.FunctionDeclaration | ts.MethodDeclaration, fn: IrFunction,
    plan: Map<ts.ParameterDeclaration, TrustedKind>, receiver: boolean,
    lowerTyped: (params: ParamShape[], returnType: IrType) => IrFunction | null): void {
  const diagsBefore = lowerer.diags.length, fencesBefore = lowerer.runtimeFences.length;
  let clone: IrFunction | null = null;
  try {
    clone = withTypedPass(lowerer, plan, () => {
      const params = lowerer.paramShapes(decl.parameters.nodes);
      // An untyped return (`any`, the page value) that F answers as a checked
      // value (a JavaScript method returning a widened field: F's return is
      // dyn) is the clone's too, so the clone answers what F answers.
      const declared = lowerer.declaredReturnType(decl, decl.name ?? decl);
      const returnType = declared.kind === "jsval" && fn.returnType.kind === "dyn" ? DYN : declared;
      if (lowerer.diags.length > diagsBefore) return null;
      return lowerTyped(params, returnType);
    });
  } catch (e) {
    if (!(e instanceof PoisonError)) throw e;
    clone = null;
  }
  const clean = lowerer.diags.length === diagsBefore && lowerer.runtimeFences.length === fencesBefore;
  lowerer.diags.length = diagsBefore;
  lowerer.runtimeFences.length = fencesBefore;
  if (!clone || !clean) return;
  const offset = receiver ? 1 : 0;
  const trustedAt = decl.parameters.nodes.flatMap((p, i) => plan.has(p) ? [i + offset] : []);
  const kinds = trustedAt.map((i) => plan.get(decl.parameters.nodes[i - offset]!)!);
  if (!typedCloneFits(fn, clone, trustedAt, kinds)) return;
  delete (clone as { ownsPrototype?: unknown }).ownsPrototype;
  if (fn.sourceName !== undefined) clone.sourceName = fn.sourceName;
  fn.body = [entryCheck(fn, clone, trustedAt, kinds), ...fn.body];
  lowerer.liftedFns.push(clone);
  typedClonesOf(lowerer).set(fn.name, {
    fn: fn.name, clone: clone.name, trustedAt, cloneParams: clone.params.map((p) => p.type), fnReturn: fn.returnType, cloneReturn: clone.returnType,
  });
}

const clonesByLowerer = new WeakMap<Lowerer, Map<string, TypedClone>>();
/** This lowering's typed clones by F's name. */
export function typedClonesOf(lowerer: Lowerer): Map<string, TypedClone> {
  let m = clonesByLowerer.get(lowerer);
  if (!m) clonesByLowerer.set(lowerer, m = new Map());
  return m;
}

/** The argument the typed clone takes for `a` when the compiler holds it at `to` already (else null). */
function heldAt(a: IrExpr, to: IrType): IrExpr | null {
  if (a.kind === "dynFrom" && JSON.stringify(a.value.type) === JSON.stringify(to) && a.value.kind !== "dynCheck") return a.value;
  return null;
}

/** Calls of a verified function whose trusted arguments the compiler holds at their types call the typed clone. */
export function rewriteCheckedJsdocCalls(functions: IrFunction[], clones: ReadonlyMap<string, TypedClone>): void {
  if (clones.size === 0) return;
  for (const f of functions) {
    f.body = transformStmtList(f.body, {
      stmt: (s) => s,
      expr: (e) => {
        if (e.kind !== "call") return e;
        const c = clones.get(e.callee);
        if (!c || e.args.length !== c.cloneParams.length) return e;
        const args: IrExpr[] = [];
        for (let i = 0; i < e.args.length; i++) {
          if (!c.trustedAt.includes(i)) { args.push(e.args[i]!); continue; }
          const held = heldAt(e.args[i]!, c.cloneParams[i]!);
          if (held === null) return e;
          args.push(held);
        }
        const call: IrExpr = { kind: "call", callee: c.clone, args, type: c.cloneReturn, loc: e.loc };
        if (c.cloneReturn.kind === "void") return e.type.kind === "void" ? call : e;
        return toType(call, e.type, e.loc);
      },
    });
  }
}
