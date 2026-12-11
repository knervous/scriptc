// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "../ts7/adapter.js";
import { BOOL, DYN, F64, STRING, RUNTIME_ERROR_CLASSES, typeEquals, typeKey, type IrExpr, type IrFunction, type IrStmt, type IrType, type SrcLoc } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { transformStmtList } from "../../ir/traverse.js";
import { isJsSourceFile, locOf } from "../program.js";
import { classKeyedInstances, exactClassCapsules, tsUntyped } from "../browser-target.js";
import { newFnCtx, nodeThrowExpr, type Lowerer } from "./lowerer.js";
import { classMemberNameOf, findGenericMethodOn, findGenericStaticOn, findMethodOn, findStaticOn, genericOverrideBelow, receiverDependentStatic, staticAccessorCall, staticSpecialization, type ClassInfo } from "./lower-classes.js";
import { canEraseGenericInstance, erasedGenericInstance, funcTypeFromParamShapes, implicitDefaultInstance, type GenericFnInfo, type ParamShape } from "./lower-calls.js";
import { errorToStringMethod } from "./error-methods.js";
import { classCallbackValue, isClassCallback } from "./class-callbacks.js";
import { functionSourceText } from "./function-source-text.js";
import { hasLexicalPrivateReference, hasStaticThis } from "./static-this.js";

export interface ClassMethodValueSelection {
  expression: ts.PropertyAccessExpression;
  info: ClassInfo;
  method: string;
  fallback: IrExpr;
  fn: IrFunction;
  checked: boolean;
  values: Map<string, IrExpr>;
}

/** A method value retains its declaration's identity, not the receiver from
 * extraction. Its native thunk validates the receiver supplied at call time. */
export function lowerClassMethodValue(lowerer: Lowerer, expr: ts.PropertyAccessExpression, info: ClassInfo): IrExpr | null {
  const method = expr.name.text;
  if (method === "toString" && findMethodOn(lowerer, info, method)?.declarer.builtinError) {
    return errorToStringMethod(lowerer, lowerer.lowerExpr(expr.expression));
  }
  const loc = locOf(expr);
  const receiver = lowerer.lowerExpr(expr.expression);
  // A JS checker may name a class while the value is held in checked
  // storage. Read its actual property so own replacements and getters
  // participate, and never pass a dynamic value to a native selector.
  if (receiver.type.kind === "dyn") return { kind: "dynKeyGet", value: receiver,
    key: { kind: "strLit", value: method, type: STRING, loc }, type: DYN, loc };
  let value = methodValue(lowerer, expr, info);
  if (!value) return null;
  const callback = isClassCallback(lowerer, info, method);
  const local = callback ? lowerer.declareHiddenLocal("%callbackReceiver", receiver.type) : null;
  const reference = local ? varRef(local.id, receiver.type, loc) : receiver;
  const finish = (result: IrExpr): IrExpr => {
    if (!local) return result;
    const selected = classCallbackValue(lowerer, reference, method, result, loc);
    return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: local.id, init: receiver, loc }], result: selected, type: selected.type, loc };
  };
  const checked = isJsSourceFile(expr.getSourceFile()) && lowerer.dynConvertible(value.type);
  if (checked) value = lowerer.coerceToExpected(value, DYN);
  // Select the declaration when extracting the value. Calling the value
  // later must not redispatch the method name on a different receiver.
  const name = `%method.select:${info.def.name}.${method}:${checked ? "checked" : "typed"}`;
  const receiverType: IrType = { kind: "object", className: info.def.name };
  if (!lowerer.classMethodValueHelpers.has(name)) {
    const body: IrStmt[] = [];
    body.push({ kind: "return", value, loc });
    const fn: IrFunction = { name, params: [{ localId: "this.0", name: "this", type: receiverType }], returnType: value.type,
      locals: [{ id: "this.0", name: "this", type: receiverType, mutable: false }], body, loc };
    lowerer.liftedFns.push(fn);
    lowerer.classMethodValueSelections.set(name, { expression: expr, info, method, fallback: value, fn, checked, values: new Map() });
    lowerer.classMethodValueHelpers.add(name);
  }
  return finish({ kind: "call", callee: name, args: [reference], type: value.type, loc });
}

