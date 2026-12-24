// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import * as ts from "../ts7/adapter.js";
import { DYN, STRING, arrayOf, type IrExpr, type SrcLoc, BOOL, JSVAL, funcOf } from "../../ir/ir.js";
import { browserTarget, wasmGcLaneTarget } from "../browser-target.js";
import { locOf } from "../program.js";
import type { Lowerer } from "./lowerer.js";
import { COMMONJS_MODULE_BINDINGS } from "../builtin-modules.js";
import { nodeUndefinedGlobalName } from "./lower-namespaces.js";
import { globalObjectType } from "./global-object-names.js";

/** A stored global object has identity and survives module/function boundaries.
 * Known globals without a value implementation refuse at runtime; absent host
 * capabilities answer undefined. The checker supplies names, never values. */
export function lowerGlobalValue(lowerer: Lowerer, expr: ts.Expression): IrExpr {
  // The names are the global object's own, not the spelling's: an alias
  // typed `any` (`const host: any = globalThis`) would register no names,
  // and every built-in read through it would answer undefined.
  return lowerGlobalValueOfType(
    lowerer,
    globalObjectType(lowerer, expr) ?? lowerer.typeOf(expr),
    locOf(expr),
  );
}

/** `Function("return this")` and `new Function("return this")`: bundled
 * libraries' global-object probe (lodash's _root.js, regenerator, core-js).
 * The function the Function constructor builds from exactly that source
 * returns its sloppy-mode `this`: the global object when called without a
 * receiver (or with null/undefined), the receiver itself when it is an
 * object or function, and its wrapper object when it is a primitive (sloppy
 * mode boxes it). Browser target: a lifted function answering exactly that
 * (the page's globalThis, the page's wrapper objects). Null for any other
 * call, which keeps the Function constructor's fence (there
 * is no runtime code generation). */
export function lowerFunctionReturnThis(lowerer: Lowerer, expr: ts.CallExpression | ts.NewExpression): IrExpr | null {
  if (!browserTarget()) return null;
  let callee: ts.Expression = expr.expression;
  while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
  if (!ts.isIdentifier(callee) || callee.text !== "Function" || !lowerer.isStdlibGlobal(callee, "Function")) return null;
  const args = expr.arguments?.nodes ?? [];
  if (args.length !== 1 || !ts.isStringLiteralLike(args[0]!)) return null;
  if (args[0]!.text.trim().replace(/;$/, "").trim() !== "return this") return null;
  const loc = locOf(expr);
  const name = "%builtin.Function.returnThis";
  if (lowerer.liftedFnNamed(name) === undefined) {
    const self: IrExpr = { kind: "varRef", localId: "this.0", type: DYN, loc };
    const test = (test: "nullish" | "object" | "function"): IrExpr => ({ kind: "dynTest", test, value: self, type: BOOL, loc });
    const globalObject = lowerer.coerceToExpected({ kind: "jsOp", op: "globalGet", name: "globalThis", args: [], type: JSVAL, loc }, DYN);
    lowerer.liftedFns.push({
      name, params: [], returnType: DYN, loc,
      locals: [{ id: "this.0", name: "this", type: DYN, mutable: false }],
      body: [
        { kind: "varDecl", localId: "this.0", init: { kind: "libCall", fn: "dyn.this", args: [], type: DYN, loc }, loc },
        { kind: "if", cond: test("nullish"), then: [{ kind: "return", value: globalObject, loc }], else_: null, loc },
        { kind: "if", cond: test("object"), then: [{ kind: "return", value: self, loc }], else_: null, loc },
        { kind: "if", cond: test("function"), then: [{ kind: "return", value: self, loc }], else_: null, loc },
        // A primitive receiver: sloppy mode boxes it (the page's wrapper object, as Object(v) gives).
        { kind: "return", value: { kind: "dynCall", callee: lowerer.coerceToExpected({ kind: "jsOp", op: "globalGet", name: "Object", args: [], type: JSVAL, loc }, DYN),
          calleeName: "Object", args: [self], type: DYN, loc }, loc },
      ],
    });
  }
  return { kind: "closure", fnName: name, captures: [], type: funcOf([], DYN), loc };
}

/** The global object itself, whatever spelling reached it — `globalThis`, a
 * cast (`(globalThis as any)`), or an alias. The name table comes from the
 * `globalThis` symbol rather than from the read's own type: a cast to a type
 * the checker knows no members of would otherwise register an empty table and
 * send every declared name to the runtime's undefined. */
export function lowerGlobalObjectValue(lowerer: Lowerer, node: ts.Node, loc: SrcLoc): IrExpr {
  // WasmGC and page programs have no native global object (global.native): the page's globalThis is the value.
  if (wasmGcLaneTarget())
    return lowerer.coerceToExpected({ kind: "jsOp", op: "globalGet", name: "globalThis", args: [], type: JSVAL, loc }, DYN);
  return lowerGlobalValueOfType(lowerer, globalObjectType(lowerer, node), loc);
}

/** The global object a sloppy-mode function receives as `this` when it is
 * called with undefined or null: the value `globalThis` reads. */
export function lowerSloppyGlobalReceiver(lowerer: Lowerer, node: ts.Node, loc: SrcLoc): IrExpr {
  return lowerGlobalObjectValue(lowerer, node, loc);
}

function lowerGlobalValueOfType(lowerer: Lowerer, type: ts.Type | undefined, loc: SrcLoc): IrExpr {
  // The temporal global is typed for the programs that name it (TS 7's
  // lib slice) but absent in Node 24, and the CommonJS module bindings are
  // not properties of the global object: reads answer undefined.
  const names = (type === undefined ? [] : lowerer.checker.getPropertiesOfType(type))
    .map((property) => ts.symbolName(property))
    .filter((name) => !nodeUndefinedGlobalName(name) && !COMMONJS_MODULE_BINDINGS.has(name));
  return {
    kind: "libCall",
    fn: "global.native",
    // One immortal name table per program (keyed by its contents): reading
    // the global object in a hot path allocates nothing, and the runtime
    // recognizes a table it has already registered.
    args: [
      {
        kind: "templateStrings",
        key: `%globalThis.names:${names.join(",")}`,
        cooked: names,
        type: arrayOf(STRING),
        loc,
      },
    ],
    type: DYN,
    loc,
  };
}
