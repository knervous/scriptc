// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { type IrExpr, type IrType, type SrcLoc, type IrStmt, type IrFunction, typeEquals, typeKey as irTypeKey, F64, DYN, arrayOf, unionContainerArmsOk, VOID, isUnitType, BOOL } from "../../../ir/ir.js";
import { varRef } from "../../../ir/build.js";
import * as ts from "../../ts7/adapter.js";
import { newFnCtx, type Lowerer } from "../lowerer.js";
import { builtinImportOf } from "./module-bindings.js";

export function isConsoleLog(lowerer: Lowerer, call: ts.CallExpression): boolean {
  return consoleCallMember(lowerer, call) === "log";
}

/** The output members: "log"/"info"/"debug" (stdout — Node's info and
 * debug ARE log under other names), and "error"/"warn" (both stderr —
 * Node's warn IS error under another name; the output is identical). */
export type ConsoleOutputMember = "log" | "info" | "debug" | "error" | "warn";

/** The rest of the lowered global console surface (lower-console.ts):
 * counters, timers, groups, assert, dir/dirxml, table, clear, trace, the
 * inspector-only profile/profileEnd/timeStamp, and createTask (the task
 * object the runtime's console member builds). trace prints the
 * captured frames with scriptc's own function and file text (SEMANTICS
 * divergence 11), the same frames an uncaught Error's report carries. */
export type ConsoleMethodMember =
  | "assert"
  | "clear"
  | "count"
  | "countReset"
  | "dir"
  | "dirxml"
  | "group"
  | "groupCollapsed"
  | "groupEnd"
  | "profile"
  | "profileEnd"
  | "table"
  | "time"
  | "timeEnd"
  | "timeLog"
  | "timeStamp"
  | "trace"
  | "createTask";

const CONSOLE_METHOD_MEMBERS: ReadonlySet<string> = new Set<ConsoleMethodMember>([
  "assert",
  "clear",
  "count",
  "countReset",
  "dir",
  "dirxml",
  "group",
  "groupCollapsed",
  "groupEnd",
  "profile",
  "profileEnd",
  "table",
  "time",
  "timeEnd",
  "timeLog",
  "timeStamp",
  "trace",
  "createTask",
]);

/** The console member of a `console.<member>(...)` call, for the lowered
 * output set (see ConsoleOutputMember). Provenance-checked like every
 * stdlib global. Null for anything else (console.table, a user's own
 * console binding, ...). */
export function consoleCallMember(
  lowerer: Lowerer,
  call: ts.CallExpression,
): ConsoleOutputMember | null {
  const member = consoleMemberOf(lowerer, call, isConsoleOutputMember);
  return member !== null && isConsoleOutputMember(member) ? member : null;
}

/** The member of a global-console call outside the output set that has
 * a lowering (see ConsoleMethodMember); null otherwise. */
export function consoleMethodMember(
  lowerer: Lowerer,
  call: ts.CallExpression,
): ConsoleMethodMember | null {
  const member = consoleMemberOf(lowerer, call, (name) => CONSOLE_METHOD_MEMBERS.has(name));
  return member as ConsoleMethodMember | null;
}

function consoleMemberOf(
  lowerer: Lowerer,
  call: ts.CallExpression,
  accepts: (name: string) => boolean,
): string | null {
  if (call.questionDotToken) return null;
  if (ts.isIdentifier(call.expression)) {
    const imported = builtinImportOf(lowerer, call.expression);
    return imported?.module === "console" && accepts(imported.member) ? imported.member : null;
  }
  if (!ts.isPropertyAccessExpression(call.expression)) return null;
  const access = call.expression;
  if (access.questionDotToken || call.questionDotToken) return null;
  const name = access.name.text;
  if (!accepts(name)) return null;
  return lowerer.isStdlibGlobal(access.expression, "console") ||
    lowerer.builtinNamespaceModuleOf(access.expression) === "console"
    ? name
    : null;
}

/** Whether a direct `console.<name>(...)` call has a lowering: the output
 * members and the rest of the lowered surface. The keys that are not
 * methods do not. */