/** Method extraction selects only constructible descendants, then expands
 * at the same reachability fixed point as constructors. A late class must
 * join an existing selector without reaching every imported subclass. */
export function refreshClassMethodValueSelections(lowerer: Lowerer): boolean {
  let changed = false;
  for (const selection of lowerer.classMethodValueSelections.values()) {
    let added = false;
    for (const candidate of lowerer.classes.values()) {
      if (candidate === selection.info || selection.values.has(candidate.def.name) ||
          !lowerer.classCanBeConstructed(candidate) || !lowerer.isSubclassOf(candidate.def.name, selection.info.def.name) ||
          !candidate.methods.has(selection.method)) continue;
      let value = methodValue(lowerer, selection.expression, candidate);
      if (value && selection.checked) value = lowerer.coerceToExpected(value, DYN);
      if (!value || !typeEquals(value.type, selection.fallback.type)) lowerer.unsupported("SC1090", selection.expression, "method values with incompatible override signatures");
      selection.values.set(candidate.def.name, value);
      added = true;
    }
    if (!added) continue;
    const loc = selection.fn.loc;
    const receiver = varRef("this.0", selection.fn.params[0]!.type, loc);
    const values = [...selection.values].sort(([a], [b]) => lowerer.isSubclassOf(a, b) ? -1 : lowerer.isSubclassOf(b, a) ? 1 : 0);
    selection.fn.body = values.map(([className, value]): IrStmt => ({ kind: "if",
      cond: { kind: "instanceOf", value: receiver, className, type: BOOL, loc },
      then: [{ kind: "return", value, loc }], else_: null, loc }));
    selection.fn.body.push({ kind: "return", value: selection.fallback, loc });
    changed = true;
  }
  return changed;
}

function methodValue(lowerer: Lowerer, expr: ts.PropertyAccessExpression, info: ClassInfo): IrExpr | null {
  return classMethodValue(lowerer, expr, info, expr.name.text, locOf(expr));
}

/** A generic method (explicit type parameters) whose erased instance can stand for it as a value: declared with a body, no
 * descendant overrides it (generic methods have no vtable slot), and no type parameter is semantic. */
export function erasableGenericMethod(lowerer: Lowerer, info: ClassInfo, method: string, generic: { declarer: ClassInfo; info: GenericFnInfo }): boolean {
  return generic.declarer.decl !== undefined && canEraseGenericInstance(lowerer, generic.info) &&
    !lowerer.overrideBelow(info, method) && !genericOverrideBelow(lowerer, info, method);
}

/** Whether `method` can be read as a value: a plain method, or a generic one with an implicit-parameter or erased instance (one
 * whose erased signature does not map, such as a constructor-typed parameter, has none). */
export function methodHasValue(lowerer: Lowerer, info: ClassInfo, method: string): boolean {
  const generic = findMethodOn(lowerer, info, method) ? null : findGenericMethodOn(lowerer, info, method);
  if (!generic) return true;
  return (generic.info.implicitParams !== undefined && generic.declarer.decl !== undefined && !lowerer.overrideBelow(info, method) && !genericOverrideBelow(lowerer, info, method)) ||
    erasableGenericMethod(lowerer, info, method, generic);
}

