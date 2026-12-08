// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "../ts7/adapter.js";
import { BOOL, DYN, type IrExpr, type IrFunction, type IrType, type SrcLoc } from "../../ir/ir.js";
import { varRef } from "../../ir/build.js";
import { isJsSourceFile } from "../program.js";
import { classValueRef, findStaticOn, findGenericStaticOn, type ClassInfo } from "./lower-classes.js";
import { hasRuntimeStatics } from "./class-runtime-statics.js";
import { dynUndefinedExpr, type Lowerer } from "./lowerer.js";
import { llvmLaneTarget } from "../browser-target.js";

const constructorMembers = new Set([
  "name", "length", "prototype", "__proto__", "constructor", "call", "apply", "bind",
  "arguments", "caller", "toString", "toLocaleString", "valueOf", "hasOwnProperty",
  "isPrototypeOf", "propertyIsEnumerable", "__defineGetter__", "__defineSetter__",
  "__lookupGetter__", "__lookupSetter__",
]);

/** Expando data on an exact JS constructor. Declared statics and Function
 * members retain their existing lowering; this bag cannot replace them. */
export function classStaticDataFor(lowerer: Lowerer, info: ClassInfo, name: string, loc: SrcLoc): IrExpr | null {
  if (!info.decl || !isJsSourceFile(info.decl.getSourceFile()) || name.startsWith("#") || constructorMembers.has(name)) return null;
  if (findStaticOn(lowerer, info, name) || findGenericStaticOn(lowerer, info, name)) return null;
  for (let c: ClassInfo | null = info; c; c = c.base) {
    if (c.decl?.members.some((m) => m.name &&
      ts.canHaveModifiers(m) && ts.getModifiers(m)?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword) &&
      (ts.isComputedPropertyName(m.name) || ((ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) && m.name.text === name)))) return null;
  }
  return classStaticData(lowerer, info, loc);
}

export function classStaticData(lowerer: Lowerer, info: ClassInfo, loc: SrcLoc): IrExpr | null {
  if (info.callableBase || llvmLaneTarget() && !info.decl) return null;
  if (info.localClass || info.runtimeStatics || info.mixinInstance || info.generic || info.genericInstance || info.classDecorators || info.def.runtime || info.builtinEmitter || info.builtinStream || info.builtinError) return null;
  if (info.staticDataHelper === undefined) {
    // A mixin instance in the chain (`class B extends Mixin(A)`) declares its statics in its body; the bag chain goes on
    // to the class the mixin extends, where undeclared statics written on that class live.
    let baseInfo = info.base;
    while (baseInfo?.mixinInstance && !hasRuntimeStatics(baseInfo)) baseInfo = baseInfo.base;
    const base = baseInfo && !baseInfo.builtinError ? classStaticData(lowerer, baseInfo, loc) : null;
    if (baseInfo && !baseInfo.builtinError && base === null) return null;
    const name = `%static.data.${info.def.name}`;
    const globalId = `%g.${name}`;
    const readyId = `${globalId}.ready`;
    info.staticDataHelper = name;
    // The LLVM lane's class object carries a property table of its own, which every read of the boxed class answers from
    // (`ctor[key]`, Object.keys(ctor)): the class value itself is the storage, chained to its base's.
    const live = llvmLaneTarget() ? lowerer.coerceToExpected(classValueRef(lowerer, info, info.decl!), DYN) : null;
    lowerer.globalsList.push({ id: globalId, name: `${info.def.name}.staticData`, type: DYN, mutable: true });
    lowerer.globalsList.push({ id: readyId, name: `${info.def.name}.staticDataReady`, type: BOOL, mutable: true });
    const helper: IrFunction = {
      name, params: [], returnType: DYN, locals: [], loc,
      body: [
        { kind: "if", cond: { kind: "unary", op: "!", operand: varRef(readyId, BOOL, loc), type: BOOL, loc }, then: [
          { kind: "assign", localId: globalId, value: live
            ? { kind: "libCall", fn: "dyn.classInherit", args: [live, base ?? dynUndefinedExpr(loc)], type: DYN, loc }
            : base
            ? { kind: "libCall", fn: "dyn.objCreate", args: [base], type: DYN, loc }
            : { kind: "dynObjLit", fields: [], type: DYN, loc }, loc },
          { kind: "assign", localId: readyId, value: { kind: "boolLit", value: true, type: BOOL, loc }, loc },
        ], else_: null, loc },
        { kind: "return", value: varRef(globalId, DYN, loc), loc },
      ],
    };
    lowerer.liftedFns.push(helper);
  }
  return { kind: "call", callee: info.staticDataHelper, args: [], type: DYN, loc };
}

/** The dynamic storage of a static a class body does not declare as a field (`C.x = v` after the class, from another
 * module, or through `this` in a static method): the object a keyed write and read go to, or null when the access is
 * not one. A class whose statics are live constructor properties (runtime statics, a callable base) keeps them on the
 * class value itself, so the value read through any receiver of that class (its name, `this`, a class-valued binding)
 * is the JS object, setters and the constructor chain included. Other JS classes keep them in the per-class bag. */
