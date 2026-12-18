// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import type { ScrDiagnostic } from "../../diagnostics/diagnostic.js";
import { declareTypedArguments } from "./typed-arguments.js";
import { declareArgumentCount } from "./argument-counts.js";
import { dynUndefinedExpr, varRef } from "../../ir/build.js";
import { everyStmtList, transformStmtList } from "../../ir/traverse.js";
import { bindingNeverReassigned } from "./binding-analysis.js";
import { declareContextLocal, type FnCtx } from "./function-context.js";
import { isErrorFirstErrorType } from "./builtins/arguments.js";
import { InternalCompilerError } from "../../errors.js";
import { noteCrashSite } from "../../diagnostics/crash-site.js";
import * as ts from "../ts7/adapter.js";
import { isRebindableFunction, isRebindableFunctionSymbol } from "./rebindable-functions.js";
import { bodyReadsArguments } from "../arguments-usage.js";
import type { Lowerer } from "./lowerer.js";
import {
  BOOL,
  DYN,
  type IrExpr,
  type IrFunction,
  type IrLocal,
  type IrParam,
  type IrStmt,
  type IrType,
  type SrcLoc,
  VOID,
  canBoxFuncIntoDyn,
  funcHiddenParamCount,
  typeEquals,
  typeKey,
} from "../../ir/ir.js";
import { defersRefusals, isJsSourceFile, locOf } from "../program.js";
import { isIslandSubclassDecl } from "../../node-islands/boundary.js";
import { returnsIslandValue } from "./lower-node-island.js";
import {
  PoisonError,
  jsFuncNameOf,
  jsMethodNameOf,
  jsLengthOf,
  newFnCtx,
} from "./lowerer.js";
import { enforceLibBoundary, lowerSurplusCalls } from "./lib-boundary.js";
import { returnsOnlyThis } from "./lower-classes.js";
import { declSymbolOf } from "./lower-modules.js";
import {
  hasExplicitJsDocReturn,
  producesConstructor,
  resolveInferredReturn,
  appendImplicitUndefinedReturn,
  blockBodyOf,
  checkedUndefinedResult,
  returnsDeclaredUndefined,
} from "./function-returns.js";
import {
  generatorMeta,
  generatorParamsBindAtCall,
  isThisParameter,
  holdsReceiver,
  type FnSig,
  lambdaSignature,
  type ParamShape,
} from "./call-signatures.js";
import { slotSignatureAdoption } from "./slot-signatures.js";
import { isStrictCode } from "./strict-mode.js";
import { lowerSloppyGlobalReceiver } from "./lower-global-value.js";
import { noteObjectMethodName } from "./function-names.js";
import { functionReadsOwnReceiver as readsOwnReceiver } from "./receiver-reads.js";
import { noteFunctionSourceNode } from "./function-source-text.js";
import {
  nativeDyn,
  browserTarget,
  tsUntyped,
  wasmGcLaneTarget,
  wasmGcEmitterTarget,
} from "../browser-target.js";
import { ERASED } from "../type-mapper.js";
import { checkedJsdocPlan, addTypedClone, TYPED_CLONE_SUFFIX } from "./checked-jsdoc.js";
import { retrying } from "./expressions/untyped-retry.js";
import {
  bindingGenericFnNodeOf,
  type GenericFnInfo,
  keyofConstrainedTypeParams,
  inferTypeParamBindings,
} from "./generic-functions.js";
import { predeclareForwardFnDecl } from "./lower-stmts.js";

/** Whether `node` is the executor `new Promise(executor)` runs. */
function isPromiseExecutorLambda(lowerer: Lowerer, node: ts.FunctionLikeDeclaration): boolean {
  const parent = node.parent;
  return (
    (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    parent !== undefined &&
    ts.isNewExpression(parent) &&
    parent.arguments?.nodes[0] === node &&
    lowerer.isStdlibGlobal(parent.expression, "Promise")
  );
}

/** Save the call-site receiver before defaults or body effects. Escaping
 * arrows capture this binding instead of reading a later call's receiver. */
function declareCallReceiver(
  lowerer: Lowerer,
  node: ts.FunctionLikeDeclaration,
  generator: boolean,
): IrStmt {
  const receiver = lowerer.declareThis(DYN);
  const loc = locOf(node);
  const bound: IrExpr = {
    kind: "libCall",
    fn: generator ? "dyn.generatorThis" : "dyn.this",
    args: [],
    type: DYN,
    loc,
  };
  // A sloppy-mode function's `this` is the global object when it is called
  // with undefined or null. The function's own body decides its mode. (Not on
  // the WasmGC emitter, which has no global.native: the fork's receiver is the
  // one the call passed.)
  const sloppy =
    !wasmGcEmitterTarget() && !ts.isArrowFunction(node) && node.body !== undefined && !isStrictCode(node.body);
  return {
    kind: "varDecl",
    localId: receiver.id,
    init: sloppy
      ? {
          kind: "nullish",
          left: bound,
          right: lowerSloppyGlobalReceiver(lowerer, node, loc),
          type: DYN,
          loc,
        }
      : bound,
    loc,
  };
}

/** A class member's `this` is the instance (or the class value) its own
 * lowering binds; lowerLambda must not shadow it with a call receiver. */
function isClassMember(node: ts.FunctionLikeDeclaration): boolean {
  const parent = node.parent;
  return parent !== undefined && (ts.isClassDeclaration(parent) || ts.isClassExpression(parent));
}

/** Remove the receiver declaration when no lookup of `this` reached it:
 * the parameters, the body and nested arrows never read it, so the entry
 * does not read the call-site receiver. */
function dropUnreadReceiver(ctx: FnCtx, prologue: IrStmt[], receiver: IrStmt | null): void {
  if (receiver === null || receiver.kind !== "varDecl" || ctx.thisRead) return;
  const at = prologue.indexOf(receiver);
  if (at < 0) return;
  prologue.splice(at, 1);
  const local = ctx.locals.findIndex((l) => l.id === receiver.localId);
  if (local >= 0) ctx.locals.splice(local, 1);
  ctx.thisLocal = null;
}

/** True when the identifier resolves (through import aliases) to a
 * top-level function declaration of ANY program file (not merely a
 * same-named local shadowing one). Functions declared directly in a
 * FLATTENED namespace block count — splitFiles hoisted them into the
 * same collection lists top-level declarations ride. */
export function isTopLevelFnSymbol(lowerer: Lowerer, ident: ts.Identifier): boolean {
  const symbol = lowerer.resolveValueSymbol(ident);
  // A reassigned JavaScript declaration is read through its module global.
  if (isRebindableFunctionSymbol(lowerer, symbol ?? undefined)) return false;
  if (symbol && lowerer.staticCallables.get(symbol)?.kind === "declared-function") return true;
  const decl = symbol ? symbol.declarations[0] : undefined;
  return (
    !!decl &&
    ts.isFunctionDeclaration(decl) &&
    (ts.isSourceFile(decl.parent) ||
      (decl.parent !== undefined && lowerer.nsBlocks.get(decl.parent) === "flattened"))
  );
}

/** One generic function declaration nested in a function body, as its enclosing frame lowered it: an instance per
   * instantiation the enclosing function calls, each a closure over that frame held in its own local. */
interface NestedGenericTable {
  /** The enclosing function's context the instance locals live in (a later lowering of the same body builds anew). */
  ctx: FnCtx;
  /** Binding key → the instance's local (keyed in the frame's scope by a synthetic symbol) and its parameter shapes. */
  byKey: Map<string, { key: ts.Symbol; params: ParamShape[] }>;
  /** Each call site the prescan saw → its binding key. */
  byCall: Map<ts.CallExpression, string>;
  /** Binding keys whose instance did not compile → its type arguments as written (its refusal is reported there). */
  failed?: Map<string, string>;
  /** Each reference that passes the function as a value where a signature is expected → its binding key. */
  byRef?: Map<ts.Identifier, string>;
}
const nestedGenericTables = new WeakMap<Lowerer, Map<ts.FunctionDeclaration | ts.VariableDeclaration, NestedGenericTable>>();
/** The nested generic declaration whose instance is lowering: lambdaSignature admits its type parameters (bound). */
export let nestedGenericInstanceDecl: ts.Node | null = null;

/** A generic function declared inside a function (`function sample<T>(values: T[], value: T)` in a UI renderer's
   * createRuntime): it captures the enclosing frame, so it has no module-level home to monomorphize into. Every call of
   * it in the enclosing scope is found up front, its type arguments inferred exactly as a top-level generic call's
   * (inferTypeParamBindings), and each distinct instantiation lowers here as its own closure, the type parameters bound
   * while its signature and body lower, held in a local of the enclosing frame. Calls then call that local
   * (lowerNestedGenericCall). A use of the function other than a call, and a call from its own body to another
   * instantiation, stay refused. */
function lowerNestedGenericFunctionDecl(lowerer: Lowerer, stmt: ts.FunctionDeclaration & { name: ts.Identifier }): IrStmt {
  const symbol = declSymbolOf(lowerer, stmt);
  if (!symbol) lowerer.unsupported("SC1090", stmt, "this function form");
  return lowerNestedGeneric(lowerer, stmt, stmt, stmt.name, symbol, stmt);
}

/** A generic arrow or function expression bound by a `const` inside a function (`const mandatory = <T>(what: string,
   * make: () => T): T => ...` in a UI renderer's instrument pass): its instances as lowerNestedGenericFunctionDecl's,
   * from the declaration on (a const is not hoisted). */
export function lowerNestedGenericBinding(lowerer: Lowerer, decl: ts.VariableDeclaration & { name: ts.Identifier }, fnNode: ts.ArrowFunction | ts.FunctionExpression): IrStmt {
  const symbol = lowerer.checker.getSymbolAtLocation(decl.name);
  const statement = decl.parent?.parent;
  if (!symbol || !statement || !ts.isVariableStatement(statement)) lowerer.unsupported("SC1090", decl, "this binding form");
  return lowerNestedGeneric(lowerer, decl, fnNode, decl.name, symbol, statement);
}

/** True when `decl` is a const binding of a generic arrow or function expression inside a function. */
export function isNestedGenericBinding(decl: ts.Node): decl is ts.VariableDeclaration & { name: ts.Identifier } {
  if (!ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name) || bindingGenericFnNodeOf(decl) === null) return false;
  if ((ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const) === 0) return false;
  for (let n: ts.Node | undefined = decl.parent; n !== undefined && !ts.isSourceFile(n); n = n.parent) if (ts.isFunctionLike(n)) return true;
  return false;
}