export function classMethodValue(lowerer: Lowerer, blame: ts.Node, info: ClassInfo, method: string, loc: SrcLoc): IrExpr | null {
  const found = findMethodOn(lowerer, info, method);
  const generic = found ? null : findGenericMethodOn(lowerer, info, method);
  if (!found && !generic) return null;
  const declaration = found?.declarer ?? generic!.declarer;
  const reflected = declaration.prototypeMethodValues?.get(method);
  if (reflected) return reflected;
  const checkedMethod = reflectedClassMethodValue(lowerer, declaration, method);
  if (checkedMethod) return checkedMethod;
  let owner: ClassInfo;
  let params: ParamShape[];
  let ret: IrType;
  let callee: string;
  if (found) {
    owner = found.declarer;
    params = found.sig.params;
    ret = found.sig.ret;
    callee = `%${owner.def.name}.${method}`;
    // An abstract method's value runs the receiver's own implementation.
    if (found.sig.abstract) { if (lowerer.overrideBelow(owner, method)) lowerer.noteVirtualEdge(owner, method); }
    else if (!owner.builtinError) lowerer.noteEdge(callee);
  } else if (generic?.info.implicitParams && generic.declarer.decl &&
      !lowerer.overrideBelow(info, method) && !genericOverrideBelow(lowerer, info, method)) {
    owner = generic.declarer;
    const instance = implicitDefaultInstance(lowerer, owner.decl!, generic.info);
    params = instance.params;
    ret = instance.returnType;
    callee = instance.name;
  } else {
    // A generic method with explicit type parameters read as a value (prototype reflection, an untyped property read): its erased
    // instance (each type parameter at its constraint, or checked-dynamic), unless a descendant overrides it (no vtable slot selects).
    const erased = generic && erasableGenericMethod(lowerer, info, method, generic)
      ? erasedGenericInstance(lowerer, blame, generic.info) : null;
    if (!erased) lowerer.unsupported("SC1090", blame, "values of builtin or unspecialized generic methods");
    owner = generic!.declarer;
    params = erased.params;
    ret = erased.returnType;
    callee = erased.name;
    lowerer.noteEdge(callee);
  }
  const type = funcTypeFromParamShapes(params, ret);
  const name = `%method.value:${callee}`;
  if (!lowerer.classMethodValueHelpers.has(name)) {
    const thunkParams = params.map((param, i) => ({ localId: `p.${i}`, name: `p${i}`, type: param.type }));
    const receiverType: IrType = { kind: "object", className: owner.def.name };
    const receiverName = `%method.receiver:${owner.def.name}`;
    if (!lowerer.classMethodValueHelpers.has(receiverName)) {
      lowerer.liftedFns.push({ name: receiverName, params: [{ localId: "this.0", name: "this", type: DYN }], returnType: receiverType,
        locals: [{ id: "this.0", name: "this", type: DYN, mutable: false }],
        body: [{ kind: "return", value: { kind: "dynCheck", value: varRef("this.0", DYN, loc), type: receiverType, loc }, loc }], loc });
      lowerer.classMethodValueHelpers.add(receiverName);
    }
    const receiver: IrExpr = { kind: "call", callee: receiverName,
      args: [{ kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc }], type: receiverType, loc };
    const call: IrExpr = owner.builtinError ? {
      kind: "libCall", fn: "error.toString", args: [receiver], type: ret, loc,
    } : found?.sig.abstract ? !lowerer.overrideBelow(owner, method) ? nodeThrowExpr(1, "", `this.${method} is not a function`, ret, loc) : {
      kind: "virtualCall", className: owner.def.name, method, args: [receiver, ...thunkParams.map((p) => varRef(p.localId, p.type, loc))], type: ret, loc,
    } : {
      kind: "call", callee, args: [receiver, ...thunkParams.map((p) => varRef(p.localId, p.type, loc))], type: ret, loc,
    };
    const fn: IrFunction = {
      name, params: thunkParams, returnType: ret,
      locals: thunkParams.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
      body: ret.kind === "void"
        ? [{ kind: "exprStmt", expr: call, loc }, { kind: "return", value: null, loc }]
        : [{ kind: "return", value: call, loc }], loc,
    };
    // The method's own text, when a `.toString` read can name it (function-source-text.ts).
    const member = owner.decl?.members.find((m) => ts.isMethodDeclaration(m) && m.body !== undefined &&
      (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) && m.name.text === method);
    const sourceText = member ? functionSourceText(lowerer, member) : undefined;
    if (sourceText !== undefined) fn.sourceText = sourceText;
    lowerer.liftedFns.push(fn);
    lowerer.classMethodValueHelpers.add(name);
  }
  return { kind: "closure", fnName: name, captures: [], type, loc };
}

/** Public JS prototype methods are ordinary callables over their actual
 * receiver, including descriptor-created copies of class instances. */
export function reflectedClassMethodValue(lowerer: Lowerer, info: ClassInfo, method: string): IrExpr | null {
  return reflectedMethodValue(lowerer, info, method, false);
}

/** Static JavaScript methods retain their identity and receive the class
 * value supplied by the call, including inherited and detached methods. */
export function reflectedClassStaticMethodValue(lowerer: Lowerer, info: ClassInfo, method: string): IrExpr | null {
  return reflectedMethodValue(lowerer, info, method, true);
}

