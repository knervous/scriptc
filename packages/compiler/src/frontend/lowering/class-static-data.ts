// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "../ts7/adapter.js";
import {
  BOOL,
  DYN,
  type IrExpr,
  type IrFunction,
  type SrcLoc,
  STRING,
  type IrStmt,
  type IrType,
} from "../../ir/ir.js";
import { dynUndefinedExpr, varRef } from "../../ir/build.js";
import { isJsSourceFile } from "../program.js";
import {
  findStaticOn,
  findGenericStaticOn,
  type ClassInfo,
  classValueRef,
  genericClassValue,
} from "./lower-classes.js";
import type { Lowerer } from "./lowerer.js";
import { llvmLaneTarget, tsUntyped } from "../browser-target.js";
import { hasRuntimeStatics } from "./class-runtime-statics.js";
import { extendsElementOf } from "../heritage-elements.js";

const constructorMembers = new Set([
  "name",
  "length",
  "prototype",
  "__proto__",
  "constructor",
  "call",
  "apply",
  "bind",
  "arguments",
  "caller",
  "toString",
  "toLocaleString",
  "valueOf",
  "hasOwnProperty",
  "isPrototypeOf",
  "propertyIsEnumerable",
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
]);

/** Expando data on an exact JS constructor. Declared statics and Function
 * members retain their existing lowering; this bag cannot replace them. */
export function classStaticDataFor(
  lowerer: Lowerer,
  info: ClassInfo,
  name: string,
  loc: SrcLoc,
): IrExpr | null {
  if (
    !info.decl ||
    !isJsSourceFile(ts.getSourceFileOfNode(info.decl)) ||
    name.startsWith("#") ||
    constructorMembers.has(name)
  )
    return null;
  if (findStaticOn(lowerer, info, name) || findGenericStaticOn(lowerer, info, name)) return null;
  for (let c: ClassInfo | null = info; c; c = c.base) {
    if (
      c.decl?.members?.nodes.some(
        (m) =>
          m.name &&
          ts.canHaveModifiers(m) &&
          ts.getModifiers(m)?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword) &&
          (ts.isComputedPropertyName(m.name) ||
            ((ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) && m.name.text === name)),
      )
    )
      return null;
  }
  return classStaticData(lowerer, info, loc);
}