/** The one key a keyof-constrained type parameter is bound to, spelled for an instance key; "*" when it is not one. */
function literalKeyOf(bound: ts.Type | undefined): string {
  return bound?.isStringLiteralType() ? JSON.stringify(bound.value) : bound?.isNumberLiteralType() ? String(bound.value) : "*";
}

function lowerNestedGeneric(lowerer: Lowerer, key: ts.FunctionDeclaration | ts.VariableDeclaration,
  stmt: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression, nameNode: ts.Identifier, symbol: ts.Symbol,
  statement: ts.Statement): IrStmt {
  const loc = locOf(statement);
  const name = nameNode.text;
  const typeParams = stmt.typeParameters!.nodes.map((tp) => {
    const sym = lowerer.checker.getSymbolAtLocation(tp.name);
    if (!sym) lowerer.unsupported("SC1090", stmt, "this function form");
    return sym;
  });
  const info: GenericFnInfo = { decl: stmt, baseName: name, qualifiedName: name, typeParams, instances: new Map() };
  let entry: (typeof lowerer.activeStmtLists)[number] | undefined;
  for (let i = lowerer.activeStmtLists.length - 1; i >= 0; i--) {
    const candidate = lowerer.activeStmtLists[i]!;
    if (candidate.ctx === lowerer.ctx && candidate.stmts.includes(statement)) { entry = candidate; break; }
  }
  if (!entry) throw new InternalCompilerError("lowerer bug: nested generic declaration has no active statement list");
  // The calls: every reference in the declaring scope, outside the function's own body (a self call there is the
  // selfRef of the instance that makes it).
  const calls: ts.CallExpression[] = [];
  const refs: ts.Identifier[] = [];
  const visit = (n: ts.Node): void => {
    if (n === stmt.body) return;
    if (ts.isIdentifier(n) && n !== nameNode && lowerer.resolveValueSymbol(n) === symbol) {
      // A value use where a signature is expected (`push(key, value, apply, json)`) instantiates by that signature
      // (contextualValueBindings); other value uses are refused where they lower (lowerIdentifier).
      if (ts.isCallExpression(n.parent) && n.parent.expression === n) calls.push(n.parent);
      else refs.push(n);
    }
    ts.forEachChild(n, visit);
  };
  if (statement.parent) visit(statement.parent);
  const table: NestedGenericTable = { ctx: lowerer.ctx, byKey: new Map(), byCall: new Map() };
  let tables = nestedGenericTables.get(lowerer);
  if (!tables) nestedGenericTables.set(lowerer, (tables = new Map()));
  tables.set(key, table);
  const keyofTps = keyofConstrainedTypeParams(lowerer, info);
  const pending = new Map<string, { bindings: Map<ts.Symbol, IrType>; tsBindings: Map<ts.Symbol, ts.Type>; text: string }>();
  for (const call of calls) {
    const rsig = lowerer.checker.getResolvedSignature(call);
    if (!rsig || rsig.getParameters().length !== stmt.parameters.nodes.length) lowerer.unsupported("SC1090", call, "this call form");
    const tsBindings = new Map<ts.Symbol, ts.Type>();
    const bindings = inferTypeParamBindings(lowerer, call, info, rsig, tsBindings);
    // A type parameter constrained by keyof has an instance per literal key, as at top level.
    const key = typeParams.map((tp) => { const t = bindings.get(tp); return (t ? typeKey(t) : "?") + (keyofTps.has(tp) ? `@${literalKeyOf(tsBindings.get(tp))}` : ""); }).join(",");
    table.byCall.set(call, key);
    if (!pending.has(key)) {
      const text = `<${typeParams.map((tp) => { const t = bindings.get(tp); return t ? lowerer.fmt(t) : "?"; }).join(", ")}>`;
      pending.set(key, { bindings, tsBindings, text });
    }
  }
  for (const ref of refs) {
    const found = contextualValueBindings(lowerer, ref, stmt, typeParams);
    if (!found) continue;
    const key = typeParams.map((tp) => typeKey(found.bindings.get(tp)!) + (keyofTps.has(tp) ? `@${literalKeyOf(found.tsBindings.get(tp))}` : "")).join(",");
    (table.byRef ??= new Map()).set(ref, key);
    if (!pending.has(key)) pending.set(key, { ...found, text: `<${typeParams.map((tp) => lowerer.fmt(found.bindings.get(tp)!)).join(", ")}>` });
  }
  const out: IrStmt[] = [];
  let ordinal = 0;
  for (const [key, { bindings, tsBindings, text }] of pending) {
    const prevBindings = lowerer.typeParamBindings, prevTs = lowerer.typeParamTsBindings;
    const prevContext = lowerer.instantiationContext, prevDecl = nestedGenericInstanceDecl;
    lowerer.typeParamBindings = new Map([...(prevBindings ?? []), ...bindings]);
    lowerer.typeParamTsBindings = new Map([...(prevTs ?? []), ...tsBindings]);
    lowerer.instantiationContext = `instantiating '${name}' with ${text}`;
    nestedGenericInstanceDecl = stmt;
    try {
      const { shapes, funcType } = lambdaSignature(lowerer, stmt);
      const instanceName = `${name}%${ordinal++}`;
      const keySymbol = { escapedName: instanceName, name: instanceName, flags: 0 } as unknown as ts.Symbol;
      const local = declareContextLocal(lowerer.ctx, instanceName, funcType, true, keySymbol, undefined);
      // Declared before the body lowers, as lowerNestedFunctionDecl does: a sibling may capture the slot.
      entry.out.push({ kind: "varDecl", localId: local.id, init: null, loc });
      let init: IrExpr;
      try {
        init = lowerer.lowerLambda(stmt);
      } catch (err) {
        // One instantiation that does not compile (its refusal is reported) leaves the others: only its calls fail.
        if (!(err instanceof PoisonError) || pending.size === 1) throw err;
        (table.failed ??= new Map()).set(key, text);
        continue;
      }
      if (init.type.kind === "func" && !typeEquals(local.type, init.type)) local.type = init.type;
      out.push({ kind: "assign", localId: local.id, value: init, loc });
      table.byKey.set(key, { key: keySymbol, params: shapes });
    } finally {
      lowerer.typeParamBindings = prevBindings;
      lowerer.typeParamTsBindings = prevTs;
      lowerer.instantiationContext = prevContext;
      nestedGenericInstanceDecl = prevDecl;
    }
  }
  return { kind: "block", body: out, loc };
}

/** The type arguments a nested generic function takes where it is passed as a value into a slot whose signature is
   * known (`same: (a: T, b: T) => boolean` given `json = <T>(a: T, b: T) => ...`): each type parameter that types one of
   * the function's parameters directly (`a: T`) is that parameter's type in the slot's one call signature. Null when the
   * slot has no single signature or a type parameter is not found so. */
function contextualValueBindings(lowerer: Lowerer, ref: ts.Identifier, decl: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
  typeParams: ts.Symbol[]): { bindings: Map<ts.Symbol, IrType>; tsBindings: Map<ts.Symbol, ts.Type> } | null {
  // An argument of a call: its parameter in the call's resolved (instantiated) signature, since the contextual type
  // of an argument to a generic call still names the callee's own type parameters.
  let slot: ts.Type | undefined;
  const call = ref.parent;
  if (call && ts.isCallExpression(call) && call.expression !== ref) {
    const index = call.arguments.nodes.indexOf(ref);
    const params = index >= 0 ? lowerer.checker.getResolvedSignature(call)?.getParameters() : undefined;
    if (params && index < params.length) slot = lowerer.checker.getTypeOfSymbol(params[index]!);
  }
  slot ??= lowerer.checker.getContextualType(ref);
  const sigs = slot ? lowerer.checker.getCallSignatures(slot) : [];
  if (sigs.length !== 1) return null;
  const slotParams = sigs[0]!.getParameters();
  const bindings = new Map<ts.Symbol, IrType>(), tsBindings = new Map<ts.Symbol, ts.Type>();
  decl.parameters.nodes.forEach((p, i) => {
    const t = p.type;
    if (!t || !ts.isTypeReferenceNode(t) || t.typeArguments || !ts.isIdentifier(t.typeName) || i >= slotParams.length) return;
    const tp = lowerer.checker.getSymbolAtLocation(t.typeName);
    if (!tp || !typeParams.includes(tp) || tsBindings.has(tp)) return;
    const tsType = lowerer.checker.getTypeOfSymbol(slotParams[i]!);
    const irType = lowerer.mapTypeOf(tsType);
    if (!irType) return;
    tsBindings.set(tp, tsType);
    bindings.set(tp, irType);
  });
  return typeParams.every((tp) => bindings.has(tp)) ? { bindings, tsBindings } : null;
}

/** A nested generic function passed as a value where its instance for the slot's signature was lowered
   * (contextualValueBindings): that instance's local. Null otherwise. */
export function lowerNestedGenericValue(lowerer: Lowerer, expr: ts.Identifier): IrExpr | null {
  const symbol = lowerer.resolveValueSymbol(expr);
  const decl = symbol ? symbol.valueDeclaration : undefined;
  const table = decl ? nestedGenericTables.get(lowerer)?.get(decl as ts.FunctionDeclaration | ts.VariableDeclaration) : undefined;
  if (!table || !lowerer.fnStack.includes(table.ctx)) return null;
  const key = table.byRef?.get(expr);
  const instance = key === undefined ? undefined : table.byKey.get(key);
  if (!instance) return null;
  const local = lowerer.resolveKey(instance.key);
  if (!local || local.type.kind !== "func") return null;
  return { kind: "varRef", localId: local.id, type: local.type, loc: locOf(expr) };
}

/** A call of a generic function nested in a function body: a call of the instance closure its binding key names
   * (lowerNestedGenericFunctionDecl), lowering the declaration first when the call comes before it (JS hoists it).
   * Null when the callee is no such function. */