export function isLoweredConsoleMember(name: string): boolean {
  return isConsoleOutputMember(name) || CONSOLE_METHOD_MEMBERS.has(name);
}

function isConsoleOutputMember(name: string): name is ConsoleOutputMember {
  return (
    name === "log" || name === "info" || name === "debug" || name === "error" || name === "warn"
  );
}

/** `async (p) => map(await p)` as a lifted closure applied to `promise`:
 * the continuation adds one tick, as `.then(map)` would. */
function liftedAwaitMap(
  lowerer: Lowerer,
  promise: IrExpr,
  outInner: IrType,
  map: (value: IrExpr) => IrExpr,
  loc: SrcLoc,
  tag: string,
): IrExpr {
  const promT = promise.type as IrType & { kind: "promise" };
  const resultT: IrType & { kind: "promise" } = { kind: "promise", inner: outInner };
  const fnName = lowerer.closureName(loc, `_${tag}`);
  const funcType: IrType & { kind: "func" } = { kind: "func", params: [promT], ret: resultT };
  const fnCtx = newFnCtx(true, null, funcType, outInner);
  fnCtx.isAsync = true;
  lowerer.fnStack.push(fnCtx);
  try {
    const pLocal = lowerer.declareHiddenLocal("p", promT);
    const vLocal = lowerer.declareHiddenLocal("v", promT.inner);
    const body: IrStmt[] = [
      { kind: "varDecl", localId: vLocal.id, init: { kind: "awaitExpr", value: varRef(pLocal.id, promT, loc), type: promT.inner, loc }, loc },
      { kind: "return", value: map(varRef(vLocal.id, promT.inner, loc)), loc },
    ];
    const ctx = lowerer.ctx;
    const lifted: IrFunction = {
      name: fnName,
      params: [{ localId: pLocal.id, name: pLocal.name, type: promT }],
      returnType: outInner,
      locals: ctx.locals,
      captures: ctx.captures!,
      body,
      loc,
      async: true,
    };
    lowerer.liftedFns.push(lifted);
    const closure: IrExpr = { kind: "closure", fnName, captures: ctx.captureSources, type: funcType, loc };
    return { kind: "callValue", callee: closure, args: [promise], type: resultT, loc };
  } finally {
    lowerer.fnStack.pop();
  }
}

/** A uniform `Promise.all([p, q])` settles with an array; where the site
 * binds the checker's tuple (`const pair = await Promise.all([a, b])`), one
 * continuation copies the positions into that tuple. Destructuring and a
 * discarded result read the array directly (no extra tick). */
export function uniformPromiseAllResult(lowerer: Lowerer, call: ts.CallExpression, all: IrExpr, loc: SrcLoc): IrExpr {
  const arrT = all.type.kind === "promise" && all.type.inner.kind === "array" ? all.type.inner : null;
  if (!arrT || promiseAllResultDiscarded(call) || promiseAllResultDestructured(call)) return all;
  const resultT = lowerer.mapTypeOf(lowerer.typeOf(call));
  if (resultT?.kind !== "promise" || resultT.inner.kind !== "record") return all;
  const tupleT = resultT.inner;
  const shape = lowerer.shapes.get(tupleT.shapeId);
  if (!shape?.tuple || !shape.fields.every((f, i) => f.name === String(i) && typeEquals(f.type, arrT.elem))) return all;
  return liftedAwaitMap(lowerer, all, tupleT, (values) => ({
    kind: "recordLit",
    fields: shape.fields.map((f, i) => ({ name: f.name, value: { kind: "arrayGet", arr: values, index: { kind: "numLit", value: i, type: F64, loc }, type: arrT.elem, loc } })),
    type: tupleT,
    loc,
  }), loc, "alltuple");
}

/** Whether the awaited result is destructured on the spot:
 * `const [a, b] = await Promise.all([...])` or `[a, b] = await ...`. */
