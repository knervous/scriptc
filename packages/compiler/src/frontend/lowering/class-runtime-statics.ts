// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { dynUndefinedExpr, varRef } from "../../ir/build.js";
import * as ts from "../ts7/adapter.js";
import { BOOL, DYN, STRING, type IrExpr, type IrLocal, type IrStmt } from "../../ir/ir.js";
import { locOf } from "../program.js";
import type { Lowerer } from "./lowerer.js";
import { classMemberNameOf, classValueRef, type ClassInfo } from "./lower-classes.js";
import { dynCallArgs } from "./lower-calls.js";
import { classMethodValue } from "./class-method-values.js";
import { classPrototypeData } from "./class-prototypes.js";

export function hasRuntimeStatics(info: ClassInfo): boolean {
  for (let current: ClassInfo | null = info; current; current = current.base) {
    if (current.runtimeStatics !== undefined) return true;
  }
  return false;
}

/** Whether the class value's property table defines the static `name`: the
 * members a class that keeps its statics in the table declares there. A
 * class whose table holds only a `Symbol.hasInstance` hook keeps its other
 * statics in module storage, so those keep their own lowering. A computed
 * name defines the key it folds to (`static ['m']` defines `m`, overriding
 * an inherited static); a name keyed at run time defines no key a source
 * name reads. */
export function runtimeStaticDefines(lowerer: Lowerer, info: ClassInfo, name: string): boolean {
  for (let current: ClassInfo | null = info; current; current = current.base) {
    for (const member of current.runtimeStatics ?? []) {
      const memberName = (member as { name?: ts.PropertyName }).name;
      if (memberName === undefined) continue;
      if (classMemberNameOf(lowerer, memberName) === name) return true;
    }
  }
  return false;
}

/** Constructor descriptors preserve inherited getter receivers and static
 * initialization order. Factory evaluations additionally own independent
 * fields and closures when the same factory is called repeatedly.
 *
 * `binding` is the local that holds the class under its own name (a
 * function-local class declaration's binding, or the inner name of a
 * function-local class expression whose body names itself), declared
 * without a value. It is assigned before any static member is defined, so
 * static initializers and methods read the class through it. */