export function lowerNestedGenericCall(lowerer: Lowerer, expr: ts.CallExpression & { expression: ts.Identifier }): IrExpr | null {
  const symbol = lowerer.resolveValueSymbol(expr.expression);
  const decl = symbol ? symbol.valueDeclaration : undefined;
  if (!symbol || !decl) return null;
  if (!(ts.isFunctionDeclaration(decl) && decl.typeParameters && decl.body && !lowerer.isTopLevelFnSymbol(expr.expression)) && !isNestedGenericBinding(decl)) return null;
  const live = (): NestedGenericTable | undefined => {
    const table = nestedGenericTables.get(lowerer)?.get(decl);
    return table && lowerer.fnStack.includes(table.ctx) ? table : undefined;
  };
  let table = live();
  if (!table && ts.isFunctionDeclaration(decl) && predeclareForwardFnDecl(lowerer, symbol)) table = live();
  const name = decl.name && ts.isIdentifier(decl.name) ? decl.name.text : "?";
  if (!table) lowerer.unsupported("SC1090", expr, `this call of the generic nested function '${name}'`);
  const key = table.byCall.get(expr);
  const instance = key === undefined ? undefined : table.byKey.get(key);
  const failed = key === undefined ? undefined : table.failed?.get(key);
  if (!instance && failed !== undefined) lowerer.unsupported("SC1090", expr, `a call of the generic nested function '${name}' instantiated with ${failed}, which does not compile (its refusal is reported at the declaration),`);
  if (!instance) lowerer.unsupported("SC1090", expr, `a call of the generic nested function '${name}' from its own body with other type arguments`);
  const local = lowerer.resolveKey(instance.key);
  if (!local || local.type.kind !== "func") throw new InternalCompilerError(`lowerer bug: no instance local for '${name}'`);
  const loc = locOf(expr);
  const args = lowerer.completeArgs(expr.arguments.nodes, instance.params, loc, expr);
  return { kind: "callValue", callee: { kind: "varRef", localId: local.id, type: local.type, loc }, args, type: local.type.ret, loc };
}

/** Nested `function name(...) {...}`: declare the mutable function binding
 * before lowering its body, then initialize it with the lifted closure.
 * The early declaration is observable only when another nested closure
 * captures the binding: its box must exist before either side of a mutual
 * recursion cycle builds its closure. Forward source references use the
 * same split declaration/assignment through predeclareForwardFnDecl.
 * Self-references inside the body lower to `selfRef`, not a capture: a box
 * holding its own closure would be an RC cycle. */
export function lowerNestedFunctionDecl(lowerer: Lowerer, stmt: ts.FunctionDeclaration): IrStmt {
  if (!stmt.name) lowerer.unsupported("SC1090", stmt, "anonymous function declarations");
  if (stmt.typeParameters?.nodes.length)
    return lowerNestedGenericFunctionDecl(lowerer, stmt as ts.FunctionDeclaration & { name: ts.Identifier });
  const { funcType } = lowerer.lambdaSignature(stmt);
  // A declaration the enclosing code reassigns is an ordinary mutable
  // binding the assignment can replace with any function: its storage is
  // checked-dynamic, and every call goes through that storage.
  const rebindable = isRebindableFunction(lowerer, stmt);
  // Function declaration bindings are mutable in JavaScript. More
  // importantly, putting the empty slot into the owning statement list
  // BEFORE lowerLambda lets a sibling lowered from that body capture this
  // local's eventual box. The local object may become boxed while either
  // body lowers; backends inspect its final shape when emitting varDecl.
  const local = lowerer.declareLocal(stmt.name, stmt.name.text, rebindable ? DYN : funcType, true);
  let declared = false;
  for (let i = lowerer.activeStmtLists.length - 1; i >= 0; i--) {
    const entry = lowerer.activeStmtLists[i]!;
    if (entry.ctx !== lowerer.ctx || !entry.stmts.includes(stmt)) continue;
    entry.out.push({ kind: "varDecl", localId: local.id, init: null, loc: locOf(stmt) });
    declared = true;
    break;
  }
  if (!declared) {
    throw new InternalCompilerError(
      "lowerer bug: nested function declaration has no active statement list",
    );
  }
  const lowered = lowerer.lowerLambda(stmt);
  const init = rebindable ? lowerer.coerceInto(stmt, lowered, DYN) : lowered;
  // Body inference may settle a JS return differently from the initial
  // checker signature. Publish that same ABI on the hoisted binding and
  // every mutable capture of it before callers are lowered.
  if (init.type.kind === "func" && !typeEquals(local.type, init.type)) {
    local.type = init.type;
    for (const fn of lowerer.liftedFns)
      for (const capture of fn.captures ?? []) {
        if (capture.localId === local.id) capture.type = init.type;
      }
  }
  if (!rebindable && init.kind === "closure")
    lowerer.ctx.localClosureFunctions.set(local.id, init.fnName);
  return { kind: "assign", localId: local.id, value: init, loc: locOf(stmt) };
}

/** A `.then`/`.catch` handler (arrow or function expression) whose result is a promise on some paths and a plain value
   * on others (`idle.then(outcome => outcome.kind === "rejected" ? loss : outcome)`, a UI renderer's device teardown): under
   * native dyn it returns that value untyped, and the derived promise adopts it as JavaScript adopts any thenable. */
  export function thenHandlerMixedResult(lowerer: Lowerer, node: ts.Node): boolean {
    if (!(ts.isArrowFunction(node) || ts.isFunctionExpression(node)) || node.type || !nativeDyn() || !browserTarget()) return false;
    const call = node.parent;
    if (!call || !ts.isCallExpression(call) || !call.arguments.nodes.includes(node as ts.Expression) || !ts.isPropertyAccessExpression(call.expression)) return false;
    const member = call.expression.name.text;
    if (member !== "then" && member !== "catch") return false;
    const signatures = lowerer.checker.getCallSignatures(lowerer.typeOf(node));
    if (signatures.length !== 1) return false;
    const parts = ts.constituentTypes(lowerer.checker.getReturnTypeOfSignature(signatures[0]!));
    const isPromise = (t: ts.Type): boolean => t.getSymbol()?.name === "Promise";
    return parts.some(isPromise) && parts.some((t) => !isPromise(t));
  }

/** Install the hidden arguments binding, or clone a source rest pack
 * when the body reads arguments separately. Never alias those two arrays. */
function declareFunctionArguments(
  lowerer: Lowerer,
  node: ts.SignatureDeclaration,
  shapes: readonly ParamShape[],
  params: IrParam[],
  prologue: IrStmt[],
  loc: SrcLoc,
  receivesArgumentsSlot: boolean,
): void {
  if (receivesArgumentsSlot) {
    const local = lowerer.declareHiddenLocal("%arguments", DYN);
    params.push({ localId: local.id, name: "%arguments", type: DYN });
    lowerer.ctx.argumentsLocal = local;
  }
  if (
    !ts.isArrowFunction(node) &&
    shapes.length === 1 &&
    shapes[0]?.mode === "dynRest" &&
    bodyReadsArguments(node)
  ) {
    const local = lowerer.declareHiddenLocal("%arguments", DYN);
    prologue.push({
      kind: "varDecl",
      localId: local.id,
      init: {
        kind: "dynInvoke",
        recv: varRef(params[0]!.localId, DYN, loc),
        method: "slice",
        calleeName: "Array.prototype.slice",
        args: [],
        type: DYN,
        loc,
      },
      loc,
    });
    lowerer.ctx.argumentsLocal = local;
  }
}

/** The type parameters a lambda without its own takes from a generic
 * contextual signature, unbound in the current scope. */
function contextualTypeParameterSymbols(
  lowerer: Lowerer,
  node: ts.ArrowFunction | ts.FunctionExpression,
): ts.Symbol[] {
  const signatures = lowerer.checker.getCallSignatures(lowerer.typeOf(node));
  if (signatures.length !== 1) return [];
  const symbols: ts.Symbol[] = [];
  for (const parameter of signatures[0]!.getTypeParameters()) {
    const symbol = parameter.getSymbol();
    if (!symbol || lowerer.typeParamBindings?.has(symbol)) return [];
    symbols.push(symbol);
  }
  return symbols;
}

/** True when the arrow is the callee of a call: it runs where the call
 * appears, not later, when whoever received it invokes it. */
function invokedOnTheSpot(node: ts.ArrowFunction): boolean {
  let callee: ts.Node = node;
  for (let parent = callee.parent; parent; callee = parent, parent = parent.parent) {
    if (
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isTypeAssertion(parent) ||
      ts.isSatisfiesExpression(parent) ||
      ts.isNonNullExpression(parent)
    )
      continue;
    return ts.isCallExpression(parent) && parent.expression === callee;
  }
  return false;
}

/** True when a nested function in `node` reads the function expression's
 * own name. The body's direct reads lower to `selfRef` (the running
 * closure), which a nested closure cannot use: its running closure is its
 * own. Those reads need a binding to capture, so the name is materialized
 * as a local initialized from the enclosing `selfRef`.
 *
 * Only a function expression needs this: a declaration's name is an
 * ordinary binding of the enclosing scope, and nested declarations
 * predeclare theirs. Reads that alias the name (import aliases, shorthand
 * properties) resolve through the checker like every other reference. */
function nestedSelfNameRead(
  lowerer: Lowerer,
  node: ts.FunctionExpression,
  symbol: ts.Symbol,
): boolean {
  const name = node.name;
  if (name === undefined) return false;
  let found = false;
  ts.walkPreorder(node, (n) => {
    if (found || !ts.isIdentifier(n) || n.text !== name.text || n === name) return;
    // A read in the function's own body scope reaches the running
    // closure; only one behind a nested function needs the binding.
    let nested = false;
    for (let cur = n.parent; cur !== undefined && cur !== node; cur = cur.parent) {
      if (ts.isFunctionLike(cur)) {
        nested = true;
        break;
      }
    }
    if (!nested) return;
    let target =
      ts.isShorthandPropertyAssignment(n.parent) && n.parent.name === n
        ? lowerer.checker.getShorthandAssignmentValueSymbol(n.parent)
        : lowerer.checker.getSymbolAtLocation(n);
    if (target !== undefined && (target.flags & ts.SymbolFlags.Alias) !== 0)
      target = lowerer.checker.getAliasedSymbol(target);
    if (target === symbol) found = true;
  });
  return found;
}

/** The type-parameter bindings a generic arrow's contextual signature fixes: each parameter spelled `T` (or `T | undefined`
 * / `T | null`) takes the contextual parameter's type (less its nullish part). Null unless every type parameter binds
 * and maps. */