export function promiseAllResultDestructured(call: ts.CallExpression): boolean {
  const outer = (n: ts.Node): ts.Node => {
    let at = n;
    while (at.parent && ts.isParenthesizedExpression(at.parent)) at = at.parent;
    return at;
  };
  const awaited = outer(call).parent;
  if (!awaited || !ts.isAwaitExpression(awaited)) return false;
  const site = outer(awaited);
  const parent = site.parent;
  if (!parent) return false;
  if (ts.isVariableDeclaration(parent) && parent.initializer === site) return ts.isArrayBindingPattern(parent.name);
  return ts.isBinaryExpression(parent) && parent.right === site && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isArrayLiteralExpression(parent.left);
}

/** `Promise.all([p0, p1, ...])` over promises of DIFFERENT types (the
 * checker's tuple overload): each entry maps onto Promise<U>, U the union
 * of every entry's type; the ordinary promise.all runs over those (its
 * fail-fast rejection and result order unchanged: every entry gains the
 * same one tick); a last continuation reads each position back out of U
 * into its own type, a narrowing the site proves (position i holds only
 * entry i's arms). Null when an entry is void or not a promise, the union
 * cannot be formed, or the result is not the matching tuple. */
export function heterogeneousPromiseAll(lowerer: Lowerer, call: ts.CallExpression, elems: IrExpr[], loc: SrcLoc): IrExpr | null {
  if (promiseAllResultDiscarded(call)) return discardedPromiseAll(lowerer, elems, loc);
  // An entry that is a promise OR a unit (`cond ? import("./m") : null`):
  // Promise.all awaits the promise and passes the unit through as already
  // resolved, so the entry is a Promise<T | unit> settling with either.
  elems = elems.map((entry) => promiseOrUnitEntry(lowerer, entry, loc) ?? entry);
  if (!elems.every((e) => e.type.kind === "promise" && e.type.inner.kind !== "void")) return null;
  // A namespace entry whose tuple slot is untyped (native dyn on the web: a namespace in a record or tuple slot is the
  // namespace object; an app's boot destructures `await Promise.all([import('./ui'), import('./assets')])`)
  // settles with that object, so it meets its slot.
  const slotTuple = lowerer.mapTypeOf(lowerer.typeOf(call));
  const slotShape = slotTuple?.kind === "promise" && slotTuple.inner.kind === "record" ? lowerer.shapes.get(slotTuple.inner.shapeId) : undefined;
  if (slotShape?.tuple && slotShape.fields.length === elems.length) {
    const settled = elems;
    elems = elems.map((entry, i) => entry.type.kind === "promise" && entry.type.inner.kind === "moduleNs" &&
      slotShape.fields.find((f) => f.name === String(i))?.type.kind === "dyn"
      ? lowerer.coerceToExpected(entry, { kind: "promise", inner: DYN }) : entry);
    // Every entry now the same promise (all namespaces): one array of them, read back as the tuple.
    const first = elems[0]!.type;
    if (first.kind === "promise" && elems.every((e) => typeEquals(e.type, first)) &&
        slotShape.fields.every((f) => typeEquals(f.type, first.inner))) {
      const tupleT = (slotTuple as IrType & { kind: "promise" }).inner;
      const all: IrExpr = { kind: "intrinsic", name: "promise.all", args: [{ kind: "arrayLit", elems, type: arrayOf(first), loc }],
        type: { kind: "promise", inner: arrayOf(first.inner) }, loc };
      return liftedAwaitMap(lowerer, all, tupleT, (values) => ({
        kind: "recordLit",
        fields: elems.map((_, i) => ({ name: String(i), value: { kind: "arrayGet", arr: values, index: { kind: "numLit", value: i, type: F64, loc }, type: first.inner, loc } })),
        type: tupleT,
        loc,
      }), loc, "alltuple");
    }
    // Beside entries of other types the namespaces stay typed arms of the union below (an untyped value is no union arm);
    // their slots take the namespace object where the tuple is read back.
    elems = settled;
  }
  const inners = elems.map((e) => (e.type as IrType & { kind: "promise" }).inner);
  const armsOf = (t: IrType): IrType[] => (t.kind === "union" ? lowerer.unions.get(t.unionId)?.arms ?? [] : [t]);
  const arms = [...new Map(inners.flatMap(armsOf).map((arm) => [irTypeKey(arm), arm] as const)).entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, arm]) => arm);
  if (arms.length < 2 || arms.some((arm) => arm.kind === "union" || arm.kind === "dyn") || !unionContainerArmsOk(arms)) return null;
  const unionT: IrType & { kind: "union" } = { kind: "union", unionId: lowerer.unions.intern(arms) };
  const resultT = lowerer.mapTypeOf(lowerer.typeOf(call));
  if (resultT?.kind !== "promise" || resultT.inner.kind !== "record") return null;
  const tupleT = resultT.inner;
  const shape = lowerer.shapes.get(tupleT.shapeId);
  if (!shape?.tuple || shape.fields.length !== inners.length) return null;
  const namespaceSlot = (i: number): boolean => inners[i]!.kind === "moduleNs" && shape.fields[i]!.type.kind === "dyn";
  if (!shape.fields.every((f, i) => f.name === String(i) && (typeEquals(f.type, inners[i]!) || namespaceSlot(i)))) return null;
  const wrapped = elems.map((entry) => liftedAwaitMap(lowerer, entry, unionT, (value) => lowerer.coerceToExpected(value, unionT), loc, "allarm"));
  if (!wrapped.every((w) => w.type.kind === "promise" && typeEquals(w.type.inner, unionT))) return null;
  const all: IrExpr = {
    kind: "intrinsic",
    name: "promise.all",
    args: [{ kind: "arrayLit", elems: wrapped, type: arrayOf({ kind: "promise", inner: unionT }), loc }],
    type: { kind: "promise", inner: arrayOf(unionT) },
    loc,
  };
  const unionDef = lowerer.unions.get(unionT.unionId)!;
  const extract = (value: IrExpr, target: IrType): IrExpr | null => {
    if (target.kind !== "union") {
      return { kind: "unionNarrow", unionId: unionT.unionId, tag: lowerer.armTag(unionT.unionId, target), value, type: target, loc };
    }
    const keep = new Set(armsOf(target).map(irTypeKey));
    const trappable = new Set(unionDef.arms.flatMap((arm) => (keep.has(irTypeKey(arm)) ? [] : [lowerer.armTag(unionT.unionId, arm)])));
    const helper = lowerer.unionRetagHelper(unionT.unionId, target.unionId, loc, trappable);
    return helper ? { kind: "call", callee: helper, args: [value], type: target, loc } : null;
  };
  let failed = false;
  const tuple = liftedAwaitMap(lowerer, all, tupleT, (values) => ({
    kind: "recordLit",
    fields: inners.map((inner, i) => {
      const read = extract({ kind: "arrayGet", arr: values, index: { kind: "numLit", value: i, type: F64, loc }, type: unionT, loc }, inner);
      if (!read) failed = true;
      return { name: String(i), value: read && namespaceSlot(i) ? lowerer.coerceToExpected(read, shape.fields[i]!.type) : read ?? values };
    }),
    type: tupleT,
    loc,
  }), loc, "alltuple");
  return failed ? null : tuple;
}