export function initializeRuntimeStatics(
  lowerer: Lowerer,
  info: ClassInfo,
  value: IrExpr,
  binding?: IrLocal,
): IrExpr {
  if (!info.runtimeStatics && !info.runtimePrototypeMembers) {
    if (!binding) return value;
    return {
      kind: "seqExpr",
      stmts: [{ kind: "assign", localId: binding.id, value, loc: value.loc }],
      result: varRef(binding.id, binding.type, value.loc),
      type: binding.type,
      loc: value.loc,
    };
  }
  const loc = value.loc;
  const local = lowerer.declareHiddenLocal("%staticClass", value.type);
  const receiver = varRef(local.id, value.type, loc);
  const boxed = lowerer.coerceToExpected(receiver, DYN);
  const base =
    !info.localClass && info.base && !info.def.baseValueGlobal
      ? lowerer.coerceToExpected(classValueRef(lowerer, info.base, info.decl!), DYN)
      : dynUndefinedExpr(loc);
  const statements: IrStmt[] = [
    { kind: "varDecl", localId: local.id, init: value, loc },
    ...(binding
      ? [
          {
            kind: "assign" as const,
            localId: binding.id,
            value: lowerer.coerceToExpected(receiver, binding.type),
            loc,
          },
        ]
      : []),
    // A callable base was chained when the class initialized (the base function's own props); an absent base chains nothing.
    ...(info.callableBase
      ? []
      : [
          {
            kind: "exprStmt" as const,
            expr: {
              kind: "libCall" as const,
              fn: "dyn.classInherit" as const,
              args: [boxed, base],
              type: DYN,
              loc,
            },
            loc,
          },
        ]),
  ];
  const previousThis = lowerer.ctx.thisLocal;
  try {
    // Prototype members are defined here only on a function-local class's own prototype object; a mixin instance (a
    // function-local class body instantiated at module level) compiles them as methods and has no such object.
    const prototypeMembers = info.localClass ? info.runtimePrototypeMembers ?? [] : [];
    const members = [...(info.runtimeStatics ?? []), ...prototypeMembers];
    const computedKeys = new Map<ts.ClassElement, IrExpr>();
    for (const member of members) {
      if (!member.name || !ts.isComputedPropertyName(member.name)) continue;
      const key = lowerer.declareHiddenLocal("%staticKey", DYN);
      statements.push({
        kind: "varDecl",
        localId: key.id,
        init: {
          kind: "libCall",
          fn: "dyn.propertyKey",
          args: [lowerer.lowerExprExpecting(member.name.expression, DYN)],
          type: DYN,
          loc: locOf(member.name),
        },
        loc: locOf(member.name),
      });
      computedKeys.set(member, varRef(key.id, DYN, locOf(member.name)));
    }
    lowerer.ctx.thisLocal = local;
    // Methods and accessors exist before any static initializer executes.
    const definitions = members.filter(
      (member) => ts.isMethodDeclaration(member) || ts.isAccessor(member),
    );
    const initializers = members.filter(
      (member) => !ts.isMethodDeclaration(member) && !ts.isAccessor(member),
    );
    for (const member of [...definitions, ...initializers]) {
      if (!prototypeMembers.includes(member)) staticHomes.set(member, { info, local, ctx: lowerer.ctx });
      if (ts.isClassStaticBlockDeclaration(member)) {
        statements.push(...lowerer.lowerStmts(member.body.statements.nodes));
        continue;
      }
      if (!member.name) continue;
      const memberLoc = locOf(member);
      // A private static field: its native global, assigned in order.
      if (ts.isPrivateIdentifier(member.name)) {
        const name = member.name.text;
        const field = info.staticFields.find((candidate) => candidate.name === name);
        if (!ts.isPropertyDeclaration(member) || !field) {
          lowerer.unsupported("SC1090", member, "private static fields without an initializer");
        }
        statements.push({
          kind: "assign",
          localId: field.globalId,
          value: lowerer.lowerExprExpecting(member.initializer!, field.type),
          loc: memberLoc,
        });
        continue;
      }
      const key: IrExpr = ts.isComputedPropertyName(member.name)
        ? computedKeys.get(member)!
        : lowerer.coerceToExpected(
            {
              kind: "strLit",
              value: ts.isNumericLiteral(member.name)
                ? String(Number(member.name.text))
                : member.name.text!,
              type: STRING,
              loc: memberLoc,
            },
            DYN,
          );
      const fields: { key: string; value: IrExpr }[] = [
        {
          key: "configurable",
          value: lowerer.coerceToExpected(
            { kind: "boolLit", value: true, type: BOOL, loc: memberLoc },
            DYN,
          ),
        },
        {
          key: "enumerable",
          value: lowerer.coerceToExpected(
            {
              kind: "boolLit",
              value: ts.isPropertyDeclaration(member),
              type: BOOL,
              loc: memberLoc,
            },
            DYN,
          ),
        },
      ];
      if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
        fields.push({
          key: ts.isGetAccessorDeclaration(member) ? "get" : "set",
          value: lowerer.coerceToExpected(lowerer.lowerLambda(member), DYN),
        });
      } else if (ts.isMethodDeclaration(member) || ts.isPropertyDeclaration(member)) {
        fields.push({
          key: "writable",
          value: lowerer.coerceToExpected(
            { kind: "boolLit", value: true, type: BOOL, loc: memberLoc },
            DYN,
          ),
        });
        // A function-local class's prototype method that uses `super` is the class's own compiled method as a value
        // (its home object is the class): a plain function has no `super` to lower.
        const compiled =
          ts.isMethodDeclaration(member) &&
          info.localClass &&
          info.runtimePrototypeMembers?.includes(member) &&
          usesSuper(member)
            ? classMethodValue(
                lowerer,
                member,
                info,
                classMemberNameOf(lowerer, member.name) ?? "",
                memberLoc,
              )
            : null;
        fields.push({
          key: "value",
          value: compiled
            ? lowerer.coerceToExpected(compiled, DYN)
            : ts.isMethodDeclaration(member)
              ? lowerer.coerceToExpected(lowerer.lowerLambda(member), DYN)
              : member.initializer
                ? lowerer.lowerExprExpecting(member.initializer, DYN)
                : dynUndefinedExpr(memberLoc),
        });
      }
      // Only a function-local class has its own prototype object here (prototypeMembers above).
      const target = prototypeMembers.includes(member)
        ? classPrototypeData(lowerer, info, memberLoc, receiver)!
        : boxed;
      statements.push({
        kind: "exprStmt",
        expr: {
          kind: "libCall",
          fn: "dyn.defineProperty",
          args: [
            target,
            key,
            {
              kind: "dynObjLit",
              fields: fields.map((field) => ({
                key: { kind: "strLit", value: field.key, type: STRING, loc: memberLoc },
                value: field.value,
              })),
              type: DYN,
              loc: memberLoc,
            },
          ],
          type: DYN,
          loc: memberLoc,
        },
        loc: memberLoc,
      });
    }
  } finally {
    lowerer.ctx.thisLocal = previousThis;
  }
  return { kind: "seqExpr", stmts: statements, result: receiver, type: receiver.type, loc };
}

