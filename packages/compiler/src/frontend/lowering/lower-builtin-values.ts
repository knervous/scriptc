// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { lowerWorkerMetadata } from "./builtins/workers.js";
import * as ts from "../ts7/adapter.js";
import { BOOL, DYN, F64, STRING, SYMBOL_T, UNDEFINED_T, VOID, arrayOf, funcOf, type IrExpr, type IrFunction, type IrLibFn, type IrStmt, type IrType, type SrcLoc, typeEquals, typeKey, canBoxFuncIntoDyn } from "../../ir/ir.js";
import { boolLit, dynUndefinedExpr, nodeThrowExpr, numLit, strLit, varRef } from "../../ir/build.js";
import { llvmLaneTarget, nativeAnyEnabled, nativePageWithoutEngine, wasmGcEmitterTarget } from "../browser-target.js";
import { everyStmtList, transformStmtList } from "../../ir/traverse.js";
import { isJsSourceFile } from "../program.js";
import { funcTypeFromParamShapes, type ParamShape } from "./call-signatures.js";
import { keyedHelperName } from "./stable-names.js";
import type { Lowerer } from "./lowerer.js";
import { primitiveCtorClosure } from "./lower-exprs.js";
import { NUMBER_CONSTANTS, NUMBER_STATIC_PREDICATES } from "./builtins/numbers.js";
import {
  BUILTIN_MODULE_CONSTS,
  builtinModuleFnOf,
  builtinModuleFns,
  FS_SYNC_VALUE_LENGTHS,
  OBJECT_CALLABLE_VALUES,
  builtinConstLit,
  builtinModuleConstOf,
  builtinModulesArrayLit,
  stdlibGlobalNameOf,
  type BuiltinModuleFn,
  type BuiltinValueParam,
} from "./surfaces.js";
import { CRYPTO_CONSTANTS } from "./crypto-tables.js";
import { isDynIteratorValue } from "./iterator-prototype.js";
import type { FunctionCensus } from "./function-census.js";
import { lowerArrayFromValue } from "./containers/array-construction.js";
import { ensurePrimitiveCtorValues } from "./expressions/property-access.js";

const PROTOTYPE_METHODS: Record<string, readonly string[]> = {
  // Function.prototype's methods are read as values by libraries that
  // inspect or forward calls (`const functionToString =
  // Function.prototype.toString`, then `functionToString.call(fn)`), so
  // call, apply, bind and toString have interned values of their own.
  Function: ["call", "apply", "bind", "toString"],
  Date: ["getTime", "valueOf", "toISOString", "toJSON"],
  Map: ["get", "set", "has", "delete", "clear", "keys", "values", "entries", "forEach"],
  Set: ["add", "has", "delete", "clear", "keys", "values", "entries", "forEach"],
  WeakMap: ["get", "set", "has", "delete"],
  WeakSet: ["add", "has", "delete"],
  Boolean: ["valueOf", "toString"],
  String: [
    "split",
    "startsWith",
    "endsWith",
    "substring",
    "slice",
    "toLowerCase",
    "toUpperCase",
    "padStart",
    "charCodeAt",
    "normalize",
    "replace",
    "toString",
    "valueOf",
    "trim",
    "trimStart",
    "trimEnd",
    "trimLeft",
    "trimRight",
    "isWellFormed",
    "toWellFormed",
  ],
  Number: ["toString", "valueOf"],
  Object: ["hasOwnProperty", "propertyIsEnumerable", "toString", "valueOf"],
  // Only the callable members: the flag getters and `source` read as values
  // are data reads, and the RegExp.prototype object itself has no value yet.
  RegExp: ["exec", "test", "toString"],
};

const PRIMITIVE_PROTOTYPES: ReadonlySet<string> = new Set(["String", "Number", "Boolean", "BigInt", "Symbol", "RegExp"]);

/** The fork's table, for the WasmGC emitter: the other prototypes' methods (Function's, RegExp's, Boolean's, the rest of
 * String's) are the page's own there, read through the page's prototype. */
const WASMGC_PROTOTYPE_METHODS: Record<string, readonly string[]> = {
  Date: ["getTime", "valueOf", "toISOString", "toJSON"],
  Map: ["get", "set", "has", "delete", "clear", "keys", "values", "entries", "forEach"],
  Set: ["add", "has", "delete", "clear", "keys", "values", "entries", "forEach"],
  WeakMap: ["get", "set", "has", "delete"],
  WeakSet: ["add", "has", "delete"],
  String: ["split", "startsWith", "endsWith", "substring", "slice", "toLowerCase", "toUpperCase", "padStart", "charCodeAt", "normalize", "replace", "toString", "valueOf"],
  Number: ["toString", "valueOf"],
  Object: ["hasOwnProperty", "propertyIsEnumerable", "toString", "valueOf"],
};

/** The canonical name of a string trim method read as a value, or null for
 * every other member. Annex B's trimLeft/trimRight are the same function
 * object as trimStart/trimEnd (B.2.3.14-15), so both spellings read the
 * standard one. */
export function stringTrimMethodName(name: string): string | null {
  switch (name) {
    case "trim":
    case "trimStart":
    case "trimEnd":
      return name;
    case "trimLeft":
      return "trimStart";
    case "trimRight":
      return "trimEnd";
    default:
      return null;
  }
}

/** A builtin prototype method as a function value: one interned function
 * per (prototype, member) in scr_dyn_builtin_methods.c, so
 * `String.prototype.trim`, `''.trim` and `s.trim` are the same object (and
 * likewise `RegExp.prototype.exec`, `/a/.exec` and `re.exec`), and
 * Function.prototype's call/apply run it on any receiver the way the
 * specification defines the method. */
export function builtinMethodValue(owner: string, member: string, loc: SrcLoc): IrExpr {
  return {
    kind: "libCall",
    fn: "dyn.builtinMethodValue",
    args: [
      { kind: "strLit", value: owner, type: STRING, loc },
      { kind: "strLit", value: member, type: STRING, loc },
    ],
    type: DYN,
    loc,
  };
}

export function builtinPrototypeMethod(
  lowerer: Lowerer,
  expr: ts.PropertyAccessExpression,
): string | null {
  const prototype = expr.expression;
  if (!ts.isPropertyAccessExpression(prototype) || prototype.name.text !== "prototype") return null;
  const owner = stdlibGlobalNameOf(lowerer, prototype.expression);
  // A native page program without a JavaScript engine has no page prototypes: every method of these is the runtime's.
  if (owner && PRIMITIVE_PROTOTYPES.has(owner) && nativePageWithoutEngine() && nativeAnyEnabled() && isJsSourceFile(expr.getSourceFile()) &&
      lowerer.checker.getCallSignatures(lowerer.typeOf(expr)).length > 0) return owner;
  if (wasmGcEmitterTarget()) return owner && WASMGC_PROTOTYPE_METHODS[owner]?.includes(expr.name.text) ? owner : null;
  if (owner === null || !PROTOTYPE_METHODS[owner]?.includes(expr.name.text)) return null;
  // The Boolean pair has a value form only in a JavaScript source (the
  // brand-check tests call it on a foreign receiver); a typed source keeps
  // the SC2020 member fence, since the runtime has no Boolean receiver
  // branch and `Boolean.prototype.valueOf.call(true)` would be wrong.
  if (owner === "Boolean" && !isJsSourceFile(ts.getSourceFileOfNode(expr))) return null;
  return owner;
}

/** Whether `expr` reads a member of the `Reflect` namespace object — one of
 * the checked-dynamic member function values builtin-namespaces.ts installs
 * for it. */
export function reflectMemberValueRead(lowerer: Lowerer, expr: ts.Expression | undefined): boolean {
  if (!expr) return false;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  return (
    ts.isPropertyAccessExpression(expr) && lowerer.stdlibGlobalMember(expr, "Reflect") !== null
  );
}

/** These native callables own their argument checks. Unannotated JS aliases
 * keep the checked value instead of narrowing it to the ambient signature.
 * This selects storage only: reassignment still updates a real runtime slot. */