/** Whether nothing reads a Promise.all's result: `await Promise.all([...]);`
 * or `void Promise.all([...])` / a bare statement. */
export function promiseAllResultDiscarded(call: ts.CallExpression): boolean {
  const outer = (n: ts.Node): ts.Node | undefined => {
    let at = n;
    while (at.parent && ts.isParenthesizedExpression(at.parent)) at = at.parent;
    return at.parent;
  };
  const parent = outer(call);
  if (!parent) return false;
  if (ts.isExpressionStatement(parent) || ts.isVoidExpression(parent)) return true;
  const statement = ts.isAwaitExpression(parent) ? outer(parent) : undefined;
  return statement !== undefined && ts.isExpressionStatement(statement);
}

/** A discarded Promise.all over entries of any mix: each entry, in order,
 * becomes a Promise<void> (a promise widened to void; a unit value, or the
 * unit arm of a promise-or-unit union, an already-resolved promise, as
 * Promise.all treats non-promise values), and the ordinary promise.all runs
 * over those: the same evaluation order, the same fail-fast rejection.
 * Null when an entry is anything else. */
function discardedPromiseAll(lowerer: Lowerer, elems: IrExpr[], loc: SrcLoc): IrExpr | null {
  const voidT: IrType = { kind: "promise", inner: VOID };
  const entries: IrExpr[] = [];
  for (const entry of elems) {
    const converted = voidPromiseEntry(lowerer, entry, loc);
    if (!converted) return null;
    entries.push(converted);
  }
  return { kind: "intrinsic", name: "promise.all", args: [{ kind: "arrayLit", elems: entries, type: arrayOf(voidT), loc }], type: voidT, loc };
}