/** Each static member initializeRuntimeStatics defines, with its class and the local holding the class value. */
const staticHomes = new WeakMap<ts.Node, { info: ClassInfo; local: IrLocal; ctx: Lowerer["ctx"] }>();

/** `super.m(...)` and `super.x` in a static member of a class whose statics are live constructor properties (a method or
 * accessor lowered as a plain function, a static field initializer, a static block): the member's [[HomeObject]] is the
 * class, so the read is Reflect.get(Object.getPrototypeOf(C), key, this) and a call calls that with `this`. Null when the
 * `super` is in no such member. */
export function lowerRuntimeStaticSuper(lowerer: Lowerer, access: ts.PropertyAccessExpression, call: ts.CallExpression | null): IrExpr | null {
  let container: ts.Node | undefined = access.parent;
  while (container && !(ts.isFunctionLike(container) && !ts.isArrowFunction(container)) && !ts.isClassStaticBlockDeclaration(container) &&
    !ts.isPropertyDeclaration(container)) container = container.parent;
  const home = container ? staticHomes.get(container) : undefined;
  if (!home) return null;
  const loc = locOf(access);
  // A top-level class's value is its own; a function-local class's is the evaluation's, held where its statics run.
  let classValue: IrExpr;
  if (!home.info.localClass) classValue = lowerer.coerceToExpected(classValueRef(lowerer, home.info, access), DYN);
  else if (lowerer.ctx === home.ctx) classValue = lowerer.coerceToExpected(varRef(home.local.id, home.local.type, loc), DYN);
  else return lowerer.unsupported("SC1090", access, "'super' in a static method of a function-local class");
  const thisLocal = lowerer.resolveThis();
  if (!thisLocal) return lowerer.unsupported("SC1080", access);
  const receiver = lowerer.coerceToExpected(varRef(thisLocal.id, thisLocal.type, loc), DYN);
  const value: IrExpr = { kind: "libCall", fn: "dyn.reflectGet", args: [
    { kind: "libCall", fn: "dyn.getPrototype", args: [classValue], type: DYN, loc },
    lowerer.coerceToExpected({ kind: "strLit", value: access.name.text, type: STRING, loc }, DYN), receiver,
  ], type: DYN, loc };
  if (!call) return value;
  return { kind: "dynCall", callee: value, receiver, calleeName: access.getText(), args: dynCallArgs(lowerer, call), type: DYN, loc };
}

/** A `super` anywhere in the member's body, outside nested non-arrow functions and classes. */
function usesSuper(member: ts.ClassElement): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (node.kind === ts.SyntaxKind.SuperKeyword) { found = true; return; }
    if (node !== member && (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node) || ts.isMethodDeclaration(node) || ts.isAccessor(node))) return;
    ts.forEachChild(node, visit);
  };
  visit(member);
  return found;
}