function contextualGenericBindings(
  lowerer: Lowerer,
  node: ts.ArrowFunction | ts.FunctionExpression,
): { bindings: Map<ts.Symbol, IrType>; tsBindings: Map<ts.Symbol, ts.Type> } | null {
  const contextual = lowerer.checker.getContextualType(node);
  if (!contextual) return null;
  const signatures = lowerer.checker.getCallSignatures(contextual);
  if (signatures.length !== 1) return null;
  const contextParams = signatures[0]!.getParameters();
  const typeParams = (node.typeParameters?.nodes ?? []).map((tp) => lowerer.checker.getSymbolAtLocation(tp.name));
  if (typeParams.some((tp) => tp === undefined)) return null;
  const tsBindings = new Map<ts.Symbol, ts.Type>();
  const typeParamOf = (typeNode: ts.TypeNode): ts.Symbol | undefined => {
    if (!ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName) || typeNode.typeArguments)
      return undefined;
    const symbol = lowerer.checker.getSymbolAtLocation(typeNode.typeName);
    return typeParams.find((tp) => tp === symbol);
  };
  node.parameters.nodes.forEach((param, i) => {
    const contextParam = contextParams[i];
    if (!param.type || !contextParam) return;
    const actual = lowerer.checker.getTypeOfSymbol(contextParam);
    const direct = typeParamOf(param.type);
    if (direct && !tsBindings.has(direct)) {
      tsBindings.set(direct, actual);
      return;
    }
    if (ts.isUnionTypeNode(param.type)) {
      const others = param.type.types.nodes.filter((t) => typeParamOf(t) === undefined);
      const tp = param.type.types.nodes.map(typeParamOf).find((t) => t !== undefined);
      const nullishOnly = others.every(
        (t) =>
          t.kind === ts.SyntaxKind.UndefinedKeyword ||
          (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword),
      );
      if (tp && nullishOnly && !tsBindings.has(tp)) tsBindings.set(tp, lowerer.checker.getNonNullableType(actual));
    }
  });
  const bindings = new Map<ts.Symbol, IrType>();
  for (const tp of typeParams) {
    const bound = tsBindings.get(tp!);
    const mapped = bound ? lowerer.mapTypeOf(bound) : null;
    if (!mapped) return null;
    bindings.set(tp!, mapped);
  }
  return { bindings, tsBindings };
}

type LambdaNode =
  | ts.ArrowFunction
  | ts.FunctionExpression
  | ts.FunctionDeclaration
  | ts.MethodDeclaration
  | ts.GetAccessorDeclaration
  | ts.SetAccessorDeclaration;

/** Lifts an arrow function / function expression / nested declaration /
 * object-literal shorthand method to a module-level function and yields
 * the `closure` expression creating it. */
export function lowerLambda(
  lowerer: Lowerer,
  node: LambdaNode,
  checkedReceiver = false,
  intoDynamicValue = false,
): IrExpr {
  const typed = (): IrExpr => typedLambda(lowerer, node, checkedReceiver, intoDynamicValue);
  if (
    !tsUntyped() ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    isJsSourceFile(ts.getSourceFileOfNode(node))
  )
    return typed();
  // A function value keeps one signature: its own type parameters, and those of the signature it is written for
  // (`get: (key) => key.make()` for a `get<T>(key: Key<T>): T`), are untyped (experimentalTsUntyped).
  return retrying(lowerer, node, typed, () => {
    const own = (node.typeParameters?.nodes ?? []).map((tp) => lowerer.checker.getSymbolAtLocation(tp.name));
    const context = ts.isFunctionDeclaration(node)
      ? undefined
      : ts.isMethodDeclaration(node)
        ? lowerer.typeOf(node.name)
        : lowerer.checker.getContextualType(node);
    const signatures = context
      ? (context.isUnionType() ? ts.constituentTypes(context) : [context]).flatMap((type) =>
          lowerer.checker.getCallSignatures(type),
        )
      : [];
    const bound = lowerer.typeParamBindings;
    const open = [
      ...own,
      ...signatures.flatMap((signature) => signature.getTypeParameters().map((type) => type.getSymbol())),
    ].filter((symbol): symbol is ts.Symbol => symbol !== undefined && !bound?.has(symbol));
    if (open.length === 0) return null;
    const previousDecl = nestedGenericInstanceDecl;
    lowerer.typeParamBindings = new Map([...(bound ?? []), ...open.map((symbol) => [symbol, ERASED] as const)]);
    nestedGenericInstanceDecl = node;
    try {
      return typed();
    } finally {
      lowerer.typeParamBindings = bound;
      nestedGenericInstanceDecl = previousDecl;
    }
  });
}

/** One typed lowering of a lambda (lowerLambda): every lambda outside the
 * untyped retry, and each attempt of that retry. */