/** Whether voidPromiseEntry converts a value of this type. */
function voidPromiseEntryType(lowerer: Lowerer, t: IrType): boolean {
  if (t.kind === "promise" || isUnitType(t)) return true;
  if (t.kind !== "union") return false;
  const arms = lowerer.unions.get(t.unionId)?.arms ?? [];
  return arms.filter((arm) => arm.kind === "promise").length === 1 && arms.every((arm) => arm.kind === "promise" || isUnitType(arm));
}

/** One Promise.all entry as a Promise<void>: a promise widened to void; a
 * unit value, or the unit arm of a promise-or-unit union, an
 * already-resolved promise (Promise.all's treatment of non-promise values).
 * Null for anything else. */
function voidPromiseEntry(lowerer: Lowerer, entry: IrExpr, loc: SrcLoc): IrExpr | null {
  const voidT: IrType = { kind: "promise", inner: VOID };
  const resolved = (): IrExpr => ({ kind: "intrinsic", name: "promise.resolve", args: [], type: voidT, loc });
  const asVoid = (promise: IrExpr): IrExpr =>
    promise.type.kind === "promise" && promise.type.inner.kind === "void" ? promise : { kind: "promiseVoidWiden", value: promise, type: voidT, loc };
  if (!voidPromiseEntryType(lowerer, entry.type)) return null;
  if (entry.type.kind === "promise") return asVoid(entry);
  if (isUnitType(entry.type)) {
    // A unit literal has no effect to keep; anything else still evaluates.
    return entry.kind === "unitLit" ? resolved() : { kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: entry, loc }], result: resolved(), type: voidT, loc };
  }
  const unionId = (entry.type as IrType & { kind: "union" }).unionId;
  const arms = lowerer.unions.get(unionId)?.arms ?? [];
  const promiseArm = arms.find((arm) => arm.kind === "promise")!;
  const held = lowerer.declareHiddenLocal("%allEntry", entry.type);
  const heldRef = varRef(held.id, entry.type, loc);
  const tag = lowerer.armTag(unionId, promiseArm);
  return {
    kind: "seqExpr",
    stmts: [{ kind: "varDecl", localId: held.id, init: entry, loc }],
    result: {
      kind: "ternary",
      cond: { kind: "unionIsTag", unionId, tag, negated: false, value: heldRef, type: BOOL, loc },
      then: asVoid({ kind: "unionNarrow", unionId, tag, value: varRef(held.id, entry.type, loc), type: promiseArm, loc }),
      else_: resolved(),
      type: voidT,
      loc,
    },
    type: voidT,
    loc,
  };
}

/** A discarded Promise.all over an ARRAY value whose elements are promises
 * or promise-or-unit values (`await Promise.all(builders.map((b) => b()))`
 * with `() => void | Promise<void>` builders): each element, in index order,
 * becomes a Promise<void> as voidPromiseEntry converts it, and the ordinary
 * promise.all runs over those. Null for any other element type. */