/** experimentalTsUntyped: the static method or getter `name` a TypeScript class declares, read from its boxed class by untyped
 * code: the compiled function as a value (its `this` is the class it is read from), or what the getter answers. One that has no
 * such form (its signature doesn't convert) throws by name, since undefined would be a silent wrong answer. Null when the class
 * declares no such static, or is JavaScript. */
export function untypedStaticValue(lowerer: Lowerer, info: ClassInfo, name: string, loc: SrcLoc): IrExpr | null {
  if (!tsUntyped() || name.startsWith("#") || name.includes(":")) return null;
  const method = findStaticOn(lowerer, info, name);
  if (method?.field) return null;
  const getter = method ? null : findStaticOn(lowerer, info, `get:${name}`);
  const generic = method || getter ? null : findGenericStaticOn(lowerer, info, name);
  const declarer = (method ?? getter ?? generic)?.declarer;
  if (!declarer?.decl || isJsSourceFile(declarer.decl.getSourceFile())) return null;
  const member = (method ?? getter)?.method?.member;
  const value = ((): IrExpr | null => {
    const receiverIsThis = (decl: ts.Node): boolean => declarer === info || !hasLexicalPrivateReference(decl);
    if (getter?.method?.member.body && hasStaticThis(getter.method.member) && declarer !== info) return null;
    if (getter?.method) return staticAccessorCall(lowerer, declarer, `get:${name}`, getter.method.ret, [], loc);
    let open = generic?.info;
    if (method?.method && member && ts.isMethodDeclaration(member) && member.body && hasStaticThis(member)) {
      open = receiverDependentStatic(declarer, method.method, member, name);
    } else if (method?.method) {
      const type = funcTypeFromParamShapes(method.method.params, method.method.ret);
      const fnName = `%${declarer.def.name}.static:${name}`;
      if (!lowerer.dynConvertible(type)) return null;
      lowerer.noteEdge(fnName);
      return { kind: "closure", fnName, captures: [], type, loc };
    }
    if (!open || hasStaticThis(open.decl) && !receiverIsThis(open.decl)) return null;
    if (hasStaticThis(open.decl)) open = staticSpecialization(open, info);
    const erased = canEraseGenericInstance(lowerer, open) ? erasedGenericInstance(lowerer, declarer.decl!, open) : null;
    if (!erased) return null;
    lowerer.noteEdge(erased.name);
    return { kind: "closure", fnName: erased.name, captures: [], type: funcTypeFromParamShapes(erased.params, erased.returnType), loc };
  })();
  return value && lowerer.dynConvertible(value.type) ? lowerer.coerceToExpected(value, DYN)
    : nodeThrowExpr(1, "", `scriptc: the static '${name}' of class ${info.def.jsName ?? info.def.name} has no untyped form`, DYN, loc);
}

function reflectedMethodValue(lowerer: Lowerer, info: ClassInfo, method: string, staticMethod: boolean): IrExpr | null {
  const existing = (staticMethod ? info.staticMethodValues : info.prototypeMethodValues)?.get(method);
  if (existing) return existing;
  const declaration = info.decl;
  if (!declaration) return null;
  const member = declaration.members.find((member) => {
    if ((!ts.isMethodDeclaration(member) && !ts.isAccessor(member)) || !member.name ||
        !!ts.getModifiers(member)?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword) !== staticMethod) return false;
    const name = classMemberNameOf(lowerer, member.name);
    return (ts.isMethodDeclaration(member) ? name : ts.isGetAccessor(member) ? `get:${name}` : ts.isSetAccessor(member) ? `set:${name}` : null) === method;
  });
  if (!member || (!ts.isMethodDeclaration(member) && !ts.isAccessor(member)) || !member.body) return null;
  let needsNativeReceiver = !isJsSourceFile(declaration.getSourceFile()) || info.localClass !== undefined ||
    lowerer.errorHierarchyClassOf(info.def.name);
  ts.walkPreorder(member, (node) => {
    if (ts.isPrivateIdentifier(node) || node.kind === ts.SyntaxKind.SuperKeyword) needsNativeReceiver = true;
  });
  if (needsNativeReceiver) return null;
  const context = newFnCtx(false, null, null, DYN);
  const previousClass = lowerer.currentClass;
  lowerer.currentClass = info;
  lowerer.fnStack.push(context);
  try {
    const value = lowerer.lowerLambda(member);
    if (value.kind === "closure" && value.captures.length === 0) {
      const body = lowerer.liftedFns.find((fn) => fn.name === value.fnName);
      if (body?.captures?.length === 0) delete body.captures;
    }
    const cache = staticMethod ? info.staticMethodValues ??= new Map() : info.prototypeMethodValues ??= new Map();
    cache.set(method, value);
    return value;
  } finally {
    lowerer.fnStack.pop();
    lowerer.currentClass = previousClass;
  }
}