export function classStaticStorageOf(lowerer: Lowerer, receiver: ts.Expression, name: string, loc: SrcLoc): IrExpr | null {
  if (name.startsWith("#")) return null;
  const exact = lowerer.exactClassOfReceiver(receiver);
  if (exact) {
    if (exact.classDecorators?.valueGlobalId !== undefined) return null;
    if (findStaticOn(lowerer, exact, name)?.field || findGenericStaticOn(lowerer, exact, name)) return null;
    if (liveStatics(exact)) {
      if (findStaticOn(lowerer, exact, name)) return null;
      return lowerer.coerceToExpected(classValueRef(lowerer, exact, receiver), DYN);
    }
    return classStaticDataFor(lowerer, exact, name, loc);
  }
  const before = lowerer.diags.length;
  let type: IrType | null = null;
  try { type = lowerer.mapTypeOf(lowerer.typeOf(receiver)); } catch { type = null; } finally { lowerer.diags.length = before; }
  if (type?.kind !== "classval") return null;
  const info = lowerer.classes.get(type.className);
  if (!info || !liveStatics(info) || !isJsSourceFile(receiver.getSourceFile())) return null;
  if (findStaticOn(lowerer, info, name) || findGenericStaticOn(lowerer, info, name)) return null;
  return lowerer.coerceToExpected(lowerer.lowerExpr(receiver), DYN);
}

function liveStatics(info: ClassInfo): boolean {
  return hasRuntimeStatics(info) || info.callableBase !== undefined;
}

/** A pre-pass over the program's JS files: a class whose declared static method or accessor is assigned outside its
 * body (`VertexData.CreatePlane = CreatePlaneVertexData` from a builder module, replacing a throwing placeholder) keeps
 * its statics as live constructor properties, so calls read the assigned function. A compiled static method would go
 * on answering the declaration's body. A decorator helper's call on the class (`__decorateClass([memoize], Device, "isTouch", 1)`)
 * redefines the member the same way. */
export function collectReassignedJsStatics(lowerer: Lowerer, files: readonly ts.SourceFile[]): void {
  const declaredStatic = (decl: ts.ClassLikeDeclaration, name: string): boolean => decl.members.some((m) =>
    (ts.isMethodDeclaration(m) || ts.isAccessor(m)) && m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) &&
    m.name.text === name && ts.getModifiers(m)?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword));
  const reassigned = (owner: ts.Identifier, name: string): void => {
    let symbol = lowerer.checker.getSymbolAtLocation(owner);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = lowerer.checker.getAliasedSymbol(symbol);
    let decl: ts.Node | undefined = symbol ? lowerer.checker.valueDeclarationOf(symbol) : undefined;
    // `const Device = class Device { ... }`, as a bundler writes a decorated class that names itself.
    if (decl && ts.isVariableDeclaration(decl) && decl.initializer) decl = decl.initializer;
    if (!decl || !(ts.isClassDeclaration(decl) || ts.isClassExpression(decl)) || !isJsSourceFile(decl.getSourceFile())) return;
    // Inside the class's own body, a static method writing a sibling is the same story; outside is the common one.
    if (!declaredStatic(decl, name)) return;
    const names = lowerer.reassignedStaticClasses.get(decl) ?? lowerer.reassignedStaticClasses.set(decl, new Set()).get(decl)!;
    names.add(name);
  };
  for (const file of files) {
    if (!isJsSourceFile(file)) continue;
    ts.walkPreorder(file, (node) => {
      if (ts.isCallExpression(node)) {
        const [, owner, key] = node.arguments;
        if (owner && key && ts.isIdentifier(node.expression) && /^__decorate(Class)?\d*$/.test(node.expression.text) && ts.isIdentifier(owner) && ts.isStringLiteral(key)) {
          reassigned(owner, key.text);
        }
        return;
      }
      if (!ts.isBinaryExpression(node)) return;
      const op = node.operatorToken.kind;
      if (op !== ts.SyntaxKind.EqualsToken && (op < ts.SyntaxKind.FirstCompoundAssignment || op > ts.SyntaxKind.LastCompoundAssignment)) return;
      const left = node.left;
      if (!ts.isPropertyAccessExpression(left) || !ts.isIdentifier(left.expression) || !ts.isIdentifier(left.name)) return;
      reassigned(left.expression, left.name.text);
    });
  }
}

/** Lowers a value stored into untyped static storage (see Lowerer.dynStaticSlotValues). */
export function lowerStaticSlotValue(lowerer: Lowerer, value: ts.Expression): IrExpr {
  let inner: ts.Expression = value;
  while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
  const marked = !lowerer.dynStaticSlotValues.has(inner);
  if (marked) lowerer.dynStaticSlotValues.add(inner);
  try {
    return lowerer.lowerExprExpecting(value, DYN);
  } finally {
    if (marked) lowerer.dynStaticSlotValues.delete(inner);
  }
}