export function discardedPromiseAllOverArray(lowerer: Lowerer, entries: IrExpr, loc: SrcLoc): IrExpr | null {
  if (entries.type.kind !== "array" || !voidPromiseEntryType(lowerer, entries.type.elem)) return null;
  const arrT = entries.type;
  const elemT = arrT.elem;
  const voidT: IrType = { kind: "promise", inner: VOID };
  const outT = arrayOf(voidT);
  const name = `%promise.allEntries.${irTypeKey(elemT)}`;
  if (lowerer.liftedFnNamed(name) === undefined) {
    const srcRef = varRef("src.0", arrT, loc), outRef = varRef("out.0", outT, loc), iRef = varRef("i.0", F64, loc);
    const element = (): IrExpr => ({ kind: "arrayGet", arr: srcRef, index: iRef, type: elemT, loc });
    const resolved = (): IrExpr => ({ kind: "intrinsic", name: "promise.resolve", args: [], type: voidT, loc });
    const asVoid = (promise: IrExpr): IrExpr =>
      promise.type.kind === "promise" && promise.type.inner.kind === "void" ? promise : { kind: "promiseVoidWiden", value: promise, type: voidT, loc };
    let converted: IrExpr;
    if (elemT.kind === "promise") converted = asVoid(element());
    else if (isUnitType(elemT)) converted = resolved();
    else {
      // The element read is pure: test its tag, then read it again narrowed.
      const unionId = (elemT as IrType & { kind: "union" }).unionId;
      const promiseArm = (lowerer.unions.get(unionId)?.arms ?? []).find((arm) => arm.kind === "promise")!;
      const tag = lowerer.armTag(unionId, promiseArm);
      converted = { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: element(), type: BOOL, loc },
        then: asVoid({ kind: "unionNarrow", unionId, tag, value: element(), type: promiseArm, loc }), else_: resolved(), type: voidT, loc };
    }
    lowerer.liftedFns.push({
      name, params: [{ localId: "src.0", name: "src", type: arrT }], returnType: outT,
      locals: [{ id: "src.0", name: "src", type: arrT, mutable: false }, { id: "out.0", name: "out", type: outT, mutable: false }, { id: "i.0", name: "i", type: F64, mutable: true }],
      body: [
        { kind: "varDecl", localId: "out.0", init: { kind: "arrayLit", elems: [], type: outT, loc }, loc },
        { kind: "for", init: { kind: "varDecl", localId: "i.0", init: { kind: "numLit", value: 0, type: F64, loc }, loc },
          cond: { kind: "bin", op: "<", left: iRef, right: { kind: "arrIntrinsic", method: "length", receiver: srcRef, args: [], type: F64, loc }, type: BOOL, loc },
          update: { kind: "assign", localId: "i.0", value: { kind: "bin", op: "+", left: iRef, right: { kind: "numLit", value: 1, type: F64, loc }, type: F64, loc }, loc },
          body: [{ kind: "exprStmt", expr: { kind: "arrIntrinsic", method: "push", receiver: outRef, args: [converted], type: F64, loc }, loc }], loc },
        { kind: "return", value: outRef, loc },
      ],
      loc,
    });
  }
  return { kind: "intrinsic", name: "promise.all", args: [{ kind: "call", callee: name, args: [entries], type: outT, loc }], type: voidT, loc };
}

/** `Promise.resolve(x)` with `x: T | Promise<T>` (one promise arm): the arm
 * decides at runtime — a promise passes through as itself (every compiled
 * promise is native, so Promise.resolve(p) === p), any other arm fulfills a
 * fresh promise with its value (a unit arm, under a void result, an empty
 * one). Null when an arm cannot fulfill the result's type. */