export function isNativeBuiltinValueInitializer(
  lowerer: Lowerer,
  expr: ts.Expression | undefined,
  seen = new Set<ts.Symbol>(),
): boolean {
  if (!expr) return false;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  const builtin = ts.isIdentifier(expr)
    ? lowerer.builtinImportOf(expr)
    : ts.isPropertyAccessExpression(expr)
      ? lowerer.builtinMemberOf(expr)
      : null;
  if (builtin?.module === "util/types") return true;
  if (
    builtin?.module === "util" &&
    ["stripVTControlCharacters", "toUSVString", "isDeepStrictEqual", "styleText"].includes(
      builtin.member,
    )
  )
    return true;
  // fs's error-first functions read as values answer the checked-dynamic
  // callable the runtime validates each argument of (fs.callbackValue).
  // npm code binds them at file scope (`var origRealpath = fs.realpath`)
  // and calls the binding from separately declared functions; the shared
  // slot keeps that call on the dispatcher instead of cascading to a
  // per-reference fence.
  if (
    builtin?.module === "fs" &&
    builtinModuleFnOf(lowerer, builtin.module, builtin.member)?.fn === "fs.callbackCall"
  )
    return true;
  // fs.realpathSync and its .native read as values answer the runtime's
  // validated realpath callable (fs.realpathValue, via
  // lowerBuiltinCallableValue), whatever the ambient declaration's shape is.
  // #4689 gave the member an overload set with a generic arm, which the type
  // mapper cannot intern: without this the binding's declared type maps to
  // null and the module's `var origRealpathSync = fs.realpathSync` is
  // refused (and every read of it cascades as SC1030).
  if (
    builtin?.module === "fs" &&
    (builtin.member === "realpathSync" || builtin.member === "realpathSync.native") &&
    isJsSourceFile(ts.getSourceFileOfNode(expr))
  )
    return true;
  // fs's synchronous functions read as values answer the checked-dynamic
  // callable the runtime validates each argument of (the fs.callbackValue
  // entry), or the lifted adapter for the stream factories and existsSync.
  // npm code binds them at file scope (`var origStatSync = fs.statSync`) and
  // calls the binding from separately declared functions; the shared slot
  // keeps that call on the dispatcher instead of cascading to a per-reference
  // fence.
  if (builtin?.module === "fs" && FS_SYNC_VALUE_LENGTHS[builtin.member] !== undefined) return true;
  // JS global snapshots may use an opaque builtin identity rather than
  // the ambient constructor's callable ABI. Store that actual value in
  // the checked representation, including optional capability probes.
  const global = ts.isIdentifier(expr) ? stdlibGlobalNameOf(lowerer, expr) : null;
  if (global && !["undefined", "Infinity", "NaN"].includes(global)) return true;
  if (lowerer.isStdlibGlobal(expr, "console")) return true;
  if (ts.isNewExpression(expr) && lowerer.isStdlibGlobal(expr.expression, "Date")) return true;
  if (isDynIteratorValue(lowerer, expr)) return true;
  if (ts.isConditionalExpression(expr)) {
    return (
      isNativeBuiltinValueInitializer(lowerer, expr.whenTrue, new Set(seen)) ||
      isNativeBuiltinValueInitializer(lowerer, expr.whenFalse, new Set(seen))
    );
  }
  // A capability probe picks the builtin value or a fallback
  // (`Object.defineProperty || false`): whichever operand supplies it,
  // the stored value is that checked native callable. A bare standard
  // global is not a probe the same way — `x ?? Object` keeps the global's
  // class or namespace value, and the checked representation would carry
  // that class value through an untyped path a class heritage cannot take.
  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind;
    const probesBuiltin = (operand: ts.Expression): boolean => {
      let value = operand;
      while (ts.isParenthesizedExpression(value)) value = value.expression;
      if (ts.isIdentifier(value) && stdlibGlobalNameOf(lowerer, value) !== null) return false;
      return isNativeBuiltinValueInitializer(lowerer, value, new Set(seen));
    };
    if (
      (op === ts.SyntaxKind.BarBarToken ||
        op === ts.SyntaxKind.QuestionQuestionToken ||
        op === ts.SyntaxKind.AmpersandAmpersandToken) &&
      (probesBuiltin(expr.left) || probesBuiltin(expr.right))
    )
      return true;
  }
  if (ts.isPropertyAccessExpression(expr)) {
    return (
      builtinPrototypeMethod(lowerer, expr) !== null ||
      lowerer.stdlibGlobalMember(expr, "console") !== null ||
      lowerer.stdlibGlobalMember(expr, "globalThis") === "console" ||
      lowerer.stdlibGlobalMember(expr, "process") === "getBuiltinModule" ||
      lowerer.stdlibGlobalMember(expr, "process") === "hrtime" ||
      ["stdin", "stdout", "stderr"].includes(lowerer.stdlibGlobalMember(expr, "process") ?? "") ||
      (expr.name.text === "bigint" &&
        ts.isPropertyAccessExpression(expr.expression) &&
        lowerer.stdlibGlobalMember(expr.expression, "process") === "hrtime") ||
      lowerer.stdlibGlobalMember(expr, "Array") === "isArray" ||
      lowerer.stdlibGlobalMember(expr, "Array") === "from" ||
      lowerer.stdlibGlobalMember(expr, "Reflect") !== null ||
      ["fromCharCode", "fromCodePoint"].includes(
        lowerer.stdlibGlobalMember(expr, "String") ?? "",
      ) ||
      ["parseInt", "parseFloat"].includes(lowerer.stdlibGlobalMember(expr, "Number") ?? "") ||
      lowerer.stdlibGlobalMember(expr, "Buffer") === "isBuffer" ||
      lowerer.stdlibGlobalMember(expr, "Array") === "prototype" ||
      lowerer.stdlibGlobalMember(expr, "Promise") === "prototype" ||
      (ts.isPropertyAccessExpression(expr.expression) &&
        lowerer.stdlibGlobalMember(expr.expression, "Array") === "prototype") ||
      lowerer.stdlibGlobalMember(expr, "Object") === "assign" ||
      lowerer.stdlibGlobalMember(expr, "Object") === "create" ||
      (expr.name.text === "apply" &&
        ts.isPropertyAccessExpression(expr.expression) &&
        lowerer.stdlibGlobalMember(expr.expression, "Function") === "prototype") ||
      lowerer.stdlibGlobalMember(expr, "JSON") === "stringify" ||
      (lowerer.isStdlibGlobal(expr.expression, "Object") &&
        Object.hasOwn(OBJECT_CALLABLE_VALUES, expr.name.text))
    );
  }
  if (!ts.isIdentifier(expr)) return false;
  const symbol = lowerer.resolveValueSymbol(expr);
  if (!symbol || seen.has(symbol)) return false;
  seen.add(symbol);
  return symbol.declarations.some(
    (decl) =>
      ts.isVariableDeclaration(decl) &&
      isNativeBuiltinValueInitializer(lowerer, decl.initializer, seen),
  );
}