function typedLambda(
  lowerer: Lowerer,
  node: LambdaNode,
  checkedReceiver: boolean,
  intoDynamicValue: boolean,
): IrExpr {
  // A generic arrow or function expression whose context instantiates it (`.filter(<T,>(entry: T | undefined): entry is
  // T => entry !== undefined)` in a UI renderer's instrument pass): one instance, its type parameters bound from the
  // contextual signature's parameter types.
  if (
    (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    node.typeParameters?.nodes.length &&
    nestedGenericInstanceDecl !== node
  ) {
    const bound = contextualGenericBindings(lowerer, node);
    if (bound) {
      const prevBindings = lowerer.typeParamBindings,
        prevTs = lowerer.typeParamTsBindings,
        prevDecl = nestedGenericInstanceDecl;
      lowerer.typeParamBindings = new Map([...(prevBindings ?? []), ...bound.bindings]);
      lowerer.typeParamTsBindings = new Map([...(prevTs ?? []), ...bound.tsBindings]);
      nestedGenericInstanceDecl = node;
      try {
        return typedLambda(lowerer, node, checkedReceiver, intoDynamicValue);
      } finally {
        lowerer.typeParamBindings = prevBindings;
        lowerer.typeParamTsBindings = prevTs;
        nestedGenericInstanceDecl = prevDecl;
      }
    }
  }
  // A generic lambda used as a value has no per-call instantiation: it
  // lowers once with its type parameters bound to `unknown`, the erased
  // instance JavaScript itself runs. An instance of a nested generic
  // function, or of a generic lambda its context instantiates, has its type
  // parameters bound already (nestedGenericInstanceDecl).
  if (
    node.typeParameters?.nodes.length &&
    !lowerer.erasingLambdas.has(node) &&
    nestedGenericInstanceDecl !== node
  ) {
    const previous = lowerer.typeParamBindings;
    const bindings = new Map(previous ?? []);
    for (const parameter of node.typeParameters.nodes) {
      const symbol = lowerer.checker.getSymbolAtLocation(parameter.name);
      if (symbol) bindings.set(symbol, DYN);
    }
    lowerer.typeParamBindings = bindings;
    lowerer.erasingLambdas.add(node);
    lowerer.erasingDepth++;
    try {
      return typedLambda(lowerer, node, checkedReceiver, intoDynamicValue);
    } finally {
      lowerer.erasingDepth--;
      lowerer.erasingLambdas.delete(node);
      lowerer.typeParamBindings = previous;
    }
  }
  // A lambda contextually typed by a GENERIC signature (`send: (m) => …`
  // for `send<T>(m: Msg<T>): string`) takes that signature's type
  // parameters as its own; it lowers once, erased, like a generic lambda.
  if (
    (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    !node.typeParameters?.nodes.length &&
    !lowerer.erasingLambdas.has(node)
  ) {
    const contextual = contextualTypeParameterSymbols(lowerer, node);
    if (contextual.length > 0) {
      const previous = lowerer.typeParamBindings;
      const bindings = new Map(previous ?? []);
      for (const symbol of contextual) bindings.set(symbol, DYN);
      lowerer.typeParamBindings = bindings;
      lowerer.erasingLambdas.add(node);
      lowerer.erasingDepth++;
      try {
        return typedLambda(lowerer, node, checkedReceiver, intoDynamicValue);
      } finally {
        lowerer.erasingDepth--;
        lowerer.erasingLambdas.delete(node);
        lowerer.typeParamBindings = previous;
      }
    }
  }
  const prepared =
    ts.isArrowFunction(node) || ts.isFunctionExpression(node)
      ? lowerer.preparedClassFactories.get(node)
      : undefined;
  if (prepared) return prepared;
  const loc = locOf(node);
  const signature = lowerer.lambdaSignature(node);
  const { shapes } = signature;
  let { funcType } = signature;
  // Reflected JS methods receive the caller's actual `this`, which may
  // be a Proxy or a descriptor-created object rather than the class.
  // Fluent methods must return that receiver without a class cast.
  if (
    ts.isMethodDeclaration(node) &&
    isJsSourceFile(ts.getSourceFileOfNode(node)) &&
    !node.type &&
    !node.asteriskToken &&
    !hasExplicitJsDocReturn(node) &&
    returnsOnlyThis(node)
  ) {
    funcType = {
      ...funcType,
      ret: funcType.ret.kind === "promise" ? { ...funcType.ret, inner: DYN } : DYN,
    };
  }
  // An ASYNC lambda whose signature answered a bare checked-dynamic result
  // (`retry(async () => loose())` against a library slot typed
  // `(...) => A | Promise<A>` with A = any — the union collapses to `any`):
  // calling it still produces a promise, so the value's result is
  // Promise<unknown>, the payload the dyn the body returns.
  if (
    funcType.ret.kind === "dyn" &&
    !ts.isAccessor(node) &&
    node.asteriskToken === undefined &&
    node.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true
  ) {
    funcType = { ...funcType, ret: { kind: "promise", inner: DYN } };
  }
  // A lambda IS a value: the completed-ABI rule applies at birth. The
  // contextual (target) type decides — `(x?: number) => void` may flow
  // into a slot annotated `(x: number | undefined) => void` (same ABI
  // signature), anything else is fenced. Object-literal shorthand methods
  // aren't expressions: their slot is the literal's, judged inside.
  // A nested function DECLARATION is not an expression either: lowering it
  // builds the body, not a value, and every value use re-runs the same
  // fence at the reference (identifiers.ts) with that use's own target
  // (a call, or `const g = f` under an annotated slot). Fencing it here
  // refused declarations that are only ever CALLED.
  // A member of a class that extends an island class (its constructor
  // included) is never a typed value either: lowerIslandSubclass boxes each
  // one into the checked-dynamic function the JavaScript class calls, with
  // the length Node reports for it, and that box completes omitted
  // arguments with undefined like any other checked-dynamic function, so a
  // boxable signature passes as it does under an 'any' slot.
  // A class member lowered for a checked-dynamic value (a class value's
  // property table holds every entry as one) is boxed at that store too, so
  // the same rule admits a signature whose optional or defaulted parameters
  // the box completes: the table holds the function Node holds, not a
  // refusal that would keep the whole class's statics fenced.
  const boxedAtBirth =
    ((ts.isMethodDeclaration(node) && isJsSourceFile(ts.getSourceFileOfNode(node))) ||
      isIslandSubclassDecl(node.parent) ||
      (intoDynamicValue && (ts.isMethodDeclaration(node) || ts.isAccessor(node)))) &&
    canBoxFuncIntoDyn(
      funcType,
      (id) => lowerer.shapes.get(id),
      (id) => lowerer.unions.get(id),
    );
  if (!ts.isFunctionDeclaration(node) && !boxedAtBirth)
    lowerer.requireExactArityValue(
      node,
      ts.isArrowFunction(node) ||
        ts.isFunctionExpression(node) ||
        (ts.isMethodDeclaration(node) && ts.isObjectLiteralExpression(node.parent))
        ? node
        : null,
      shapes,
      funcType,
    );
  // An error-first callback that reads its Buffer result: undefined on the
  // error path, as in Node.
  const undefinedResult = undefinedResultParam(
    lowerer,
    node,
    shapes,
    lowerer.errorFirstLiterals.has(node),
  );
  // A literal written into a slot of another signature takes that
  // signature as its ABI, so the value needs no adapter.
  const adoption = slotSignatureAdoption(lowerer, node, shapes, funcType);
  if (adoption) funcType = adoption.funcType;
  const nameIdent =
    !ts.isArrowFunction(node) && node.name && ts.isIdentifier(node.name) ? node.name : null;
  const baseName = nameIdent ? nameIdent.text : "";
  const fnName = lowerer.closureName(locOf(node), baseName ? `_${baseName}` : "");
  if (lowerer.nodeIslands !== null && returnsIslandValue(lowerer, node))
    lowerer.islandResultLambdas.add(fnName);
  // Named function expressions/declarations can self-reference by name; an
  // object-literal method's name is a PROPERTY, not a binding — no self.
  const selfSymbol =
    nameIdent && !ts.isMethodDeclaration(node) && !ts.isAccessor(node)
      ? (lowerer.checker.getSymbolAtLocation(nameIdent) ?? null)
      : null;

  // Async lambdas — object-literal async METHODS included (a method in
  // an object literal is a function value in a record field; no vtable
  // exists to dispatch through): the VALUE's type returns Promise<T>,
  // the lifted body returns the inner T (a `return v` fulfills with v).
  const isAsync =
    !ts.isAccessor(node) &&
    node.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) === true;
  const isGenerator = node.asteriskToken !== undefined;
  if (isAsync && !isGenerator && funcType.ret.kind !== "promise")
    lowerer.badType(node, lowerer.typeOf(node));
  // Generator lambdas (function* expressions and object-literal
  // *methods): the VALUE's type returns the generator; the lifted body
  // returns the TReturn channel (a `return v` is the done-value).
  if (
    isGenerator &&
    (funcType.ret.kind !== "generator" || (funcType.ret.async === true) !== isAsync)
  )
    lowerer.badType(node, lowerer.typeOf(node));
  let bodyReturn = isGenerator
    ? lowerer.genBodyReturnType(funcType.ret)
    : lowerer.bodyReturnType(isAsync, funcType.ret);

  const fnCtx = newFnCtx(true, selfSymbol, funcType, bodyReturn);
  if (lowerer.methodLambdasInProgress.has(node))
    lowerer.methodLambdasInProgress.set(node, { fnName, type: funcType, selfReads: 0 });
  const inferredSignature =
    isJsSourceFile(ts.getSourceFileOfNode(node)) && !node.type
      ? lowerer.checker.getSignatureFromDeclaration(node)
      : undefined;
  const returnsConstructor =
    inferredSignature &&
    producesConstructor(lowerer, lowerer.checker.getReturnTypeOfSignature(inferredSignature));
  if (
    isJsSourceFile(ts.getSourceFileOfNode(node)) &&
    !node.type &&
    !isAsync &&
    !isGenerator &&
    (bodyReturn.kind === "classval" ||
      bodyReturn.kind === "date" ||
      bodyReturn.kind === "symbol" ||
      bodyReturn.kind === "record" ||
      ((bodyReturn.kind === "dyn" || bodyReturn.kind === "func") && returnsConstructor))
  ) {
    fnCtx.inferReturn = { entries: [] };
  }
  fnCtx.inheritsArguments = ts.isArrowFunction(node);
  fnCtx.isAsync = isAsync;
  if (isGenerator && funcType.ret.kind === "generator") {
    fnCtx.generator = generatorMeta(lowerer, funcType.ret);
  }
  // A named function expression stays a pure `selfRef` while only its own
  // body reads the name. A nested function cannot read the running closure
  // through `selfRef`, so the name becomes one local of this body, filled
  // from the same `selfRef` at entry; nested functions then capture it like
  // any outer binding. The type settles here only when return inference is
  // off — an inferred return is settled after the body lowers, too late for
  // a local the body's nested functions already captured — so that rare
  // shape keeps its refusal.
  let selfDecl: IrStmt | null = null;
  if (
    selfSymbol !== null &&
    ts.isFunctionExpression(node) &&
    fnCtx.inferReturn === undefined &&
    nestedSelfNameRead(lowerer, node, selfSymbol)
  ) {
    const local = declareContextLocal(
      fnCtx,
      node.name!.text,
      funcType,
      false,
      selfSymbol,
      undefined,
    );
    selfDecl = {
      kind: "varDecl",
      localId: local.id,
      init: { kind: "selfRef", type: funcType, loc },
      loc,
    };
  }
  const diagsBefore = lowerer.diags.length;
  let typedRetry = false;
  lowerer.fnStack.push(fnCtx);
  try {
    const receiver =
      (checkedReceiver ||
        isJsSourceFile(ts.getSourceFileOfNode(node)) ||
        node.parameters.nodes.some(isThisParameter) ||
        // A function with its own `this` (a function expression or
        // declaration, an object-literal method) reads the receiver of the
        // call that runs it, as Node does: `o.m()`, `f.call(o)`,
        // `f.apply(o, …)` and `Reflect.apply(f, o, …)` bind it, and a bare
        // call leaves it undefined. A class member's `this` is its own
        // lowering's instance.
        (!isClassMember(node) && readsOwnReceiver(node))) &&
      !ts.isArrowFunction(node)
        ? declareCallReceiver(lowerer, node, isGenerator)
        : null;
    const { params, prologue } = lowerer.declareParams(
      node.parameters.nodes,
      adoption?.shapes ?? shapes,
    );
    // The Promise constructor calls its executor's resolve and reject as
    // plain functions (no receiver), so adapters that store them call
    // without a dynamic receiver and stay static under --strict.
    if (isPromiseExecutorLambda(lowerer, node))
      for (const param of params) lowerer.ctx.receiverFreeLocals.add(param.localId);
    adoption?.extras.forEach((type, i) => {
      // The slot's remaining arguments: received and ignored.
      const unused = lowerer.declareHiddenLocal("%slot", type);
      params.push({ localId: unused.id, name: `%slot${i}`, type });
    });
    if (receiver) prologue.unshift(receiver);
    if (ts.isFunctionExpression(node) && lowerer.typedArgumentsLambdas.has(node))
      declareTypedArguments(lowerer, node, shapes, params, prologue);
    declareFunctionArguments(
      lowerer,
      node,
      shapes,
      params,
      prologue,
      loc,
      // The hidden slot is the last shape: a checked-dynamic rest pack
      // belongs to the parameters themselves, while an `arguments` shape is
      // appended past them (a typed rest array included).
      shapes[shapes.length - 1]?.mode === "arguments",
    );
    // An async arrow a field initializer calls on the spot is where a
    // membership test inside it can land on either side of a suspension:
    // the fields defined after the initializer exist only once the
    // constructor has returned, and an await that runs defers past that
    // point. Record every suspension the arrow reaches so such a test can
    // ask whether it has resumed yet.
    if (
      isAsync &&
      ts.isArrowFunction(node) &&
      lowerer.fieldInitializer !== null &&
      invokedOnTheSpot(node)
    ) {
      const suspended = lowerer.declareHiddenLocal("%suspended", BOOL);
      suspended.mutable = true;
      prologue.push({
        kind: "varDecl",
        localId: suspended.id,
        init: { kind: "boolLit", value: false, type: BOOL, loc },
        loc,
      });
      fnCtx.suspendedFlag = suspended;
    }
    // The name binding exists before the parameters evaluate, as Node
    // creates it when the function object does: a default that reads the
    // name (`(x = self) => …`) sees the function.
    if (selfDecl !== null) prologue.unshift(selfDecl);

    const lowerBody = (): IrStmt[] => {
      let body: IrStmt[];
      if (ts.isBlock(node.body!)) {
        body = lowerer.lowerStmts(node.body!.statements.nodes);
      } else {
        // Bare-expression arrow body: `x => e` is `x => { return e; }`
        // (or an expression statement when the signature returns void — or
        // when a union-returning signature wraps a void expression, whose
        // value is the implicit undefined arm appended below).
        const bodyExpr = node.body as ts.Expression;
        if (bodyReturn.kind === "void") {
          // `() => undefined` — the return type maps to void (standalone
          // undefined IS void in the type mapping) and the body value is a
          // bare unit literal: a pure no-op, dropped rather than tripping
          // the validator's bare-unitLit rule (typeCheckReturnExpression).
          // A `void e` body rides the statement lowering (the value is
          // discarded here, so the operand evaluates for effect alone —
          // `(name) => void doThing(name)`, the fire-and-forget arrow). A
          // conditional body does the same so its void arms become lazy
          // statement branches instead of a forbidden void-valued ternary.
          let stripped: ts.Expression = bodyExpr;
          while (ts.isParenthesizedExpression(stripped)) stripped = stripped.expression;
          // A body whose value the checker typed `undefined` from a
          // narrowing a call may have undone would be dropped here.
          lowerer.refuseDroppedStaleReturn(bodyExpr);
          // An untyped body value where the result is declared `undefined`
          // is checked, as `return` checks it (lowerReturnOf). The body
          // keeps its statement lowering, so a conditional's arms stay lazy
          // branches (a `void e` arm among them) and each untyped arm is
          // checked where it is the result.
          const checksUndefined =
            !isAsync &&
            !ts.isVoidExpression(stripped) &&
            (lowerer.typeOf(stripped).flags & ts.TypeFlags.Any) !== 0 &&
            returnsDeclaredUndefined(lowerer, bodyExpr);
          if (checksUndefined) {
            body = [
              lowerer.lowerExprStatement(stripped, (arm) => {
                if (ts.isVoidExpression(arm)) return null;
                if ((lowerer.typeOf(arm).flags & ts.TypeFlags.Any) === 0) return null;
                const value = lowerer.lowerExpr(arm);
                const loc = locOf(arm);
                const check = checkedUndefinedResult(lowerer, value, loc);
                if (check !== null) return { kind: "block", body: check, loc };
                // As an unchecked body lowers: a bare unit literal is a
                // no-op, anything else runs for its effect.
                return value.kind === "unitLit"
                  ? { kind: "block", body: [], loc }
                  : { kind: "exprStmt", expr: value, loc };
              }),
            ];
          } else if (ts.isVoidExpression(stripped) || ts.isConditionalExpression(stripped)) {
            body = [lowerer.lowerExprStatement(stripped)];
          } else {
            const value = lowerer.lowerExpr(bodyExpr);
            // `async () => p` with a void result still resolves the
            // function's promise with p (its settlement, rejections included);
            // a maybe-promise value adopts only its promise arm.
            const flattened = isAsync ? lowerer.maybePromiseReturn(bodyExpr, value, VOID) : null;
            body = flattened
              ? [flattened]
              : value.kind === "unitLit"
                ? []
                : isAsync && value.type.kind === "promise"
                  ? [lowerer.adoptingReturn(value, VOID, (e) => e)]
                  : [{ kind: "exprStmt", expr: value, loc: locOf(node.body!) }];
          }
        } else if (isAsync && !fnCtx.inferReturn && lowerer.mixesThenable(lowerer.typeOf(bodyExpr))) {
          // `async (p) => (await has(p)) ? read(p) : null`: a promise or a plain value, adopted as a `return` of it is.
          body = [lowerer.lowerReturnStmt(bodyExpr, locOf(node.body!))];
        } else {
          // Concise and block bodies use the same destination layout for
          // fresh literals. Async bodies must inspect promises first.
          let value =
            isAsync || fnCtx.inferReturn
              ? lowerer.lowerExpr(bodyExpr)
              : lowerer.lowerExprExpecting(bodyExpr, bodyReturn);
          // An async concise body whose value is itself a promise
          // (`async () => p`): the async machinery RESOLVES the returned
          // thenable into the function's own promise — lowerReturnValue's
          // await-through, applied to the implicit return.
          const settles = isAsync && value.type.kind === "promise" && bodyReturn.kind !== "promise";
          if (settles) value = lowerer.returnedPromiseAwait(value);
          else if (isAsync && !fnCtx.inferReturn) lowerer.refuseReturnedThenable(bodyExpr, value);
          const flattened =
            isAsync && !fnCtx.inferReturn
              ? lowerer.maybePromiseReturn(bodyExpr, value, bodyReturn)
              : null;
          // A checked-dynamic body value settles the same way a returned
          // promise does when it holds one at run time.
          const dynamic =
            flattened === null && isAsync && !fnCtx.inferReturn
              ? lowerer.dynamicReturnStmt(bodyExpr, value, bodyReturn, locOf(node.body!))
              : null;
          const bodyLoc = locOf(node.body!);
          if (flattened !== null) body = [flattened];
          else if (dynamic !== null) body = [dynamic];
          else if (value.type.kind === "void" && lowerer.wrappedUndefined(bodyReturn, bodyLoc))
            body = [{ kind: "exprStmt", expr: value, loc: bodyLoc }];
          else
            body = [
              {
                kind: "return",
                value: fnCtx.inferReturn
                  ? value
                  : settles
                    ? lowerer.returnedPayloadInto(bodyExpr, value, bodyReturn)
                    : lowerer.coerceInto(bodyExpr, value, bodyReturn),
                loc: bodyLoc,
              },
            ];
          if (fnCtx.inferReturn && body[0]?.kind === "return")
            fnCtx.inferReturn.entries.push({ stmt: body[0], node: bodyExpr });
        }
      }
      return body;
    };
    let body = undefinedResult
      ? lowerUndefinedResultBody(lowerer, node, undefinedResult, lowerBody)
      : lowerBody();
    if (fnCtx.inferReturn) {
      bodyReturn = resolveInferredReturn(
        lowerer,
        { returnType: bodyReturn },
        fnCtx.inferReturn,
        body,
        node,
      );
      funcType = { ...funcType, ret: bodyReturn };
      fnCtx.returnType = bodyReturn;
    }
    dropUnreadReceiver(fnCtx, prologue, receiver);
    // Generator parameters bind at the CALL (FunctionDeclarationInstantiation
    // runs before GeneratorStart) exactly when that is observable: a
    // destructuring or rest pattern, a default that evaluates anything, or a
    // body that reads `arguments`. An identifier-only list — even with
    // literal defaults — binds nothing observable, so it keeps the lowering
    // that binds on the first resume and compiles byte-identically.
    const bindsAtCall =
      isGenerator && prologue.some((stmt) => stmt !== receiver) && generatorParamsBindAtCall(node);
    body = bindsAtCall
      ? [...prologue, { kind: "genBindBarrier" as const, loc }, ...body]
      : [...prologue, ...body];
    // Bare-expression bodies never pass through lowerStmts, so the
    // lib-boundary chokepoint runs here (idempotent for block bodies,
    // whose statements were already walked). A fence poisons the
    // enclosing statement — the lambda IS part of it.
    body = lowerSurplusCalls(lowerer, body);
    enforceLibBoundary(lowerer, body);
    appendImplicitUndefinedReturn(lowerer, body, bodyReturn, loc);

    const ctx = lowerer.ctx;
    const lifted: IrFunction = {
      name: fnName,
      sourceName: jsFuncNameOf(node) ?? "<anonymous>",
      // A method or accessor's value is named by its key ("m", "get x"), as JS names it: a class's static method
      // defined on the class object, an object literal's method.
      ...(jsMethodNameOf(node) !== undefined ? { jsName: jsMethodNameOf(node)! } : {}),
      jsLength: jsLengthOf(node.parameters.nodes),
      ...(!isAsync &&
      !isGenerator &&
      (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node))
        ? { ownsPrototype: true as const }
        : {}),
      params,
      returnType: bodyReturn,
      locals: ctx.locals,
      captures: ctx.captures!,
      body,
      loc,
    };
    if (isAsync) lifted.async = true;
    if (fnCtx.generator) {
      lifted.generator = bindsAtCall ? { ...fnCtx.generator, bindAtCall: true } : fnCtx.generator;
    }
    lowerer.liftedFns.push(lifted);
    // A plain function whose body does not read `this` observes no
    // receiver; an arrow never receives one (it captures a lexical `this`).
    // Adapters may call these values without a dynamic receiver.
    if (!isClassMember(node) && (ts.isArrowFunction(node) || !fnCtx.thisRead))
      lowerer.callReceiverFreeFunctions.add(fnName);
    noteObjectMethodName(lowerer, node, fnName);
    // What the function prints as when the module boxes it into a checked
    // value (function-source-text.ts).
    noteFunctionSourceNode(lowerer, lifted, node);
    // In TypeScript a parameter default, an object-assignment shorthand and
    // an assignment to an identifier name an anonymous definition as in
    // JavaScript, but its stack-frame name (sourceName) stays as it was, so
    // typed programs lower as before: the JavaScript name is the function's
    // displayName, set only in a module that boxes a function without a
    // static name (function-names.ts).
    if (lifted.sourceName === "<anonymous>") {
      const named = jsFuncNameOf(node, undefined, { everyForm: true });
      if (named !== null) lowerer.objectMethodNames.set(fnName, named);
    }
    return {
      kind: "closure",
      fnName,
      captures: ctx.captureSources,
      ...(adoption?.length !== undefined ? { length: adoption.length } : {}),
      type: funcType,
      loc,
    };
  } catch (e) {
    // JS sources defer LAMBDA poisons like function declarations
    // (lowerFunction's catch, lambda form — entry the function-level
    // deferral): a fenced concise body (`(list) => new Intl.ListFormat
    // (...).format(list)` — the error-message list-join idiom) would
    // otherwise poison the ENCLOSING statement, stopping module init
    // where Node only stops when the lambda is CALLED. The value
    // compiles as a capture-free closure over a runtimeFence body —
    // calling throws the first captured diagnostic at its source
    // position. ICEs (SC9001) stay compile errors, exactly like
    // lowerStmts; probe mode (diagSink) keeps the poison.
    // A lambda of an implicit-any instance body lowers once more with its
    // reads through the bound parameters typed by what the bindings declare
    // before it becomes that fence, as a refused statement does (lowerStmts);
    // a second lowering that fails too, in any way, leaves the fence the
    // first one makes.
    const firstAttempt = typedRetryFirstAttempts.get(node);
    if (firstAttempt !== undefined) {
      typedRetryFirstAttempts.delete(node);
      if (e instanceof InternalCompilerError) noteCrashSite(e, () => locOf(node));
      lowerer.restoreFirstAttemptDiags(diagsBefore, firstAttempt);
    } else {
      if (!(e instanceof PoisonError)) throw e;
      if (!defersRefusals(ts.getSourceFileOfNode(node))) throw e;
      if (lowerer.diagSink === null && lowerer.typedRetryApplies(node)) {
        typedRetryFirstAttempts.set(node, lowerer.diags.slice(diagsBefore));
        lowerer.dropAttemptDiags(diagsBefore);
        typedRetry = true;
      }
    }
    if (!typedRetry) {
      const params: IrParam[] = funcType.params.map((t, i) => ({
        localId: `%pf${i}`,
        name: `%pf${i}`,
        type: t,
      }));
      // A REST-MARKED value type hides one synthetic trailing dyn-array
      // param in the lifted function (the boxed call thunk fills it), and
      // an `argumentsAll` type hides the actual-argument array — the fence
      // lambda must spell that slot too to preserve its ABI. Island rest
      // types SPELL their trailing engine-array param (restAbi "jsval"), so
      // funcType.params already covers those.
      if (funcHiddenParamCount(funcType) > 0) {
        params.push({ localId: "%pfrest", name: "%pfrest", type: DYN });
      }
      const fence = lowerer.deferToRuntimeFence(diagsBefore, node, {
        kind: "closure",
        name: fnName,
        params,
        returnType: bodyReturn,
        type: funcType,
        ...(isAsync ? { async: true as const } : {}),
        ...(fnCtx.generator ? { generator: fnCtx.generator } : {}),
      });
      if (!fence) throw e;
      return fence;
    }
  } finally {
    lowerer.fnStack.pop();
  }
  return lowerLambdaTyped(lowerer, node, checkedReceiver, intoDynamicValue);
}