/** Whether instances of `info` are boxed under their own class (classKeyedInstances): a program class whose root is one too.
 * Then a value's key is its class: no arm looks for it under an ancestor's key. */
export function boxedAsItsClass(info: ClassInfo): boolean {
  if (!classKeyedInstances() || info.def.runtime || info.builtinEmitter || info.builtinStream || info.builtinError) return false;
  for (let at = info.base; at; at = at.base) if (at.def.runtime || at.builtinEmitter || at.builtinStream || at.builtinError) return false;
  return true;
}

/** The class a `dyn.typedRefIs` test of a value boxed under its own class names, with the local it tests, or null. */
function classTestOf(lowerer: Lowerer, stmt: IrStmt): { local: string; key: string; receiver: IrExpr } | null {
  if (stmt.kind !== "if" || stmt.else_ !== null || stmt.cond.kind !== "libCall" || stmt.cond.fn !== "dyn.typedRefIs") return null;
  const [receiver, key] = stmt.cond.args;
  if (receiver?.kind !== "varRef" || key?.kind !== "strLit" || !key.value.startsWith("object:")) return null;
  const info = lowerer.classes.get(key.value.slice("object:".length));
  return info && boxedAsItsClass(info) ? { local: receiver.localId, key: key.value, receiver } : null;
}

/** A generated table's run of class arms (one `if` per class, each testing the same value for exactly its class) as one
 * switch by class (ir/class-case.ts). A value has one class, so the arms answer alike in any order. */
export function foldClassArms(lowerer: Lowerer, functions: readonly IrFunction[]): void {
  if (!exactClassCapsules()) return;
  for (const fn of functions) {
    if (!fn.name.startsWith("%") || fn.body.length < 3) continue;
    const out: IrStmt[] = [];
    for (let i = 0; i < fn.body.length;) {
      const first = classTestOf(lowerer, fn.body[i]!);
      const keys = new Set<string>();
      let end = i;
      if (first && fn.locals.some((local) => local.id === first.local && !local.mutable)) {
        for (; end < fn.body.length; end++) {
          const test = classTestOf(lowerer, fn.body[end]!);
          if (!test || test.local !== first.local || keys.has(test.key)) break;
          keys.add(test.key);
        }
      }
      if (!first || end - i < 3) {
        out.push(...fn.body.slice(i, Math.max(end, i + 1)));
        i = Math.max(end, i + 1);
        continue;
      }
      const loc = fn.body[i]!.loc;
      const table = [...keys].map((key, at) => `${at + 1} ${key}`).join("\n");
      out.push({ kind: "switch", loc, disc: { kind: "libCall", fn: "dyn.classCase", args: [first.receiver, { kind: "strLit", value: table, type: STRING, loc }], type: F64, loc },
        cases: fn.body.slice(i, end).map((stmt, at) => ({ test: { kind: "numLit", value: at + 1, type: F64, loc },
          body: [{ kind: "block", body: stmt.kind === "if" ? stmt.then : [], loc }, { kind: "break", loc }] })) });
      i = end;
    }
    if (out.length !== fn.body.length) fn.body = out;
  }
}