export function promiseOrValueResolve(lowerer: Lowerer, call: ts.CallExpression, argNode: ts.Expression, unionId: string, loc: SrcLoc): IrExpr | null {
  const arms = lowerer.unions.get(unionId)?.arms ?? [];
  const promises = arms.filter((arm) => arm.kind === "promise");
  if (promises.length !== 1) return null;
  const promiseArm = promises[0] as IrType & { kind: "promise" };
  const resultT = lowerer.mapTypeOf(lowerer.typeOf(call));
  if (resultT?.kind !== "promise" || !typeEquals(resultT.inner, promiseArm.inner)) return null;
  const inner = resultT.inner;
  const unionT: IrType = { kind: "union", unionId };
  const held = lowerer.declareHiddenLocal("%resolveArg", unionT);
  const ref = (): IrExpr => varRef(held.id, unionT, loc);
  const branches: { tag: number; value: IrExpr }[] = [];
  for (const arm of arms) {
    const tag = lowerer.armTag(unionId, arm);
    const narrowed: IrExpr = isUnitType(arm) ? { kind: "unitLit", unit: arm.kind === "nullT" ? "null" : "undefined", type: arm, loc } : { kind: "unionNarrow", unionId, tag, value: ref(), type: arm, loc };
    if (arm === promiseArm) { branches.push({ tag, value: narrowed }); continue; }
    if (inner.kind === "void") {
      if (!isUnitType(arm)) return null;
      branches.push({ tag, value: { kind: "intrinsic", name: "promise.resolve", args: [], type: resultT, loc } });
      continue;
    }
    if (!typeEquals(arm, inner) && !(inner.kind === "union" && lowerer.armTag(inner.unionId, arm) >= 0)) return null;
    const value = typeEquals(arm, inner) ? narrowed : lowerer.coerceToExpected(narrowed, inner);
    branches.push({ tag, value: { kind: "intrinsic", name: "promise.resolve", args: [value], type: resultT, loc } });
  }
  let chain: IrExpr = branches[branches.length - 1]!.value;
  for (let i = branches.length - 2; i >= 0; i--) {
    const b = branches[i]!;
    chain = { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag: b.tag, negated: false, value: ref(), type: BOOL, loc }, then: b.value, else_: chain, type: resultT, loc };
  }
  return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: lowerer.lowerExprExpecting(argNode, unionT), loc }], result: chain, type: resultT, loc };
}

/** `Promise<T> | unit` as one Promise<T | unit>: the promise arm maps its
 * value into the widened union (one tick, as every heterogeneous entry
 * takes), the unit arm is an already-resolved promise of itself. Null for
 * any other entry type. */
function promiseOrUnitEntry(lowerer: Lowerer, entry: IrExpr, loc: SrcLoc): IrExpr | null {
  if (entry.type.kind !== "union") return null;
  const unionId = entry.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms ?? [];
  const promises = arms.filter((arm) => arm.kind === "promise") as (IrType & { kind: "promise" })[];
  const units = arms.filter((arm) => isUnitType(arm));
  if (promises.length !== 1 || units.length === 0 || promises.length + units.length !== arms.length) return null;
  const inner = promises[0]!.inner;
  if (inner.kind === "void" || inner.kind === "union") return null;
  const widened: IrType = { kind: "union", unionId: lowerer.unions.intern([inner, ...units]) };
  const resultT: IrType = { kind: "promise", inner: widened };
  const held = lowerer.declareHiddenLocal("%allEntry", entry.type);
  const ref = (): IrExpr => varRef(held.id, entry.type, loc);
  const promiseTag = lowerer.armTag(unionId, promises[0]!);
  const mapped = liftedAwaitMap(lowerer, { kind: "unionNarrow", unionId, tag: promiseTag, value: ref(), type: promises[0]!, loc },
    widened, (value) => lowerer.coerceToExpected(value, widened), loc, "allunit");
  let otherwise: IrExpr | null = null;
  for (const unit of units) {
    const tag = lowerer.armTag(unionId, unit);
    const settled: IrExpr = { kind: "intrinsic", name: "promise.resolve",
      args: [lowerer.coerceToExpected({ kind: "unitLit", unit: unit.kind === "nullT" ? "null" : "undefined", type: unit, loc }, widened)], type: resultT, loc };
    otherwise = otherwise === null ? settled : { kind: "ternary", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: ref(), type: BOOL, loc }, then: settled, else_: otherwise, type: resultT, loc };
  }
  return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: entry, loc }], result: {
    kind: "ternary", cond: { kind: "unionIsTag", unionId, tag: promiseTag, negated: false, value: ref(), type: BOOL, loc },
    then: mapped, else_: otherwise!, type: resultT, loc }, type: resultT, loc };
}