/** The first lowering's diagnostics of a lambda that is lowering a second
 * time (lowerLambda's catch). */
const typedRetryFirstAttempts = new Map<ts.Node, ScrDiagnostic[]>();

function lowerLambdaTyped(
  lowerer: Lowerer,
  node: Parameters<typeof lowerLambda>[1],
  checkedReceiver: boolean,
  intoDynamicValue: boolean,
): IrExpr {
  lowerer.setBindingTypedRetry(true);
  try {
    return typedLambda(lowerer, node, checkedReceiver, intoDynamicValue);
  } finally {
    lowerer.setBindingTypedRetry(false);
    typedRetryFirstAttempts.delete(node);
  }
}

export function lowerFunction(lowerer: Lowerer, decl: ts.FunctionDeclaration): IrFunction | null {
  // Overload signatures and ambient declarations are type-world: they
  // share the implementation's symbol (when one exists) but have no body
  // of their own — collection skipped them and the run/discover loops do
  // too; this guard is defensive.
  if (!decl.body) return null;
  const declSymbol = declSymbolOf(lowerer, decl);
  const sig = declSymbol ? lowerer.fnSigsBySymbol.get(declSymbol) : undefined;
  if (!sig) return null; // signature collection failed
  const fn = lowerFunctionWith(lowerer, decl, sig);
  // experimentalCheckedJsdoc: a verified declaration's typed clone, and F's entry check into it (checked-jsdoc.ts).
  const plan = fn ? checkedJsdocPlan(lowerer, decl) : null;
  if (fn && plan)
    addTypedClone(lowerer, decl, fn, plan, false, (params, returnType) =>
      lowerFunctionWith(lowerer, decl, { ...sig, name: sig.name + TYPED_CLONE_SUFFIX, params, returnType }),
    );
  return fn;
}