export function classStaticData(lowerer: Lowerer, info: ClassInfo, loc: SrcLoc): IrExpr | null {
  if (info.callableBase || llvmLaneTarget() && !info.decl) return null;
  // All instances of a generic class have the properties of its one constructor.
  if (tsUntyped()) info = genericClassValue(lowerer, info) ?? info;
  if (info.localClass || info.runtimeStatics || info.mixinInstance || info.generic || info.genericInstance && !tsUntyped() || info.classDecorators || info.def.runtime || info.builtinEmitter || info.builtinStream || info.builtinError) return null;
  if (info.staticDataHelper === undefined) {
    // A mixin instance in the chain (`class B extends Mixin(A)`) declares its statics in its body; the bag chain goes on
    // to the class the mixin extends, where undeclared statics written on that class live.
    let baseInfo = info.base;
    while (baseInfo?.mixinInstance && !hasRuntimeStatics(baseInfo) || tsUntyped() && (baseInfo?.generic || baseInfo?.genericInstance && !genericClassValue(lowerer, baseInfo))) baseInfo = baseInfo.base;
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
      name,
      params: [],
      returnType: DYN,
      locals: [],
      loc,
      body: [
        { kind: "if", cond: { kind: "unary", op: "!", operand: varRef(readyId, BOOL, loc), type: BOOL, loc }, then: [
          { kind: "assign", localId: globalId, value: live
            ? { kind: "libCall", fn: "dyn.classInherit", args: [live, base ?? dynUndefinedExpr(loc)], type: DYN, loc }
            : base
            ? { kind: "libCall", fn: "dyn.objCreate", args: [base], type: DYN, loc }
            : { kind: "dynObjLit", fields: [], type: DYN, loc }, loc },
          ...(live ? compiledStaticFences(lowerer, info, varRef(globalId, DYN, loc), loc) : []),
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

/** The class's own compiled static methods and accessors on its property table, as accessors that refuse: a compiled
 * call (`C.m()`) never reads the table, so a read through an untyped reference (Reflect.get, a class-valued variable, a
 * subclass's [[Prototype]]) would otherwise answer undefined, and a write would change nothing the program calls. The
 * refusal names the class, the member and what to do instead. */
function compiledStaticFences(lowerer: Lowerer, info: ClassInfo, table: IrExpr, loc: SrcLoc): IrStmt[] {
  const display = info.decl && "name" in info.decl && info.decl.name ? info.decl.name.text : info.def.name.replace(/^%|^%m\d+\./, "");
  const keys = new Set<string>();
  for (const member of info.decl?.members.nodes ?? []) {
    if (!(ts.isMethodDeclaration(member) || ts.isAccessor(member)) || !member.name || !(ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))) continue;
    if (!ts.getModifiers(member)?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword) || constructorMembers.has(member.name.text)) continue;
    keys.add(member.name.text);
  }
  const stmts: IrStmt[] = [];
  for (const key of keys) {
    const fence = (access: "read" | "written", params: number): IrExpr => {
      const name = `%static.fence.${info.def.name}.${key}.${access === "read" ? "get" : "set"}`;
      if (lowerer.liftedFnNamed(name) === undefined) {
        const message = `the static '${key}' of class '${display}' ${access} through an untyped reference is not supported yet ` +
          `(its calls are compiled: use ${display}.${key} where the class is named, or assign ${display}.${key} outside the class body, which keeps the class's statics on the class object)`;
        const locals = params ? [{ id: "value", name: "value", type: DYN, mutable: false }] : [];
        lowerer.liftedFns.push({ name, params: params ? [{ localId: "value", name: "value", type: DYN }] : [], returnType: DYN, locals, captures: [], loc,
          body: [{ kind: "runtimeFence", code: "SC1090", message, loc }] });
      }
      return lowerer.coerceToExpected({ kind: "closure", fnName: name, captures: [], type: { kind: "func", params: params ? [DYN] : [], ret: DYN }, loc }, DYN);
    };
    const field = (name: string, value: IrExpr) => ({ key: { kind: "strLit" as const, value: name, type: STRING, loc }, value });
    const flag = (value: boolean) => lowerer.coerceToExpected({ kind: "boolLit", value, type: BOOL, loc }, DYN);
    stmts.push({ kind: "exprStmt", expr: { kind: "libCall", fn: "dyn.defineProperty", args: [table,
      lowerer.coerceToExpected({ kind: "strLit", value: key, type: STRING, loc }, DYN),
      { kind: "dynObjLit", fields: [field("get", fence("read", 0)), field("set", fence("written", 1)), field("enumerable", flag(false)), field("configurable", flag(true))], type: DYN, loc },
    ], type: DYN, loc }, loc });
  }
  return stmts;
}

/** A pre-pass over the program's JS files: a class whose declared static method or accessor is assigned outside its
 * body (`VertexData.CreatePlane = CreatePlaneVertexData` from a builder module, replacing a throwing placeholder) keeps
 * its statics as live constructor properties, so calls read the assigned function. A compiled static method would go
 * on answering the declaration's body. A decorator helper's call on the class (`__decorateClass([memoize], Device, "isTouch", 1)`)
 * redefines the member the same way. */
export function collectReassignedJsStatics(lowerer: Lowerer, files: readonly ts.SourceFile[]): void {
  const declaredStatic = (decl: ts.ClassLikeDeclaration, name: string): boolean => decl.members.nodes.some((m) =>
    (ts.isMethodDeclaration(m) || ts.isAccessor(m)) && m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) &&
    m.name.text === name && ts.getModifiers(m)?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword));
  // The class a name holds: its declaration, `const Device = class Device { ... }` (a bundler's decorated class that names
  // itself), or an alias of such a binding (`var Entity = _Entity`), through imports.
  const classDeclOf = (expr: ts.Expression, depth = 0): ts.ClassDeclaration | ts.ClassExpression | null => {
    while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
    if (ts.isClassExpression(expr)) return expr;
    if (!ts.isIdentifier(expr) || depth > 8) return null;
    let symbol = lowerer.checker.getSymbolAtLocation(expr);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = lowerer.checker.getAliasedSymbol(symbol);
    const decl = symbol ? lowerer.checker.valueDeclarationOf(symbol) : undefined;
    if (!decl) return null;
    if (ts.isClassDeclaration(decl) || ts.isClassExpression(decl)) return decl;
    if (!ts.isVariableDeclaration(decl)) return null;
    if (decl.initializer) return classDeclOf(decl.initializer, depth + 1);
    // `var _a; ... _a = class { ... }` (esbuild's class expression in a factory): the one class assigned to the binding.
    const assigned = classesAssignedTo(decl, symbol!);
    return assigned.length === 1 ? assigned[0]! : null;
  };
  const classesAssignedTo = (decl: ts.VariableDeclaration, symbol: ts.Symbol): ts.ClassExpression[] => {
    const found: ts.ClassExpression[] = [];
    let scope: ts.Node = decl;
    while (scope.parent && !ts.isFunctionLike(scope) && !ts.isSourceFile(scope)) scope = scope.parent;
    ts.walkPreorder(scope, (node) => {
      if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !ts.isIdentifier(node.left)) return undefined;
      let right = node.right;
      while (ts.isParenthesizedExpression(right)) right = right.expression;
      if (ts.isClassExpression(right) && lowerer.checker.getSymbolAtLocation(node.left) === symbol) found.push(right);
      return undefined;
    });
    return found;
  };
  const baseDeclOf = (decl: ts.ClassLikeDeclaration): ts.ClassDeclaration | ts.ClassExpression | null => {
    const heritage = extendsElementOf(decl);
    return heritage ? classDeclOf(heritage.expression) : null;
  };
  const reassigned = (owner: ts.Identifier, name: string): void => {
    // The class itself, or the nearest base that declares the static: an assignment on a subclass shadows the inherited
    // member (@dnd-kit's `_AutoScroller.configure = configurator(_AutoScroller)` over its base Plugin's `static
    // configure`), so the declaring class's statics go live and its subclasses inherit them as live constructor
    // properties, where the subclass's own value is found first.
    let decl = classDeclOf(owner);
    for (let depth = 0; decl && !declaredStatic(decl, name) && depth < 32; depth++) decl = baseDeclOf(decl);
    // Inside the class's own body, a static method writing a sibling is the same story; outside is the common one.
    if (!decl || !isJsSourceFile(decl.getSourceFile())) return;
    const names = lowerer.reassignedStaticClasses.get(decl) ?? lowerer.reassignedStaticClasses.set(decl, new Set()).get(decl)!;
    names.add(name);
  };
  for (const file of files) {
    if (!isJsSourceFile(file)) continue;
    ts.walkPreorder(file, (node) => {
      if (ts.isCallExpression(node)) {
        const [, owner, key] = node.arguments.nodes;
        if (owner && key && ts.isIdentifier(node.expression) && /^__decorate(Class)?\d*$/.test(node.expression.text) && ts.isIdentifier(owner) && ts.isStringLiteral(key)) {
          reassigned(owner, key.text);
        }
        // esbuild's helpers that write a class's statics after its body: `__publicField(_X, "key", value)` (a static field
        // its target lowers out of the body), `__name(_X, "X")` (keepNames: the class's name), and a static member's
        // `__decorateElement(init, flags, "key", decorators, _X)` (flags with 8 set).
        // A static no class of its chain declares (a field lowered out of the body, `name`) is written on the class object
        // itself: the class's statics live there too.
        const written = ts.isIdentifier(node.expression) ? esbuildStaticWrite(node.expression.text, node.arguments.nodes) : null;
        if (written) {
          reassigned(written.owner, written.key);
          const own = classDeclOf(written.owner);
          if (own && isJsSourceFile(own.getSourceFile())) {
            const names = lowerer.reassignedStaticClasses.get(own) ?? lowerer.reassignedStaticClasses.set(own, new Set()).get(own)!;
            names.add(written.key);
          }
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
  // A JS class that a class with live statics extends keeps its own statics live too (the mirror of the rule that the
  // subclasses of such a class inherit them as live constructor properties): the subclass's [[Prototype]] is then a class
  // whose static members are its properties, which `super.m()` in a static method and esbuild's `__superGet(_C, _C, "m")`
  // (Reflect.get on Object.getPrototypeOf(_C)) read.
  const pending = [...lowerer.reassignedStaticClasses.keys()];
  for (let decl = pending.pop(); decl; decl = pending.pop()) {
    const base = baseDeclOf(decl);
    if (!base || !isJsSourceFile(base.getSourceFile()) || lowerer.reassignedStaticClasses.has(base)) continue;
    lowerer.reassignedStaticClasses.set(base, new Set());
    pending.push(base);
  }
}

/** The class and static member that an esbuild helper's call writes, or null: `__publicField(owner, "key", value)`,
 * `__name(owner, "Name")` (the member `name`), and `__decorateElement(init, flags, "key", decorators, owner)` for a static
 * member (flags & 8). The owner must be an identifier; a class it does not name is no write of a class's static. */
function esbuildStaticWrite(helper: string, args: readonly ts.Expression[]): { owner: ts.Identifier; key: string } | null {
  const own = (at: number, key: string | undefined): { owner: ts.Identifier; key: string } | null => {
    const owner = args[at];
    return owner && ts.isIdentifier(owner) && key !== undefined ? { owner, key } : null;
  };
  const text = (at: number): string | undefined => { const arg = args[at]; return arg && ts.isStringLiteral(arg) ? arg.text : undefined; };
  if (helper === "__publicField" && args.length === 3) return own(0, text(1));
  if (helper === "__name" && args.length === 2 && text(1) !== undefined) return own(0, "name");
  if (helper === "__decorateElement" && args.length >= 5) {
    const flags = args[1];
    if (!flags || !ts.isNumericLiteral(flags) || (Number(flags.text) & 8) === 0) return null;
    const key = text(2);
    return key !== undefined && !key.startsWith("#") ? own(4, key) : null;
  }
  return null;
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