/** The stored Array.isArray function shares the direct call's native test. */
export function lowerArrayIsArrayValue(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  const key = "%builtin.Array.isArray";
  let name = lowerer.builtinCallableValueFns.get(key);
  if (!name) {
    name = key;
    lowerer.builtinCallableValueFns.set(key, name);
    lowerer.liftedFns.push({
      name,
      params: [{ localId: "value", name: "value", type: DYN }],
      returnType: BOOL,
      locals: [{ id: "value", name: "value", type: DYN, mutable: false }],
      body: [
        {
          kind: "return",
          value: {
            kind: "dynTest",
            test: "array",
            value: varRef("value", DYN, loc),
            type: BOOL,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
  }
  return {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: [DYN], ret: BOOL },
    loc,
  };
}

export function lowerStringCodesValue(
  lowerer: Lowerer,
  member: "fromCharCode" | "fromCodePoint",
  loc: SrcLoc,
): IrExpr {
  const name = `%builtin.String.${member}`;
  if (lowerer.liftedFnNamed(name) === undefined) {
    const values = varRef("values", DYN, loc),
      index = varRef("index", F64, loc),
      codes = varRef("codes", arrayOf(F64), loc),
      code = varRef("code", F64, loc);
    const number = (value: number): IrExpr => ({ kind: "numLit", value, type: F64, loc });
    lowerer.liftedFns.push({
      name,
      jsName: member,
      jsLength: 1,
      params: [
        { localId: "first", name: "first", type: DYN },
        { localId: "values", name: "values", type: DYN },
      ],
      returnType: STRING,
      locals: [
        { id: "first", name: "first", type: DYN, mutable: false },
        { id: "values", name: "values", type: DYN, mutable: false },
        { id: "codes", name: "codes", type: arrayOf(F64), mutable: false },
        { id: "index", name: "index", type: F64, mutable: true },
        { id: "code", name: "code", type: F64, mutable: false },
      ],
      loc,
      body: [
        {
          kind: "varDecl",
          localId: "codes",
          init: { kind: "arrayLit", elems: [], type: arrayOf(F64), loc },
          loc,
        },
        { kind: "varDecl", localId: "index", init: number(0), loc },
        {
          kind: "while",
          cond: {
            kind: "bin",
            op: "<",
            left: index,
            right: {
              kind: "dynCheck",
              value: {
                kind: "dynKeyGet",
                value: values,
                key: strLit("length", loc),
                type: DYN,
                loc,
              },
              type: F64,
              loc,
            },
            type: BOOL,
            loc,
          },
          loc,
          body: [
            {
              kind: "varDecl",
              localId: "code",
              init: {
                kind: "libCall",
                fn: "dyn.toNumberCoerce",
                args: [
                  {
                    kind: "dynKeyGet",
                    value: values,
                    key: lowerer.coerceToExpected(index, DYN),
                    type: DYN,
                    loc,
                  },
                ],
                type: F64,
                loc,
              },
              loc,
            },
            ...(member === "fromCodePoint"
              ? [
                  {
                    kind: "exprStmt" as const,
                    expr: {
                      kind: "libCall" as const,
                      fn: "string.fromCodePoint" as const,
                      args: [{ kind: "arrayLit" as const, elems: [code], type: arrayOf(F64), loc }],
                      type: STRING,
                      loc,
                    },
                    loc,
                  },
                ]
              : []),
            {
              kind: "exprStmt",
              expr: {
                kind: "arrIntrinsic",
                method: "push",
                receiver: codes,
                args: [code],
                type: F64,
                loc,
              },
              loc,
            },
            {
              kind: "assign",
              localId: "index",
              value: { kind: "bin", op: "+", left: index, right: number(1), type: F64, loc },
              loc,
            },
          ],
        },
        {
          kind: "return",
          value: { kind: "libCall", fn: `string.${member}`, args: [codes], type: STRING, loc },
          loc,
        },
      ],
    });
  }
  return {
    kind: "dynFrom",
    value: {
      kind: "closure",
      fnName: name,
      captures: [],
      type: { kind: "func", params: [DYN], ret: STRING, rest: true, argumentsAll: true },
      loc,
    },
    fnName: member,
    type: DYN,
    loc,
  };
}

export function lowerCheckedPredicateValue(
  lowerer: Lowerer,
  display: string,
  test: "number" | "buffer",
  loc: SrcLoc,
  predicate?: IrLibFn,
): IrExpr {
  const name = `%builtin.${display}`;
  if (lowerer.liftedFnNamed(name) === undefined) {
    const value = varRef("value", DYN, loc);
    const matches: IrExpr = { kind: "dynTest", test, value, type: BOOL, loc };
    const result: IrExpr = predicate
      ? {
          kind: "ternary",
          cond: matches,
          then: {
            kind: "libCall",
            fn: predicate,
            args: [{ kind: "dynCheck", value, type: F64, loc }],
            type: BOOL,
            loc,
          },
          else_: { kind: "boolLit", value: false, type: BOOL, loc },
          type: BOOL,
          loc,
        }
      : matches;
    lowerer.liftedFns.push({
      name,
      params: [{ localId: "value", name: "value", type: DYN }],
      returnType: BOOL,
      locals: [{ id: "value", name: "value", type: DYN, mutable: false }],
      body: [{ kind: "return", value: result, loc }],
      loc,
    });
  }
  return {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: [DYN], ret: BOOL },
    loc,
  };
}

export function lowerNumberParserValue(
  lowerer: Lowerer,
  member: "parseInt" | "parseFloat",
  loc: SrcLoc,
): IrExpr {
  const name = `%builtin.Number.${member}`;
  const types = member === "parseInt" ? [DYN, DYN] : [DYN];
  if (lowerer.liftedFnNamed(name) === undefined) {
    const params = types.map((type, index) => ({ localId: `p.${index}`, name: `p${index}`, type }));
    const text: IrExpr = {
      kind: "libCall",
      fn: "dyn.toStringCoerce",
      args: [varRef("p.0", DYN, loc)],
      type: STRING,
      loc,
    };
    const radix: IrExpr = {
      kind: "libCall",
      fn: "dyn.toNumberCoerce",
      args: [varRef("p.1", DYN, loc)],
      type: F64,
      loc,
    };
    lowerer.liftedFns.push({
      name,
      params,
      returnType: F64,
      locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
      body: [
        {
          kind: "return",
          value: {
            kind: "libCall",
            fn: `num.${member}`,
            args: member === "parseInt" ? [text, radix] : [text],
            type: F64,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
  }
  return {
    kind: "dynFrom",
    value: {
      kind: "closure",
      fnName: name,
      captures: [],
      type: { kind: "func", params: types, ret: F64 },
      loc,
    },
    fnName: member,
    type: DYN,
    loc,
  };
}

// These module values expose native callable lowerings and current-thread
// metadata. Stored Worker constructors remain refused: native worker roots
// must be resolved from the source at compilation time.
const MODULES = ["path/posix", "path/win32", "os", "worker_threads", "util/types", "sea"] as const;

const box = (value: IrExpr): IrExpr =>
  value.type.kind === "dyn" ? value : { kind: "dynFrom", value, type: DYN, loc: value.loc };

/** `path.posix`, `path.win32` and the bare module as untyped values: the
 * same module handle process.getBuiltinModule answers, so each family is
 * one object (`require("path/posix") === require("path").posix`) whose
 * members are the interned function values. */
export function pathModuleValue(lowerer: Lowerer, module: string, loc: SrcLoc): IrExpr {
  return moduleValue(lowerer, module, loc);
}

/** A builtin module as an untyped value: its exports object (`import os from "node:os"`, `require("node:path")`), or
 * an ES module namespace over it (`import * as path from "node:path"` stored, passed, spread, its keys listed, its members
 * read by name). Each is one plain object per module (process.builtinObject: built once and kept, so every use is the
 * same object), holding each member the module has a value form for: its functions as closures over the native calls and
 * its constants. The exports object keeps the module's order, and `path`'s `posix` and `win32` are the families' own
 * exports objects (on posix `require("node:path").posix` is the object itself); the namespace has the export names in
 * code-unit order and `default`, the exports object. `path` is the target platform's family, as in Node. Null for a
 * module with no member table (the value then converts as it did). */
export function builtinNamespaceValue(lowerer: Lowerer, specifier: string, form: "exports" | "namespace", loc: SrcLoc): IrExpr | null {
  const module = specifier === "path" ? builtinModuleConstOf(lowerer, "path", "sep") === "\\" ? "path/win32" : "path/posix" : specifier;
  // Each member with a value an untyped value can hold (a function whose parameters and result cross, a constant).
  const values = new Map<string, () => IrExpr>();
  for (const member of Object.keys(builtinModuleFns()[module] ?? {})) {
    const callable = lowerer.lowerBuiltinCallableValue({ module, member }, loc);
    if (callable && (callable.type.kind !== "func" || canBoxFuncIntoDyn(callable.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id)))) {
      values.set(member, () => lowerer.lowerBuiltinCallableValue({ module, member }, loc)!);
    }
  }
  for (const member of Object.keys(BUILTIN_MODULE_CONSTS[module] ?? {})) {
    const value = builtinModuleConstOf(lowerer, module, member);
    if (value !== undefined) values.set(member, () => builtinConstLit(value, loc));
  }
  if (module.startsWith("path/")) for (const family of ["posix", "win32"]) values.set(family, () => builtinNamespaceValue(lowerer, `path/${family}`, "exports", loc)!);
  if (values.size === 0) return null;
  if (form === "namespace") values.set("default", () => builtinNamespaceValue(lowerer, specifier, "exports", loc)!);
  const keys = form === "exports" ? [...values.keys()] : [...values.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  // Ids of their own: process.builtinModule's lazy handles (getBuiltinModule's values) share the registry.
  const id = `${module}#${form}`;
  const name = `%builtin.module.${form}.${module}`;
  if (!lowerer.builtinCallableValueFns.has(name)) {
    lowerer.builtinCallableValueFns.set(name, name);
    const key = varRef("key", STRING, loc);
    const body: IrStmt[] = [...values].map(([member, value]): IrStmt => ({ kind: "if",
      cond: { kind: "strEq", negated: false, left: key, right: strLit(member, loc), type: BOOL, loc },
      then: [{ kind: "return", value: box(value()), loc }], else_: null, loc }));
    body.push({ kind: "return", value: { kind: "libCall", fn: "process.builtinUnsupported", args: [strLit(module, loc), key], type: DYN, loc }, loc });
    lowerer.liftedFns.push({ name, params: [{ localId: "key", name: "key", type: STRING }], returnType: DYN,
      locals: [{ id: "key", name: "key", type: STRING, mutable: false }], body, loc });
  }
  const getter: IrExpr = box({ kind: "closure", fnName: name, captures: [], type: { kind: "func", params: [STRING], ret: DYN }, loc });
  return { kind: "libCall", fn: "process.builtinObject", args: [strLit(id, loc), getter,
    { kind: "arrayLit", elems: keys.map((member) => strLit(member, loc)), type: arrayOf(STRING), loc }], type: DYN, loc };
}

/** What a spread of a node:path namespace copies. A module object
 * (`require("path")`, a default import, `posix`, `win32`) is spread as
 * itself, so the copy holds its members in Node's order. An ES module
 * namespace (`import * as path`) has its keys sorted and also `default`,
 * the module object; each member is read through the module value, so the
 * copy holds the same functions (`{ ...path }.join === path.join`). */
export function pathModuleSpreadSource(
  lowerer: Lowerer,
  module: string,
  namespace: boolean,
  loc: SrcLoc,
): IrExpr {
  if (!namespace) return pathModuleValue(lowerer, module, loc);
  const local = lowerer.declareHiddenLocal("%pathModule", DYN);
  const value = varRef(local.id, DYN, loc);
  const fields = [...PATH_MODULE_KEYS, "default"].sort().map((key) => ({
    key: strLit(key, loc),
    value:
      key === "default"
        ? value
        : ({ kind: "dynKeyGet", value, key: strLit(key, loc), type: DYN, loc } as IrExpr),
  }));
  return {
    kind: "seqExpr",
    stmts: [
      { kind: "varDecl", localId: local.id, init: pathModuleValue(lowerer, module, loc), loc },
    ],
    result: { kind: "dynObjLit", fields, type: DYN, loc },
    type: DYN,
    loc,
  };
}

export function utilTypesModuleValue(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  return moduleValue(lowerer, "util/types", loc);
}

export function lowerUtilTypeValue(lowerer: Lowerer, member: string, loc: SrcLoc): IrExpr {
  const name = `%builtin.util/types.${member}`;
  if (!lowerer.builtinCallableValueFns.has(name)) {
    lowerer.builtinCallableValueFns.set(name, name);
    lowerer.liftedFns.push({
      name,
      params: [{ localId: "value", name: "value", type: DYN }],
      returnType: BOOL,
      locals: [{ id: "value", name: "value", type: DYN, mutable: false }],
      loc,
      body: [
        {
          kind: "return",
          value: {
            kind: "libCall",
            fn: "util.typeIs",
            args: [varRef("value", DYN, loc), strLit(member, loc)],
            type: BOOL,
            loc,
          },
          loc,
        },
      ],
    });
  }
  const value: IrExpr = {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: [DYN], ret: BOOL },
    loc,
  };
  return {
    kind: "libCall",
    fn: "util.typeValue",
    args: [box(value), strLit(member, loc)],
    type: DYN,
    loc,
  };
}

function moduleValue(lowerer: Lowerer, module: string, loc: SrcLoc): IrExpr {
  const cacheKey = `%builtin.module.get.${module}`;
  // The modules served as a plain object holding all of Node's members.
  const plainObjectKeys = module.startsWith("path/")
    ? PATH_MODULE_KEYS
    : module === "sea"
      ? Object.keys(builtinModuleFns()[module] ?? {})
      : null;
  let name = lowerer.builtinCallableValueFns.get(cacheKey);
  if (!name) {
    name = cacheKey;
    lowerer.builtinCallableValueFns.set(cacheKey, name);
    const key = varRef("key", STRING, loc);
    const body: IrStmt[] = [];
    const add = (member: string, value: IrExpr): void => {
      body.push({
        kind: "if",
        cond: {
          kind: "strEq",
          negated: false,
          left: key,
          right: strLit(member, loc),
          type: BOOL,
          loc,
        },
        then: [{ kind: "return", value: box(value), loc }],
        else_: null,
        loc,
      });
    };
    for (const member of Object.keys(builtinModuleFns()[module] ?? {})) {
      const callable = lowerer.lowerBuiltinCallableValue({ module, member }, loc);
      if (callable) add(member, lowerer.checkedBuiltinValue(callable));
    }
    for (const member of Object.keys(BUILTIN_MODULE_CONSTS[module] ?? {})) {
      if (module === "worker_threads" && member === SHARE_ENV) {
        // The one member whose value lives in the worker unit: refused by
        // name here, and answered once the program is known to use workers
        // (settleLoaderShareEnv).
        add(member, moduleMemberUnsupported(module, key, loc));
        continue;
      }
      // This builds the module object's member table; the program reads a
      // member only when it names one, so the table does not set the fact.
      const worker =
        module === "worker_threads" ? lowerWorkerMetadata(lowerer, member, loc, true) : null;
      const value = builtinModuleConstOf(lowerer, module, member);
      if (worker) add(member, worker);
      else if (value !== undefined) add(member, builtinConstLit(value, loc));
    }
    if (module.startsWith("path/")) {
      add("posix", moduleValue(lowerer, "path/posix", loc));
      add("win32", moduleValue(lowerer, "path/win32", loc));
      // Node's deprecated alias of toNamespacedPath.
      const alias = lowerer.lowerBuiltinCallableValue({ module, member: "toNamespacedPath" }, loc);
      if (alias) add("_makeLong", lowerer.checkedBuiltinValue(alias));
    }
    if (module === "worker_threads") {
      for (const member of ["isInternalThread", "parentPort", "workerData"])
        add(member, lowerWorkerMetadata(lowerer, member, loc, true)!);
    }
    // A path family, like node:sea, is the whole of Node's object, so
    // another key is absent there too.
    body.push({
      kind: "return",
      value:
        plainObjectKeys !== null
          ? dynUndefinedExpr(loc)
          : moduleMemberUnsupported(module, key, loc),
      loc,
    });
    lowerer.liftedFns.push({
      name,
      params: [{ localId: "key", name: "key", type: STRING }],
      returnType: DYN,
      locals: [{ id: "key", name: "key", type: STRING, mutable: false }],
      body,
      loc,
    });
  }
  const getter: IrExpr = {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: [STRING], ret: DYN },
    loc,
  };
  // A path family is a plain object holding Node's members in Node's
  // order, so reflection over it (Object.keys, Object.assign, spreads,
  // own-property checks) sees them. node:sea is one too.
  if (plainObjectKeys !== null) {
    return {
      kind: "libCall",
      fn: "process.builtinObject",
      args: [
        strLit(module, loc),
        box(getter),
        {
          kind: "arrayLit",
          elems: plainObjectKeys.map((key) => strLit(key, loc)),
          type: arrayOf(STRING),
          loc,
        },
      ],
      type: DYN,
      loc,
    };
  }
  return {
    kind: "libCall",
    fn: "process.builtinModule",
    args: [strLit(module, loc), box(getter)],
    type: DYN,
    loc,
  };
}

/** The named run-time refusal of a member the loader's module object does
 * not serve (`native builtin 'worker_threads.Worker' is not supported
 * through process.getBuiltinModule yet`). */
function moduleMemberUnsupported(module: string, key: IrExpr, loc: SrcLoc): IrExpr {
  return {
    kind: "libCall",
    fn: "process.builtinUnsupported",
    args: [strLit(module, loc), key],
    type: DYN,
    loc,
  };
}

const SHARE_ENV = "SHARE_ENV";
const WORKER_THREADS_GETTER = "%builtin.module.get.worker_threads";

/** `worker_threads.SHARE_ENV` in the loader's module object.
 *
 * The loader function serves every module it knows, whichever one a call
 * names at run time, and a JavaScript source that holds `process` holds the
 * loader with it. The symbol's identity lives in the worker unit, which only
 * a workers program links, so the module object must not decide that: a
 * program is a workers program by what its own source does (a worker API it
 * spells, or `process.getBuiltinModule` spelled where the compiler cannot
 * see which module it will name), never by holding an object whose
 * inventory lists the member.
 *
 * So the entry is built as the refusal every unserved member of the module
 * object has, and here, once lowering has finished and the answer is known,
 * a workers program gets the symbol instead: the same value the spelled
 * member reads. In any other program a read that reaches the entry throws
 * the refusal, by name, where it happens. */
export function settleLoaderShareEnv(lowerer: Lowerer, functions: IrFunction[]): void {
  if (!lowerer.usesWorkers || !lowerer.builtinCallableValueFns.has(WORKER_THREADS_GETTER)) return;
  const getter = functions.find((fn) => fn.name === WORKER_THREADS_GETTER);
  if (getter === undefined) return;
  getter.body = getter.body.map((stmt): IrStmt => {
    if (
      stmt.kind !== "if" ||
      stmt.cond.kind !== "strEq" ||
      stmt.cond.right.kind !== "strLit" ||
      stmt.cond.right.value !== SHARE_ENV
    )
      return stmt;
    const loc = stmt.loc;
    const symbol: IrExpr = {
      kind: "libCall",
      fn: "worker.shareEnv",
      args: [],
      type: SYMBOL_T,
      loc,
    };
    return { ...stmt, then: [{ kind: "return", value: box(symbol), loc }] };
  });
}

/** Object.keys of Node's path.posix and path.win32. */
const PATH_MODULE_KEYS = [
  "resolve",
  "normalize",
  "isAbsolute",
  "join",
  "relative",
  "toNamespacedPath",
  "dirname",
  "basename",
  "extname",
  "format",
  "parse",
  "matchesGlob",
  "sep",
  "delimiter",
  "win32",
  "posix",
  "_makeLong",
];

/** A first-class loader uses the same native functions as direct imports.
 * Module handles cache values and preserve aliases without a JS engine. */
export function lowerObjectAssignValue(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  const name = "%builtin.Object.assign";
  if (lowerer.liftedFnNamed(name) === undefined)
    lowerer.liftedFns.push({
      name,
      params: [
        { localId: "target", name: "target", type: DYN },
        { localId: "sources", name: "sources", type: DYN },
      ],
      returnType: DYN,
      locals: [
        { id: "target", name: "target", type: DYN, mutable: false },
        { id: "sources", name: "sources", type: DYN, mutable: false },
      ],
      body: [
        {
          kind: "return",
          value: {
            kind: "libCall",
            fn: "dyn.assignAll",
            args: [varRef("target", DYN, loc), varRef("sources", DYN, loc)],
            type: DYN,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
  return {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: [DYN], ret: DYN, rest: true },
    loc,
  };
}

export function lowerBuiltinLoaderValue(lowerer: Lowerer, loc: SrcLoc, held = false): IrExpr {
  // Spelled in the program's source (`process.getBuiltinModule` read or
  // called), the loader can be handed any module id at run time,
  // `worker_threads` among them, so the program is compiled as one that may
  // use workers and the module object answers SHARE_ENV. `held` is the same
  // function as a member of a stored process object (node-value-reads.ts):
  // the program asked for `process`, not for the loader, and holding it
  // decides nothing (settleLoaderShareEnv).
  if (!held) lowerer.usesWorkers = true;
  // Spelled, the loader can hand the program worker_threads at run time and
  // it can construct a Worker through it: compiled code can then run on
  // another thread.
  if (!held) lowerer.workerThreads = true;
  const cacheKey = "%builtin.process.getBuiltinModule";
  let name = lowerer.builtinCallableValueFns.get(cacheKey);
  if (!name) {
    name = cacheKey;
    lowerer.builtinCallableValueFns.set(cacheKey, name);
    const id = varRef("id", STRING, loc);
    const body: IrStmt[] = [
      {
        kind: "varDecl",
        localId: "id",
        init: {
          kind: "libCall",
          fn: "process.builtinId",
          args: [varRef("input", DYN, loc), builtinModulesArrayLit(loc)],
          type: STRING,
          loc,
        },
        loc,
      },
    ];
    const add = (specifier: string, value: IrExpr): void => {
      body.push({
        kind: "if",
        cond: {
          kind: "strEq",
          negated: false,
          left: id,
          right: strLit(specifier, loc),
          type: BOOL,
          loc,
        },
        then: [{ kind: "return", value, loc }],
        else_: null,
        loc,
      });
    };
    add("", box({ kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc }));
    // path's default is the target platform's implementation, including identity.
    const pathModule =
      builtinModuleConstOf(lowerer, "path", "sep") === "\\" ? "path/win32" : "path/posix";
    add("path", moduleValue(lowerer, pathModule, loc));
    for (const module of MODULES) add(module, moduleValue(lowerer, module, loc));
    body.push({
      kind: "return",
      value: {
        kind: "libCall",
        fn: "process.builtinUnsupported",
        args: [id, strLit("", loc)],
        type: DYN,
        loc,
      },
      loc,
    });
    lowerer.liftedFns.push({
      name,
      params: [{ localId: "input", name: "id", type: DYN }],
      returnType: DYN,
      locals: [
        { id: "input", name: "id", type: DYN, mutable: false },
        { id: "id", name: "module", type: STRING, mutable: false },
      ],
      body,
      loc,
    });
  }
  return {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: [DYN], ret: DYN },
    loc,
  };
}

/** `Reflect` read as a value (react-dom: `"object" === typeof Reflect && Reflect.construct`): on the native host a compiled
 * object whose members are compiled closures over the dyn object-model operations (built once, `dyn.once`); the web host
 * keeps the page's own Reflect (dyn.reflectValue decides at emission). */
export function lowerReflectValue(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  const builder = "%builtin.Reflect.object";
  const un = (v: IrExpr): IrExpr => ({ kind: "dynTest", test: "undefined", value: v, type: BOOL, loc });
  const lib = (fn: IrLibFn, args: IrExpr[], type: import("../../ir/ir.js").IrType = DYN): IrExpr => ({ kind: "libCall", fn, args, type, loc });
  const p = (name: string): IrExpr => varRef(name, DYN, loc);
  const box = (e: IrExpr): IrExpr => e.type.kind === "dyn" ? e : lowerer.coerceToExpected(e, DYN);
  const members: [string, string[], (a: IrExpr[]) => IrExpr][] = [
    // newTarget counts as passed when it is not undefined (the closure cannot see its arity).
    ["construct", ["t", "args", "nt"], a => lib("dyn.reflectConstruct", [...a, { kind: "unary", op: "!", operand: un(a[2]!), type: BOOL, loc }])],
    ["apply", ["f", "self", "args"], a => lib("dyn.reflectApply", a)],
    ["ownKeys", ["t"], a => lib("dyn.ownKeys", a)],
    ["has", ["t", "k"], a => box(lib("dyn.hasKeyComputed", a, BOOL))],
    ["get", ["t", "k", "r"], a => lib("dyn.reflectGet", [a[0]!, a[1]!, { kind: "ternary", cond: un(a[2]!), then: a[0]!, else_: a[2]!, type: DYN, loc }])],
    ["set", ["t", "k", "v", "r"], a => box(lib("dyn.reflectSet", [a[0]!, a[1]!, a[2]!, { kind: "ternary", cond: un(a[3]!), then: a[0]!, else_: a[3]!, type: DYN, loc }], BOOL))],
    ["getPrototypeOf", ["t"], a => lib("dyn.getPrototype", a)],
    ["defineProperty", ["t", "k", "d"], a => box(lib("dyn.reflectDefine", a, BOOL))],
  ];
  const fields = members.map(([name, params, body]) => {
    // Its own names: upstream's Reflect member values (builtins/reflection.ts) are `%builtin.Reflect.<name>` with
    // another signature (the hidden actual-argument array).
    const fnName = `%builtin.Reflect.object.${name}`;
    if (lowerer.liftedFnNamed(fnName) === undefined) lowerer.liftedFns.push({
      name: fnName, params: params.map((id) => ({ localId: id, name: id, type: DYN })), returnType: DYN,
      locals: params.map((id) => ({ id, name: id, type: DYN, mutable: false })),
      body: [{ kind: "return", value: body(params.map(p)), loc }], loc,
    });
    const closure: IrExpr = { kind: "closure", fnName, captures: [], type: { kind: "func", params: params.map(() => DYN), ret: DYN }, loc };
    return { key: strLit(name, loc), value: lowerer.coerceToExpected(closure, DYN) };
  });
  if (lowerer.liftedFnNamed(builder) === undefined) lowerer.liftedFns.push({
    name: builder, params: [], returnType: DYN, locals: [],
    body: [{ kind: "return", value: { kind: "dynObjLit", fields, type: DYN, loc }, loc }], loc,
  });
  return lib("dyn.reflectValue", [{ kind: "call", callee: builder, args: [], type: DYN, loc }]);
}

/** The native host's `Symbol` read as a value: a compiled function (`Symbol(description)` mints a unique symbol; `new Symbol` is a TypeError, the function is no
 * constructor) carrying `for`, `keyFor` and the well-known symbols (the emitter adds those). Built once by `%builtin.Symbol.ctorValue`; the web host keeps the page's. */
export const SYMBOL_CTOR_VALUE_FN = "%builtin.Symbol.ctorValue";
export function ensureSymbolCtorValue(lowerer: Lowerer, loc: SrcLoc): void {
  if (lowerer.liftedFnNamed(SYMBOL_CTOR_VALUE_FN) !== undefined) return;
  const hidden = (id: string) => ({ localId: id, name: id, type: DYN });
  const p = (id: string): IrExpr => varRef(id, DYN, loc);
  const member = (name: string, display: string, params: string[], jsLength: number, body: IrExpr): IrExpr => {
    lowerer.liftedFns.push({
      name, params: params.map(hidden), returnType: DYN, jsName: display, jsLength,
      locals: params.map((id) => ({ id, name: id, type: DYN, mutable: false })), body: [{ kind: "return", value: body, loc }], loc,
    });
    return { kind: "dynFrom", value: { kind: "closure", fnName: name, captures: [], type: { kind: "func", params: params.map(() => DYN), ret: DYN }, loc }, fnName: display, type: DYN, loc };
  };
  const text = (id: string): IrExpr => ({ kind: "toString", operand: p(id), type: STRING, loc });
  const box = (e: IrExpr): IrExpr => ({ kind: "dynFrom", value: e, type: DYN, loc });
  const call = member("%builtin.Symbol.call", "Symbol", ["description"], 0, { kind: "ternary", cond: { kind: "dynTest", test: "undefined", value: p("description"), type: BOOL, loc },
    then: box({ kind: "libCall", fn: "sym.newAnon", args: [], type: SYMBOL_T, loc }), else_: box({ kind: "libCall", fn: "sym.new", args: [text("description")], type: SYMBOL_T, loc }), type: DYN, loc });
  const forFn = member("%builtin.Symbol.ctorValue.for", "for", ["key"], 1, box({ kind: "libCall", fn: "sym.for", args: [text("key")], type: SYMBOL_T, loc }));
  const keyType = { kind: "union" as const, unionId: lowerer.unions.intern([STRING, UNDEFINED_T]) };
  const keyForFn = member("%builtin.Symbol.ctorValue.keyFor", "keyFor", ["sym"], 1, lowerer.coerceToExpected({ kind: "libCall", fn: "sym.keyFor", args: [{ kind: "dynCheck", value: p("sym"), type: SYMBOL_T, loc }], type: keyType, loc }, DYN));
  lowerer.liftedFns.push({
    name: SYMBOL_CTOR_VALUE_FN, params: [], returnType: DYN, locals: [],
    body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.symbolConstructorValue", args: [call, forFn, keyForFn], type: DYN, loc }, loc }], loc,
  });
}

/** The `JSON` namespace read as a value on the native host (the page's own on the web host): a compiled object holding `parse` and
 * `stringify` (the compiled serializer / parser) and Symbol.toStringTag "JSON". Built once by `%builtin.JSON.object`. */
export function lowerJsonValue(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  const builder = "%builtin.JSON.object";
  const hidden = (id: string) => ({ localId: id, name: id, type: DYN });
  const p = (id: string): IrExpr => varRef(id, DYN, loc);
  const member = (name: string, params: string[], jsLength: number, body: IrExpr): IrExpr => {
    const fnName = `%builtin.JSON.object.${name}`;
    if (lowerer.liftedFnNamed(fnName) === undefined) lowerer.liftedFns.push({
      name: fnName, params: params.map(hidden), returnType: DYN, jsName: name, jsLength,
      locals: params.map((id) => ({ id, name: id, type: DYN, mutable: false })), body: [{ kind: "return", value: body, loc }], loc,
    });
    return lowerer.coerceToExpected({ kind: "closure", fnName, captures: [], type: { kind: "func", params: params.map(() => DYN), ret: DYN }, loc }, DYN);
  };
  const text: IrExpr = { kind: "toString", operand: p("text"), type: STRING, loc };
  const parseBody: IrExpr = { kind: "ternary", cond: { kind: "dynTest", test: "function", value: p("reviver"), type: BOOL, loc },
    then: { kind: "libCall", fn: "json.parseReviver", args: [text, p("reviver")], type: DYN, loc },
    else_: { kind: "libCall", fn: "json.parse", args: [text], type: DYN, loc }, type: DYN, loc };
  const fields = [
    { key: strLit("parse", loc), value: member("parse", ["text", "reviver"], 2, parseBody) },
    { key: strLit("stringify", loc), value: member("stringify", ["value", "replacer", "space"], 3, { kind: "libCall", fn: "json.stringifyValue", args: [p("value"), p("replacer"), p("space")], type: DYN, loc }) },
  ];
  if (lowerer.liftedFnNamed(builder) === undefined) lowerer.liftedFns.push({
    name: builder, params: [], returnType: DYN, locals: [],
    body: [{ kind: "return", value: { kind: "dynObjLit", fields, type: DYN, loc }, loc }], loc,
  });
  return { kind: "libCall", fn: "dyn.namespaceValue", args: [{ kind: "call", callee: builder, args: [], type: DYN, loc }, strLit("JSON", loc)], type: DYN, loc };
}

/** The native host's `Array` read as a value (typeof, instanceof's right side through an alias, `x.constructor`, `new Array(n)` /
 * `Array(n)` through an alias): a compiled constructor function carrying `isArray`, `from` and `of` as the same interned closures
 * direct reads of those statics answer. Built once by `%builtin.Array.ctorValue` (dyn.arrayConstructorValue); the web host keeps
 * the page's own Array. Registered for every native-host build (the emitter's inherited `constructor` of an array reads it). */
export const ARRAY_CTOR_VALUE_FN = "%builtin.Array.ctorValue";
/** `Array.of` read as a value: the interned closure over every argument (shared with the Array constructor value's `of`). */
export function lowerArrayOfValue(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  return arrayVaryingFn(lowerer, "%builtin.Array.of", varRef("values", DYN, loc), "of", loc);
}
export function arrayVaryingFn(lowerer: Lowerer, name: string, body: IrExpr, display: string, loc: SrcLoc): IrExpr {
  const hidden = (id: string) => ({ localId: id, name: id, type: DYN });
  const varying = { kind: "func" as const, params: [DYN], ret: DYN, rest: true as const, argumentsAll: true as const };
  if (lowerer.liftedFnNamed(name) === undefined) lowerer.liftedFns.push({
    name, params: [hidden("first"), hidden("values")], returnType: DYN,
    locals: [{ id: "first", name: "first", type: DYN, mutable: false }, { id: "values", name: "values", type: DYN, mutable: false }],
    body: [{ kind: "return", value: body, loc }], loc, jsName: display, jsLength: display === "of" ? 0 : 1,
  });
  return { kind: "dynFrom", value: { kind: "closure", fnName: name, captures: [], type: varying, loc }, fnName: display, type: DYN, loc };
}
export function ensureArrayConstructorValue(lowerer: Lowerer, loc: SrcLoc): void {
  if (lowerer.liftedFnNamed(ARRAY_CTOR_VALUE_FN) !== undefined) return;
  const of = lowerArrayOfValue(lowerer, loc);
  const isArray = lowerer.coerceToExpected(lowerArrayIsArrayValue(lowerer, loc), DYN);
  const from = lowerArrayFromValue(lowerer, loc);
  lowerer.liftedFns.push({
    name: ARRAY_CTOR_VALUE_FN, params: [], returnType: DYN, locals: [],
    body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.arrayConstructorValue", args: [isArray, from, of], type: DYN, loc }, loc }], loc,
  });
}
export function lowerArrayConstructorRead(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  ensureArrayConstructorValue(lowerer, loc);
  return { kind: "call", callee: ARRAY_CTOR_VALUE_FN, args: [], type: DYN, loc };
}

/** The native host's `Object` read as a value (typeof, `x.constructor`, `Object(v)` / `new Object()` through an alias): a compiled constructor
 * carrying the statics direct reads answer (the same interned closures). Built once by `%builtin.Object.ctorValue` (dyn.objectConstructorValue). */
export const OBJECT_CTOR_VALUE_FN = "%builtin.Object.ctorValue";
export function ensureObjectConstructorValue(lowerer: Lowerer, loc: SrcLoc): void {
  if (lowerer.liftedFnNamed(OBJECT_CTOR_VALUE_FN) !== undefined) return;
  const names: string[] = [], values: IrExpr[] = [];
  const add = (name: string, value: IrExpr | null): void => { if (value) { names.push(name); values.push(lowerer.coerceToExpected(value, DYN)); } };
  for (const [name, fn] of Object.entries(OBJECT_CALLABLE_VALUES)) {
    if (!fn) continue;
    add(name, name === "is" ? { kind: "libCall", fn: "dyn.builtinFunction", args: [strLit("Object", loc), strLit("is", loc)], type: DYN, loc } : lowerer.lowerNativeCallableValue(fn, `Object.${name}`, loc));
  }
  add("assign", lowerObjectAssignValue(lowerer, loc));
  lowerer.liftedFns.push({
    name: OBJECT_CTOR_VALUE_FN, params: [], returnType: DYN, locals: [],
    body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.objectConstructorValue", args: [
      { kind: "dynArrLit", elems: names.map((n) => lowerer.coerceToExpected(strLit(n, loc), DYN)), type: DYN, loc }, { kind: "dynArrLit", elems: values, type: DYN, loc }], type: DYN, loc }, loc }], loc,
  });
}
export function lowerObjectConstructorRead(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  ensureObjectConstructorValue(lowerer, loc);
  return { kind: "call", callee: OBJECT_CTOR_VALUE_FN, args: [], type: DYN, loc };
}

/** The native host's `String` / `Number` / `Boolean` / `Function` read as values (and the `constructor` of a primitive or function): the interned coercion closures
 * (Function: a constructor that throws, no source text is compiled at run time), one per constructor so every reference is the same object. */
export const PRIMITIVE_CTOR_NAMES = ["String", "Number", "Boolean", "Function"] as const;
export const primitiveCtorValueFn = (name: string): string => `%builtin.${name}.ctorValue`;
/** The constructors a native page program without a JavaScript engine reads as compiled values. */
export const COMPILED_CTOR_VALUES: ReadonlySet<string> = new Set(["Array", "Object", "Symbol", ...PRIMITIVE_CTOR_NAMES]);
export function lowerCompiledCtorValue(lowerer: Lowerer, name: string, loc: SrcLoc): IrExpr {
  if (name === "Array") return lowerArrayConstructorRead(lowerer, loc);
  if (name === "Object") return lowerObjectConstructorRead(lowerer, loc);
  if (name === "Symbol") ensureSymbolCtorValue(lowerer, loc);
  else ensurePrimitiveCtorValues(lowerer, loc);
  return { kind: "call", callee: name === "Symbol" ? SYMBOL_CTOR_VALUE_FN : primitiveCtorValueFn(name), args: [], type: DYN, loc };
}
/** The native lane's `Promise` read as a value (a library that keeps the constructor: `this.promise = options.promise || Promise`, then
 * `this.promise.resolve(x)`): the runtime's interned constructor carrying its statics, each the generic algorithm with this constructor.
 * Built once by `%builtin.Promise.ctorValue`. */
export const PROMISE_CTOR_VALUE_FN = "%builtin.Promise.ctorValue";
const PROMISE_STATICS = ["all", "allSettled", "any", "race", "resolve", "reject"] as const;
/** (The fork's lowerPromiseConstructorRead(lowerer, loc); renamed: upstream's lowerPromiseConstructorRead in
 * expressions/property-access.ts reads a promise's `constructor` member.) */
export function lowerPromiseConstructorValue(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  if (lowerer.liftedFnNamed(PROMISE_CTOR_VALUE_FN) === undefined) {
    const ctor: IrExpr = { kind: "libCall", fn: "dyn.globalConstructor", args: [strLit("Promise", loc)], type: DYN, loc };
    const dyn = (e: IrExpr): IrExpr => lowerer.coerceToExpected(e, DYN);
    const values = PROMISE_STATICS.map((member): IrExpr => {
      const name = `%builtin.Promise.${member}`;
      lowerer.liftedFns.push({
        name, params: [{ localId: "v", name: "v", type: DYN }], returnType: DYN, locals: [{ id: "v", name: "v", type: DYN, mutable: false }],
        body: [{ kind: "return", value: { kind: "libCall", fn: "promise.genericStatic", args: [strLit(member, loc), ctor, varRef("v", DYN, loc)], type: DYN, loc }, loc }],
        loc, jsName: member, jsLength: 1,
      });
      return { kind: "dynFrom", value: { kind: "closure", fnName: name, captures: [], type: { kind: "func", params: [DYN], ret: DYN }, loc }, fnName: member, type: DYN, loc };
    });
    lowerer.liftedFns.push({
      name: PROMISE_CTOR_VALUE_FN, params: [], returnType: DYN, locals: [], loc,
      body: [{ kind: "return", value: { kind: "libCall", fn: "dyn.constructorStatics", args: [ctor,
        { kind: "dynArrLit", elems: PROMISE_STATICS.map((n) => dyn(strLit(n, loc))), type: DYN, loc }, { kind: "dynArrLit", elems: values, type: DYN, loc }, strLit("Promise", loc)], type: DYN, loc }, loc }],
    });
  }
  return { kind: "call", callee: PROMISE_CTOR_VALUE_FN, args: [], type: DYN, loc };
}

/** The deprecated node:constants module object: the runtime merges
 * os.constants' groups and fs.constants with crypto.constants, which a
 * lifted function answers from the baked table the first time the object
 * is built. */
export function builtinConstantsObject(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  const name = "%builtin.constants.crypto";
  if (!lowerer.builtinCallableValueFns.has(name)) {
    lowerer.builtinCallableValueFns.set(name, name);
    const fields = Object.entries(CRYPTO_CONSTANTS).map(([key, value]) => ({
      key: strLit(key, loc),
      value: box(builtinConstLit(value, loc)),
    }));
    lowerer.liftedFns.push({
      name,
      params: [],
      returnType: DYN,
      locals: [],
      body: [{ kind: "return", value: { kind: "dynObjLit", fields, type: DYN, loc }, loc }],
      loc,
    });
  }
  const table: IrExpr = {
    kind: "closure",
    fnName: name,
    captures: [],
    type: { kind: "func", params: [], ret: DYN },
    loc,
  };
  return { kind: "libCall", fn: "constants.object", args: [box(table)], type: DYN, loc };
}

/** The ES module namespace of the deprecated node:constants module: its
 * export names are the CommonJS object's own enumerable keys plus "default",
 * sorted by code unit, with a null prototype and no hasOwnProperty. The names
 * come from the platform's C library, so neither the compiler nor a census
 * can list them: the runtime sorts the keys of the merged constants object,
 * and a getter answers each read — "default" is the CommonJS object itself,
 * every other name a member of it. */
export function builtinConstantsEsmNamespace(lowerer: Lowerer, loc: SrcLoc): IrExpr {
  const name = "%builtin.constants.esm";
  if (!lowerer.builtinCallableValueFns.has(name)) {
    lowerer.builtinCallableValueFns.set(name, name);
    const member = (): IrExpr => varRef("constants", DYN, loc);
    lowerer.liftedFns.push({
      name,
      params: [{ localId: "key.0", name: "key", type: STRING }],
      returnType: DYN,
      locals: [
        { id: "key.0", name: "key", type: STRING, mutable: false },
        { id: "constants", name: "constants", type: DYN, mutable: false },
      ],
      body: [
        {
          kind: "varDecl",
          localId: "constants",
          init: builtinConstantsObject(lowerer, loc),
          loc,
        },
        {
          kind: "if",
          cond: {
            kind: "strEq",
            negated: false,
            left: varRef("key.0", STRING, loc),
            right: strLit("default", loc),
            type: BOOL,
            loc,
          },
          then: [{ kind: "return", value: member(), loc }],
          else_: null,
          loc,
        },
        {
          kind: "return",
          value: {
            kind: "dynKeyGet",
            value: member(),
            key: varRef("key.0", STRING, loc),
            type: DYN,
            loc,
          },
          loc,
        },
      ],
      loc,
    });
  }
  const keys = lowerer.declareHiddenLocal("%constantsKeys", arrayOf(STRING));
  const keyRef = (): IrExpr => varRef(keys.id, arrayOf(STRING), loc);
  return {
    kind: "seqExpr",
    stmts: [
      {
        kind: "varDecl",
        localId: keys.id,
        init: {
          kind: "libCall",
          fn: "dyn.objKeyStrings",
          args: [builtinConstantsObject(lowerer, loc)],
          type: arrayOf(STRING),
          loc,
        },
        loc,
      },
      {
        kind: "exprStmt",
        expr: {
          kind: "arrIntrinsic",
          method: "push",
          receiver: keyRef(),
          args: [strLit("default", loc)],
          type: F64,
          loc,
        },
        loc,
      },
    ],
    result: {
      kind: "libCall",
      fn: "module.namespaceDyn",
      args: [
        strLit("builtin:constants", loc),
        {
          kind: "arrIntrinsic",
          method: "sortPrimitive",
          receiver: keyRef(),
          args: [],
          type: arrayOf(STRING),
          loc,
        },
        {
          kind: "dynFrom",
          value: {
            kind: "closure",
            fnName: name,
            captures: [],
            type: funcOf([STRING], DYN),
            loc,
          },
          type: DYN,
          loc,
        },
        {
          kind: "dynFrom",
          value: {
            kind: "libCall",
            fn: "sym.wellKnown",
            args: [strLit("toStringTag", loc)],
            type: SYMBOL_T,
            loc,
          },
          type: DYN,
          loc,
        },
      ],
      type: DYN,
      loc,
    },
    type: DYN,
    loc,
  };
}

/** The untyped-caller twin of a builtin function value whose parameters
 * carry Node's validator names (BuiltinValueParam.name): every argument
 * arrives as a checked-dynamic value. With a `checked` entry point the
 * arguments reach it as given, followed by its constants; otherwise string
 * parameters pass through validateString in Node's order (`valueOrder`)
 * before the direct call's entry point. One interned adapter per entry,
 * so each read of the value is the same closure. */
export function checkedNativeCallableValue(
  lowerer: Lowerer,
  fn: BuiltinModuleFn,
  display: string,
  loc: SrcLoc,
): IrExpr {
  const valueParams = fn.valueParams ?? [];
  const raw = fn.checked !== undefined;
  const { callee, result, funcType, key } = checkedTwinSignature(fn);
  let fnName = lowerer.builtinCallableValueFns.get(key);
  if (!fnName) {
    fnName = keyedHelperName(lowerer, `%builtin.value.${callee}`, key);
    lowerer.builtinCallableValueFns.set(key, fnName);
    lowerer.builtinCallableValueNames.set(
      fnName,
      fn.valueName ?? display.slice(display.lastIndexOf(".") + 1),
    );
    if (fn.valueNameMainThreadOnly) lowerer.builtinCallableValueMainThreadNames.add(fnName);
    if (fn.valueLength !== undefined)
      lowerer.builtinCallableValueLengths.set(fnName, fn.valueLength);
    const params = valueParams.map((_, index) => ({
      localId: `arg.${index}`,
      name: `arg${index}`,
      type: DYN,
    }));
    const locals = params.map((param) => ({
      id: param.localId,
      name: param.name,
      type: param.type as IrType,
      mutable: false,
    }));
    // validateString under Node's name; an omitted optional argument (or
    // undefined) takes its default without a check, as Node's
    // `if (suffix !== undefined)` does.
    const checked = (param: BuiltinValueParam, index: number): IrExpr => {
      const ref = varRef(`arg.${index}`, DYN, loc);
      const name = strLit(param.name ?? `arg${index}`, loc);
      if (param.mode === "rest") {
        return {
          kind: "libCall",
          fn: "dyn.validateStrings",
          args: [ref, name],
          type: arrayOf(STRING),
          loc,
        };
      }
      const value: IrExpr = {
        kind: "libCall",
        fn: "dyn.validateString",
        args: [ref, name],
        type: STRING,
        loc,
      };
      if (param.mode !== "optional" || typeof param.defaultValue !== "string") return value;
      return {
        kind: "ternary",
        cond: { kind: "dynTest", test: "undefined", value: ref, type: BOOL, loc },
        then: strLit(param.defaultValue, loc),
        else_: value,
        type: STRING,
        loc,
      };
    };
    const body: IrStmt[] = [];
    const args: IrExpr[] = valueParams.map((param, index) =>
      raw || param.type.kind === "dyn"
        ? varRef(`arg.${index}`, DYN, loc)
        : varRef(`checked.${index}`, param.mode === "rest" ? arrayOf(STRING) : STRING, loc),
    );
    // Validate in Node's order, then call with the arguments in place.
    for (const index of fn.valueOrder ?? valueParams.map((_, i) => i)) {
      const param = valueParams[index]!;
      if (raw || param.type.kind === "dyn") continue;
      const init = checked(param, index);
      locals.push({
        id: `checked.${index}`,
        name: `checked${index}`,
        type: init.type,
        mutable: false,
      });
      body.push({ kind: "varDecl", localId: `checked.${index}`, init, loc });
    }
    const call: IrExpr = {
      kind: "libCall",
      fn: callee,
      args: [
        ...(fn.checked?.leadingArgs ?? []).map((value) => boolLit(value, loc)),
        ...args,
        ...(fn.checked?.args ?? []).map((value) => boolLit(value, loc)),
      ],
      type: result,
      loc,
    };
    body.push(
      result.kind === "void"
        ? { kind: "exprStmt", expr: call, loc }
        : { kind: "return", value: call, loc },
    );
    if (result.kind === "void") body.push({ kind: "return", value: null, loc });
    lowerer.liftedFns.push({
      name: fnName,
      ...(fn.valueNameMainThreadOnly
        ? {}
        : { displayName: fn.valueName ?? display.slice(display.lastIndexOf(".") + 1) }),
      params,
      returnType: result,
      locals,
      body,
      loc,
    });
  }
  return { kind: "closure", fnName, captures: [], type: funcType, loc };
}

/** The entry point, result, function type and interning key of a builtin's
 * checked twin (checkedNativeCallableValue). */
function checkedTwinSignature(fn: BuiltinModuleFn): {
  callee: IrLibFn;
  result: IrType;
  funcType: IrType & { kind: "func" };
  key: string;
} {
  const callee = fn.checked?.fn ?? fn.valueFn ?? fn.fn;
  const result = fn.checked ? (fn.checked.result ?? fn.result) : fn.result;
  const shapes: ParamShape[] = (fn.valueParams ?? []).map((param): ParamShape => ({
    mode: param.mode === "rest" ? "dynRest" : param.mode === "optional" ? "omittable" : "required",
    type: DYN,
  }));
  const funcType = funcTypeFromParamShapes(shapes, result);
  const leading = fn.checked?.leadingArgs;
  const key = `checked:${callee}:${leading === undefined ? "" : `${JSON.stringify(leading)}:`}${JSON.stringify(fn.checked?.args ?? [])}:${typeKey(funcType)}`;
  return { callee, result, funcType, key };
}

/** A builtin function a module holds both as its typed adapter and as its
 * checked twin is one JavaScript function: the entry module's
 * initialization makes the adapter stand for the twin
 * (closure.shareIdentity), so the two compare equal, key the same Map entry
 * and share one property table however each reached the comparison (a typed
 * slot, an array element, a generic helper's result, an untyped value). A
 * module that makes only one of the two has nothing to reconcile and is
 * left as it is. */
export function shareBuiltinValueIdentities(lowerer: Lowerer, functions: IrFunction[]): void {
  if (lowerer.builtinCheckedValues.size === 0) return;
  const entryInit = lowerer.initNameOf.get(lowerer.entry);
  const entry = functions.find((fn) => fn.name === entryInit);
  if (entry === undefined) return;
  // The function values the module's code makes, by function name.
  const made = new Set<string>();
  for (const fn of functions)
    everyStmtList(fn.body, {
      expr: (expr) => {
        if (expr.kind === "closure" && expr.captures.length === 0) made.add(expr.fnName);
        return true;
      },
      stmt: () => true,
    });
  const shares: IrStmt[] = [];
  const loc: SrcLoc = { ...entry.loc, end: entry.loc.start };
  for (const [adapter, { fn, type }] of lowerer.builtinCheckedValues) {
    const twin = checkedTwinSignature(fn);
    const twinName = lowerer.builtinCallableValueFns.get(twin.key);
    if (twinName === undefined || twinName === adapter) continue;
    if (!made.has(adapter) || !made.has(twinName)) continue;
    shares.push({
      kind: "exprStmt",
      expr: {
        kind: "libCall",
        fn: "closure.shareIdentity",
        args: [
          { kind: "closure", fnName: adapter, captures: [], type, loc },
          { kind: "closure", fnName: twinName, captures: [], type: twin.funcType, loc },
          // Node's `length` for the builtin: a rest parameter does not count.
          numLit(
            fn.valueLength ??
              (fn.valueParams ?? []).filter((param) => param.mode !== "rest").length,
            loc,
          ),
        ],
        type: VOID,
        loc,
      },
      loc,
    });
  }
  entry.body.unshift(...shares);
}

/** Every builtin function value that becomes untyped boxes as its checked
 * twin, under the builtin's name and length, wherever the boxing happens: a
 * module handle's member, an assertion's argument, or a read of a binding
 * whose only stores are that builtin (`const join = path.join`): a const
 * local, or a module-level binding, whose stores are all visible here.
 * An untyped caller then holds the value that validates its arguments as
 * Node does, and it compares equal to the same builtin read anywhere else.
 * A binding read keeps its own evaluation, so its TDZ check still runs. */
export function boxBuiltinValuesChecked(
  lowerer: Lowerer,
  functions: IrFunction[],
  census: FunctionCensus,
): void {
  const names = lowerer.builtinCallableValueNames;
  if (names.size === 0) return;
  const lengths = lowerer.builtinCallableValueLengths;
  const mainThreadNames = lowerer.builtinCallableValueMainThreadNames;
  const builtin = (expr: IrExpr | null): expr is Extract<IrExpr, { kind: "closure" }> =>
    expr !== null &&
    expr.kind === "closure" &&
    expr.captures.length === 0 &&
    (names.has(expr.fnName) || lowerer.builtinCheckedValues.has(expr.fnName));
  // Bindings and the one builtin closure they hold, or null when a binding
  // stores anything else. Locals are keyed by their function.
  const globals = new Set(lowerer.globalsList.map((g) => g.id));
  const bound = new Map<string, Extract<IrExpr, { kind: "closure" }> | null>();
  const note = (key: string, value: IrExpr | null): void => {
    const previous = bound.get(key);
    const next = builtin(value) ? value : null;
    bound.set(
      key,
      previous === undefined || (previous !== null && next?.fnName === previous.fnName)
        ? next
        : null,
    );
  };
  const localKey = (fn: IrFunction, id: string): string => `${fn.name}\u0000${id}`;
  for (const fn of functions) {
    const constLocals = new Set(fn.locals.filter((l) => !l.mutable).map((l) => l.id));
    const keyOf = (id: string): string | null =>
      constLocals.has(id) ? localKey(fn, id) : globals.has(id) ? id : null;
    // Any other node naming a binding (a for-of target, a catch binding, an
    // expression-level write) may store something else in it.
    const other = (node: object): void => {
      for (const field of ["localId", "catchLocalId"]) {
        const id = (node as Record<string, unknown>)[field];
        const key = typeof id === "string" ? keyOf(id) : null;
        if (key) note(key, null);
      }
    };
    everyStmtList(fn.body, {
      expr: (expr) => {
        if (expr.kind !== "varRef") other(expr);
        return true;
      },
      stmt: (stmt) => {
        const key = stmt.kind === "varDecl" || stmt.kind === "assign" ? keyOf(stmt.localId) : null;
        if (stmt.kind === "varDecl" && key) {
          if (stmt.init) note(key, stmt.init);
        } else if (stmt.kind === "assign" && key) note(key, stmt.value);
        else other(stmt);
        return true;
      },
    });
  }
  const lifted = lowerer.liftedFns.length;
  for (const fn of functions) {
    // The rewrite only changes a `dynFrom` boxing a builtin value.
    if (!census.hasExpr(fn, "dynFrom")) continue;
    fn.body = transformStmtList(fn.body, {
      stmt: (stmt) => stmt,
      expr: (expr) => {
        if (expr.kind !== "dynFrom") return expr;
        const read = expr.value.kind === "varRef" ? expr.value : null;
        const source = read
          ? (bound.get(localKey(fn, read.localId)) ?? bound.get(read.localId) ?? null)
          : builtin(expr.value)
            ? expr.value
            : null;
        if (!source) return expr;
        const value = lowerer.checkedBuiltinValue(source);
        const fnName =
          expr.fnName ??
          names.get(source.fnName) ??
          (value.kind === "closure" ? names.get(value.fnName) : undefined);
        const fnLength =
          expr.fnLength ??
          lengths.get(source.fnName) ??
          (value.kind === "closure" ? lengths.get(value.fnName) : undefined);
        const nameMainThreadOnly =
          expr.fnNameMainThreadOnly === true ||
          mainThreadNames.has(source.fnName) ||
          (value.kind === "closure" && mainThreadNames.has(value.fnName));
        const boxed: IrExpr = {
          ...expr,
          value,
          ...(fnName !== undefined ? { fnName } : {}),
          ...(fnLength !== undefined ? { fnLength } : {}),
          ...(nameMainThreadOnly ? { fnNameMainThreadOnly: true as const } : {}),
        };
        if (!read) return boxed;
        return {
          kind: "seqExpr",
          stmts: [{ kind: "exprStmt", expr: read, loc: read.loc }],
          result: boxed,
          type: DYN,
          loc: expr.loc,
        };
      },
    });
  }
  functions.push(...lowerer.liftedFns.slice(lifted));
}

/** A JavaScript call of a builtin with named value parameters whose
 * arguments are not the native parameters' types or omit one
 * (`path.matchesGlob(123, glob)`, `path.toNamespacedPath()`,
 * `path.join("a", 1)`): the call goes through the checked adapter
 * (checkedNativeCallableValue), which applies Node's validation and answers
 * the value Node answers. A rest parameter takes every argument from its
 * position on, as the adapter's untyped pack. Null for every other call,
 * which keeps the direct lowering. */
export function jsCheckedBuiltinCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  fn: BuiltinModuleFn,
  display: string,
  loc: SrcLoc,
): IrExpr | null {
  const params = fn.valueParams;
  if (!params?.some((param) => param.name !== undefined)) return null;
  // Only a trailing rest parameter (Node's `...paths`) is a pack.
  const restAt = params.findIndex((param) => param.mode === "rest");
  if (restAt >= 0 && restAt !== params.length - 1) return null;
  if (!isJsSourceFile(ts.getSourceFileOfNode(call))) return null;
  const args = call.arguments.nodes;
  if (args.some((arg) => ts.isSpreadElement(arg))) return null;
  if (restAt < 0 && args.length > params.length) return null;
  // An omitted required argument is undefined to Node's validation too.
  const required = params.filter((param) => param.mode === "required").length;
  const mismatch =
    args.length < required ||
    args.some((arg, index) => {
      const want = params[restAt >= 0 && index > restAt ? restAt : index]!.type;
      if (want.kind === "dyn") return false;
      const type = lowerer.mapTypeOf(lowerer.typeOf(arg));
      return type === null || !typeEquals(type, want);
    });
  if (!mismatch) return null;
  const adapter = checkedNativeCallableValue(lowerer, fn, display, loc);
  if (adapter.kind !== "closure") return null;
  return {
    kind: "call",
    callee: adapter.fnName,
    args: params.map((param, index): IrExpr => {
      if (param.mode === "rest") {
        const elems = args.slice(index).map((arg) => lowerer.lowerExprExpecting(arg, DYN));
        return { kind: "dynArrLit", elems, type: DYN, loc };
      }
      return index < args.length
        ? lowerer.lowerExprExpecting(args[index]!, DYN)
        : dynUndefinedExpr(loc);
    }),
    type: fn.checked?.result ?? fn.result,
    loc,
  };
}