/** lowerFunction's lowering of `decl` under the signature `sig` (its own, or a checked-JSDoc typed clone's). */
function lowerFunctionWith(lowerer: Lowerer, decl: ts.FunctionDeclaration, sig: FnSig): IrFunction | null {
  const bodyReturn =
    sig.generator !== undefined
      ? lowerer.genBodyReturnType(sig.returnType)
      : lowerer.bodyReturnType(sig.isAsync === true, sig.returnType);
  const ctx = newFnCtx(false, null, null, bodyReturn);
  ctx.isAsync = sig.isAsync === true;
  if (sig.generator !== undefined) ctx.generator = sig.generator;
  const diagsBefore = lowerer.diags.length;
  lowerer.fnStack.push(ctx);
  try {
    // The count a call through a value stored is taken (and its slot
    // cleared) before the parameters bind: a destructuring default that
    // throws must not leave the slot set for the next direct call.
    const argumentCount: IrStmt[] = [];
    declareArgumentCount(lowerer, decl, argumentCount);
    // The WasmGC emitter keeps the fork's rule for a JavaScript function
    // declaration: it holds its receiver from its entry only when an arrow
    // inside it reads `this` (or it is a generator reading `this`); a direct
    // `this` stays the call-time read (`dyn.this`), which the emitter's
    // constructor structs and `this`-put recognizers read.
    const jsReceiver = isJsSourceFile(ts.getSourceFileOfNode(decl)) && (!wasmGcEmitterTarget() || holdsReceiver(decl));
    const receiver =
      decl.parameters.nodes.some(isThisParameter) || jsReceiver
        ? declareCallReceiver(lowerer, decl, sig.generator !== undefined)
        : null;
    const { params, prologue } = lowerer.declareParams(decl.parameters.nodes, sig.params);
    if (receiver) prologue.unshift(receiver);
    prologue.unshift(...argumentCount);
    declareFunctionArguments(
      lowerer,
      decl,
      sig.params,
      params,
      prologue,
      locOf(decl),
      // A slot past those the parameters bound (a tuple rest binds one per
      // position, `[]` none).
      sig.params.length > params.length &&
        (sig.params[sig.params.length - 1]!.mode === "dynRest" ||
          sig.params[sig.params.length - 1]!.mode === "arguments"),
    );
    const bodyBlock = blockBodyOf(decl);
    if (!bodyBlock) {
      lowerer.unsupported(
        "SC1090",
        decl,
        "function declarations whose block body the frontend cannot locate",
      );
    }
    const undefinedResult = undefinedResultParam(lowerer, decl, sig.params, false);
    const lowerBody = (): IrStmt[] => lowerer.lowerStmts(bodyBlock.statements.nodes);
    const statements = undefinedResult
      ? lowerUndefinedResultBody(lowerer, decl, undefinedResult, lowerBody)
      : lowerBody();
    dropUnreadReceiver(ctx, prologue, receiver);
    // See lowerLambda: a generator binds its parameters at the CALL exactly
    // when that is observable. The receiver read and the arity bookkeeping
    // are the call machinery, not parameter binding, and keep the
    // unbarriered shape.
    const bindsAtCall =
      sig.generator !== undefined &&
      prologue.some((stmt) => stmt !== receiver && !argumentCount.includes(stmt)) &&
      generatorParamsBindAtCall(decl);
    const body = bindsAtCall
      ? [...prologue, { kind: "genBindBarrier" as const, loc: locOf(decl) }, ...statements]
      : [...prologue, ...statements];
    appendImplicitUndefinedReturn(lowerer, body, bodyReturn, locOf(decl));
    const fn: IrFunction = {
      name: sig.name,
      sourceName: decl.name?.text ?? "<anonymous>",
      jsLength: jsLengthOf(decl.parameters.nodes),
      ...(!sig.isAsync && !sig.generator ? { ownsPrototype: true as const } : {}),
      params,
      returnType: bodyReturn,
      locals: lowerer.ctx.locals,
      body,
      loc: locOf(decl),
    };
    if (sig.isAsync) fn.async = true;
    if (sig.generator !== undefined)
      fn.generator = bindsAtCall ? { ...sig.generator, bindAtCall: true } : sig.generator;
    noteFunctionSourceNode(lowerer, fn, decl);
    // A declared function whose body never reads `this` observes no
    // receiver; a signature adapter that stores the value may call it
    // without a dynamic receiver and stays static under --strict.
    if (!ctx.thisRead) lowerer.callReceiverFreeFunctions.add(sig.name);
    return fn;
  } catch (e) {
    // A poison OUTSIDE the per-statement catches (a parameter DEFAULT
    // whose initializer is fenced, a parameter PATTERN over a class
    // that never lowered): the diagnostic is already recorded — the
    // function skips, like a signature-blocked one, instead of killing
    // the whole analysis.
    if (!(e instanceof PoisonError)) throw e;
    // JS sources defer function-level poisons like statement fences
    // (the sentence-walker idiom `({ parent: sentenceNode })` over the
    // #private-fenced AstPath): the function compiles as its OWN
    // runtimeFence — CALLING it throws the first captured diagnostic
    // at the declaration's position — so a reachable-but-broken
    // signature stops the RUN at its own site instead of the build.
    // ICEs (SC9001) stay compile errors, exactly like lowerStmts.
    if (defersRefusals(ts.getSourceFileOfNode(decl))) {
      // An ABI type naming a class that never REGISTERED (the sentence-
      // walker idiom's path type — the #private fence) is fine to emit:
      // callers CAN lower calls to this symbol (a same-typed param
      // passes straight through — no construction needed), so the fence
      // function must exist, and run()'s unregistered-class sweep
      // rewrites every such slot to the inert f64 placeholder before
      // emission — caller and fence stay ABI-consistent.
      const params: IrParam[] = sig.params.map((p, i) => ({
        localId: `%pf${i}`,
        name: `%pf${i}`,
        type: p.type,
      }));
      const fence = lowerer.deferToRuntimeFence(diagsBefore, decl, {
        kind: "function",
        name: sig.name,
        params,
        returnType: bodyReturn,
        ...(sig.isAsync ? { async: true as const } : {}),
        ...(sig.generator ? { generator: sig.generator } : {}),
      });
      if (fence) return fence;
      return null;
    }
    // A TypeScript function: localized failure's commit point
    // (Lowerer.lowerFunction) degrades a failing declaration slot and
    // lowers the function again, or skips it.
    throw e;
  } finally {
    lowerer.fnStack.pop();
  }
}

/** The parameters of an error-first callback whose Buffer result its body
 * reads: `(err, out)` with err typed Error | null (or any) and out a
 * Buffer. The callback adapters of zlib and crypto pass a NULL Buffer
 * after an error, where Node passes undefined. `error` is the error
 * parameter's symbol when nothing writes it; `onlyAdapterCalls` marks a
 * literal passed straight to such a function, which nothing else calls. */
interface UndefinedResultParam {
  symbol: ts.Symbol;
  name: ts.Identifier;
  error: ts.Symbol | null;
  onlyAdapterCalls: boolean;
}

function undefinedResultParam(
  lowerer: Lowerer,
  node: ts.SignatureDeclaration,
  shapes: readonly ParamShape[],
  onlyAdapterCalls: boolean,
): UndefinedResultParam | null {
  // The WasmGC emitter lowers an error-first callback once, as written (the fork's form; it has no bytes.isAbsent).
  if (wasmGcEmitterTarget()) return null;
  const params = node.parameters.nodes.filter((p) => !isThisParameter(p));
  if (params.length !== 2 || shapes.length !== 2 || node.asteriskToken !== undefined) return null;
  const [errorDecl, decl] = params as [ts.ParameterDeclaration, ts.ParameterDeclaration];
  const [errorShape, shape] = shapes as [ParamShape, ParamShape];
  if (
    !ts.isIdentifier(decl.name) ||
    decl.initializer !== undefined ||
    decl.questionToken !== undefined ||
    decl.dotDotDotToken !== undefined ||
    shape.mode !== "required" ||
    shape.type.kind !== "bytes" ||
    shape.type.elem !== "u8" ||
    errorShape.mode !== "required" ||
    !isErrorFirstErrorType(lowerer, errorShape.type)
  )
    return null;
  const symbol = lowerer.checker.getSymbolAtLocation(decl.name);
  if (
    symbol === undefined ||
    node.body === undefined ||
    !readsSymbol(lowerer, node.body, symbol, decl.name)
  )
    return null;
  const errorSymbol = ts.isIdentifier(errorDecl.name)
    ? lowerer.checker.getSymbolAtLocation(errorDecl.name)
    : undefined;
  const error =
    errorSymbol !== undefined &&
    errorDecl.initializer === undefined &&
    bindingNeverReassigned(lowerer.bindingScope(), errorSymbol, errorDecl)
      ? errorSymbol
      : null;
  return { symbol, name: decl.name, error, onlyAdapterCalls };
}