/** Complete adapters after all native class bodies and instantiations exist. */
export function finalizeClassMethodValues(lowerer: Lowerer, functions: IrFunction[]): void {
  const byName = new Map(functions.map((fn) => [fn.name, fn]));
  for (const fn of [...functions]) {
    if (fn.name.startsWith("%method.receiver:") && fn.returnType.kind === "object") {
      const owner = fn.returnType.className;
      const loc = fn.loc;
      const receiver = varRef("this.0", DYN, loc);
      const branches: IrStmt[] = [];
      if (lowerer.isSubclassOf(owner, "%Error")) {
        const base: IrExpr = { kind: "dynCheck", value: receiver, type: { kind: "object", className: "%Error" }, loc };
        branches.push({ kind: "if", cond: { kind: "dynTest", test: "error", value: receiver, type: BOOL, loc }, then: [
          { kind: "if", cond: { kind: "instanceOf", value: base, className: owner, type: BOOL, loc }, then: [
            { kind: "return", value: owner === "%Error" ? base : { kind: "downcast", value: base, type: fn.returnType, loc }, loc },
          ], else_: null, loc },
        ], else_: null, loc });
      }
      const ownerInfo = lowerer.classes.get(owner);
      const byNumber = ownerInfo !== undefined && boxedAsItsClass(ownerInfo);
      if (byNumber) branches.push({ kind: "if", cond: { kind: "libCall", fn: "dyn.classInstanceOf", args: [receiver,
        { kind: "strLit", value: typeKey(fn.returnType), type: STRING, loc }], type: BOOL, loc },
        then: [{ kind: "return", value: { kind: "dynCheck", value: receiver, type: fn.returnType, loc }, loc }], else_: null, loc });
      else for (const info of lowerer.classes.values()) {
        const name = info.def.name;
        if (RUNTIME_ERROR_CLASSES.has(name)) continue;
        if (!lowerer.isSubclassOf(name, owner) && !lowerer.isSubclassOf(owner, name) && name !== owner) continue;
        const type: IrType = { kind: "object", className: name };
        const checked: IrExpr = { kind: "dynCheck", value: receiver, type, loc };
        const value: IrExpr = name === owner ? checked : lowerer.isSubclassOf(name, owner)
          ? { kind: "upcast", value: checked, type: fn.returnType, loc }
          : { kind: "downcast", value: checked, type: fn.returnType, loc };
        const returned: IrStmt = { kind: "return", value, loc };
        const then: IrStmt[] = name === owner || lowerer.isSubclassOf(name, owner) ? [returned] : [{
          kind: "if", cond: { kind: "instanceOf", value: checked, className: owner, type: BOOL, loc }, then: [returned], else_: null, loc,
        }];
        branches.push({ kind: "if", cond: { kind: "libCall", fn: "dyn.typedRefIs", args: [receiver, { kind: "strLit", value: typeKey(type), type: STRING, loc }], type: BOOL, loc }, then, else_: null, loc });
      }
      fn.body.unshift(...branches);
    }
    if (!fn.name.startsWith("%method.value:")) continue;
    const target = byName.get(fn.name.slice("%method.value:".length));
    const thisParam = target?.params[0];
    if (!target || !thisParam || target.async || target.generator) continue;
    const usesThis = !!target.classCaptures?.length || namesLocal(target.body, thisParam.localId);
    if (usesThis) continue;
    // A method that never uses this remains callable when detached.
    const name = `%method.receiverless:${target.name}`;
    // A local class's method that reads no capture carries an empty classCaptures list; without its receiver it has none.
    const { classCaptures: _unused, ...receiverless } = target;
    functions.push({ ...receiverless, name, params: target.params.slice(1), locals: target.locals.filter((local) => local.id !== thisParam.localId) });
    fn.body = transformStmtList(fn.body, { stmt: (stmt) => stmt, expr: (expr) =>
      expr.kind === "call" && expr.callee === target.name ? { ...expr, callee: name, args: expr.args.slice(1) } : expr });
  }
}

/** True when any node under `node` names the local `id` — a read, an assignment
 * target, a declaration, a closure capture list, a box or a loop binding, whatever
 * the node kind. String literals are values, not names. */
function namesLocal(node: unknown, id: string): boolean {
  if (typeof node === "string") return node === id;
  if (Array.isArray(node)) return node.some((item) => namesLocal(item, id));
  if (!node || typeof node !== "object") return false;
  const obj = node as Record<string, unknown>;
  if (obj["kind"] === "strLit") return false;
  for (const key of Object.keys(obj)) {
    if (key === "loc") continue;
    if (namesLocal(obj[key], id)) return true;
  }
  return false;
}