/** Whether `body` reads `symbol` (other than at its declaration `name`). */
function readsSymbol(
  lowerer: Lowerer,
  body: ts.Node,
  symbol: ts.Symbol,
  name: ts.Identifier,
): boolean {
  let read = false;
  const visit = (n: ts.Node): void => {
    if (read) return;
    if (ts.isShorthandPropertyAssignment(n)) {
      if (lowerer.checker.getShorthandAssignmentValueSymbol(n) === symbol) read = true;
    } else if (ts.isIdentifier(n)) {
      if (n !== name && lowerer.checker.getSymbolAtLocation(n) === symbol) read = true;
    } else {
      ts.forEachChild(n, visit);
    }
  };
  visit(body);
  return read;
}

/** The body of an error-first callback whose Buffer result may be absent.
 * With a result, the body lowers as written. Without one (the adapter's
 * NULL Buffer after an error), the body lowers again with the result read
 * as `any` holding undefined and the error parameter holding an Error.
 * Conditions on the error parameter fold in that copy (staticCondition),
 * and in the first copy too, as null, for a literal only the adapter
 * calls: a body that returns after `if (err)` then keeps the rest of its
 * statements in the first copy only.
 *
 * Inside an error-path copy, a nested callback lowers once with the result
 * read as `any`, so nested callbacks do not double at every level. An
 * error-path copy with no lowering throws a coded error when it runs. */
function lowerUndefinedResultBody(
  lowerer: Lowerer,
  node: ts.SignatureDeclaration,
  result: UndefinedResultParam,
  lowerBody: () => IrStmt[],
): IrStmt[] {
  const loc = locOf(node);
  const param = lowerer.bindingIn(lowerer.ctx, result.symbol);
  if (param === null) throw new InternalCompilerError("lowerer bug: callback result unbound");
  const absent = (): IrExpr => ({
    kind: "libCall",
    fn: "bytes.isAbsent",
    args: [varRef(param.id, param.type, loc)],
    type: BOOL,
    loc,
  });
  const fence: IrStmt = {
    kind: "runtimeFence",
    code: "SC2020",
    message: `the callback's '${result.name.text}' is undefined after an error, and this callback has no lowering that reads it as undefined`,
    loc,
  };
  const withKnownError = (error: boolean | null, lower: () => IrStmt[]): IrStmt[] => {
    if (result.error === null || error === null) return lower();
    lowerer.knownErrors.set(result.error, error);
    try {
      return lower();
    } finally {
      lowerer.knownErrors.delete(result.error);
    }
  };
  /** The body with the result read as `any` from `slot`, or null when it
   * has no such lowering or converts the result into a static slot. */
  const lowerDynamic = (slot: IrLocal, knownError: boolean | null): IrStmt[] | null => {
    const diags = lowerer.diags.length;
    const stats = lowerer.suppressStats;
    lowerer.scopes.push(new Map([[result.symbol, slot]]));
    lowerer.anySymbols.add(result.symbol);
    lowerer.suppressStats = true;
    lowerer.errorPathCopies++;
    try {
      const lowered = withKnownError(knownError, lowerBody);
      if (lowerer.diags.length > diags || !readsSlotDynamically(lowered, slot.id))
        throw new PoisonError();
      // Passed on into a Buffer slot, the result is the Buffer it holds
      // (the adapter's, or one the body assigned), or, while it holds
      // undefined, the absent Buffer, which a callee with this entry test
      // reads as undefined.
      const guarded = new Set<IrExpr>();
      return transformStmtList(lowered, {
        expr: (e) => {
          if (!isBufferCheckOf(e, slot.id) || guarded.has(e)) return e;
          guarded.add(e);
          return {
            kind: "ternary",
            cond: {
              kind: "dynTest",
              test: "undefined",
              value: varRef(slot.id, DYN, e.loc),
              type: BOOL,
              loc: e.loc,
            },
            then: { kind: "libCall", fn: "bytes.absent", args: [], type: e.type, loc: e.loc },
            else_: e,
            type: e.type,
            loc: e.loc,
          };
        },
        stmt: (stmt) => stmt,
      });
    } catch (error) {
      if (error instanceof InternalCompilerError) throw error;
      lowerer.diags.length = diags;
      return null;
    } finally {
      lowerer.errorPathCopies--;
      lowerer.anySymbols.delete(result.symbol);
      lowerer.scopes.pop();
      lowerer.suppressStats = stats;
    }
  };
  // Mutable: the body may assign to its result (`if (!out) out = ...`).
  const slot = declareContextLocal(lowerer.ctx, "%result", DYN, true, undefined, undefined);
  const undefinedResult: IrStmt = {
    kind: "varDecl",
    localId: slot.id,
    init: dynUndefinedExpr(loc),
    loc,
  };
  if (lowerer.errorPathCopies > 0) {
    // One copy for both paths, with the result boxed when present.
    const dynamic = lowerDynamic(slot, null);
    if (dynamic !== null)
      return [
        {
          kind: "varDecl",
          localId: slot.id,
          init: {
            kind: "ternary",
            cond: absent(),
            then: dynUndefinedExpr(loc),
            else_: lowerer.coerceInto(result.name, varRef(param.id, param.type, loc), DYN),
            type: DYN,
            loc,
          },
          loc,
        },
        ...dynamic,
      ];
  }
  const withResult = withKnownError(result.onlyAdapterCalls ? false : null, lowerBody);
  const withoutResult = lowerDynamic(slot, true);
  return [
    {
      kind: "if",
      cond: absent(),
      then: withoutResult === null ? [fence] : [undefinedResult, ...withoutResult],
      else_: withResult,
      loc,
    },
  ];
}

/** Whether the error-path copy reads the checked-dynamic result slot only as
 * a checked-dynamic value, never converted into a static slot (where Node
 * would hold undefined) other than a Buffer one. */
function readsSlotDynamically(body: IrStmt[], slotId: string): boolean {
  const isSlot = (e: IrExpr): boolean => e.kind === "varRef" && e.localId === slotId;
  return everyStmtList(body, {
    expr: (e) => {
      if (isSlot(e)) return e.type.kind === "dyn";
      if (e.kind === "dynCheck" && isSlot(e.value)) return isBufferCheckOf(e, slotId);
      return true;
    },
    stmt: () => true,
  });
}

/** Whether `e` converts the result slot into a Buffer slot. */
function isBufferCheckOf(e: IrExpr, slotId: string): boolean {
  return (
    e.kind === "dynCheck" &&
    e.value.kind === "varRef" &&
    e.value.localId === slotId &&
    e.type.kind === "bytes" &&
    e.type.elem === "u8"
  );
}

/** The diagnostics of a TypeScript function whose signature did not
 * compile, for the coverage remainder: its statements lower for their
 * diagnostics only (the remainder's output is discarded), so the report
 * lists them with the signature's blocker instead of hiding them behind it.
 * Each parameter whose type maps is declared, and a use of any other
 * parameter reports SC2004 back to the declaration. The statements already
 * count as failed (countSkippedBody), so the pass leaves the stats alone.
 * The pass adds diagnostics only: an internal error while it lowers drops
 * what it found, and the signature's blocker stands alone as before. */
export function blockedBodyDiagnostics(
  lowerer: Lowerer,
  decl: ts.FunctionDeclaration,
): ScrDiagnostic[] {
  const body = decl.body;
  if (!body || decl.typeParameters || decl.asteriskToken) return [];
  if (isJsSourceFile(ts.getSourceFileOfNode(decl))) return [];
  const symbol = declSymbolOf(lowerer, decl);
  if (!symbol || lowerer.fnSigsBySymbol.has(symbol)) return [];
  const diagsBefore = lowerer.diags.length;
  const fencesBefore = lowerer.runtimeFences.length;
  const suppressStats = lowerer.suppressStats;
  lowerer.suppressStats = true;
  let declared: IrType = DYN;
  lowersCleanly(lowerer, () => {
    declared = lowerer.declaredReturnType(decl, decl);
  });
  const isAsync = decl.modifiers?.nodes.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ?? false;
  const ctx = newFnCtx(false, null, null, lowerer.bodyReturnType(isAsync, declared));
  ctx.isAsync = isAsync;
  lowerer.fnStack.push(ctx);
  let internal = false;
  try {
    // A declared `this` parameter gives the body its receiver, as
    // lowerFunction declares it.
    if (decl.parameters.nodes.some(isThisParameter)) declareCallReceiver(lowerer, decl, false);
    for (const param of decl.parameters.nodes) {
      if (isThisParameter(param)) continue;
      const declaredParam = lowersCleanly(lowerer, () => {
        lowerer.declareParams([param], lowerer.paramShapes([param]));
      });
      if (declaredParam) continue;
      const symbol = ts.isIdentifier(param.name)
        ? lowerer.checker.getSymbolAtLocation(param.name)
        : undefined;
      if (symbol) lowerer.blockedBindings.add(symbol);
    }
    lowersCleanly(lowerer, () => {
      lowerer.lowerStmts(body.statements.nodes);
    });
  } catch (error) {
    if (!(error instanceof InternalCompilerError)) throw error;
    internal = true;
  } finally {
    lowerer.fnStack.pop();
    lowerer.suppressStats = suppressStats;
  }
  lowerer.runtimeFences.splice(fencesBefore);
  const diags = lowerer.diags.splice(diagsBefore);
  return internal || diags.some((d) => d.code === "SC9001") ? [] : diags;
}

/** Runs `lower`, for blockedBodyDiagnostics: false when it poisons, with the
 * diagnostics it recorded dropped (a failed mapping reports what the
 * signature's blocker already reports). */
function lowersCleanly(lowerer: Lowerer, lower: () => void): boolean {
  const before = lowerer.diags.length;
  try {
    lower();
    return true;
  } catch (error) {
    if (!(error instanceof PoisonError)) throw error;
    lowerer.diags.splice(before);
    return false;
  }
}
