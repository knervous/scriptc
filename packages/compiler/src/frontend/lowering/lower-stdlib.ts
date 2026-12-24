// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import {
  boolLit,
  dynUndefinedExpr,
  nodeThrowExpr,
  numLit,
  strLit,
  varRef,
} from "../../ir/build.js";
import { InternalCompilerError } from "../../errors.js";
import { resolve } from "node:path";

import { webStreamClassKindOf } from "./builtins/web-streams-dyn.js";
import { staticString } from "./builtins/module-resolution.js";
import { resolveNpmImport } from "../program.js";
import * as ts from "../ts7/adapter.js";
import { withoutParenthesesTypeWrappers } from "../outer-expressions.js";
import { lowerToNumberArguments } from "./lower-exprs.js";
import { dynArgumentPack } from "./call-arguments.js";
import type { Lowerer } from "./lowerer.js";
import { definitelyNoUndiciDispatcher, fetchThroughDispatcher, programHasUndiciPackage } from "./fetch-dispatcher.js";
import { isDeclaredInAmbientNamespace, packageMemberIsData, packageTypeIsData } from "../type-mapper.js";
import {
  arrayOf,
  BOOL,
  BYTES_U8,
  DYN,
  F64,
  JSVAL,
  MAX_ISLAND_CALLBACK_ARITY,
  type IrExpr,
  type IrStmt,
  type IrType,
  type SrcLoc,
  STRING,
  VOID,
  canConvertToDyn,
  canMarshalTypedFuncIntoIsland,
  isOpaqueCrossingType,
  islandPromisePayloadTag,
  isUnitType,
  typeEquals,
} from "../../ir/ir.js";
import {
  STDLIB_SURFACE,
  type StdlibFnEntry,
  STATIC_MATH_FNS,
  STATIC_MATH_PROPS,
  boundaryIntoIslandMsg,
  stdlibGlobalNameOf,
  isCompiledCodecMember,
} from "./surfaces.js";
import {
  type ScrDiagnostic,
  requiresDynamicApiDiag,
  unsupportedNativeApiDiag,
  unsupportedPackageImportDiag,
  unsupportedPackageValueDiag,
} from "../../diagnostics/diagnostic.js";
import {
  esmNamedImportLinkCrash,
  isCjsJsFile,
  isJsSourceFile,
  locOf,
  npmPackageNameOf,
  type StartupCrash,
} from "../program.js";
import { foldedStringKeyOf, lowerDynObjectLiteral } from "./expressions/object-literals.js";
import { builtinConstantsEsmNamespace } from "./lower-builtin-values.js";
import { noteEventListeners } from "./lower-event-target.js";
import { abortHandleOf, isStdlibEventTargetReceiver } from "./builtins/abort-signal.js";
import { PoisonError, newFnCtx, own } from "./lowerer.js";
import { builtinCalleeName, refuseWrittenBuiltin } from "./lower-calls.js";
import { node24FetchCompatProfile, staticFetchMembers } from "../../compat/fetch-profile.js";
import { fetchMemberMayBeOwn } from "./handle-properties.js";
import { classGeneratorIterable } from "./class-iterables.js";
import { generatorDrain } from "./iterator-adapters.js";
import { boundSpecifier } from "../specifier-bounds.js";
import { dynImportKey } from "./lower-modules.js";
import { tsgoPath } from "../dts-paths.js";
import { isSafeToRepeat } from "./expressions/evaluation-safety.js";

import { readsUntypedResult } from "./js-untyped-results.js";
import {
  nativeAnyEnabled,
  browserTarget,
  llvmLaneTarget,
  hostHandlesEnabled,
  nativeDyn,
  nativePageWithoutEngine,
  wasmGcEmitterTarget,
} from "../browser-target.js";
import { importCallSpecifier } from "./import-call.js";
import { dynCallArgs } from "./lower-calls.js";
import { lowerCheckedArrayFrom } from "./containers/array-construction.js";
import { pageExitDeclared } from "./expressions/property-access.js";

export function refuseUnsupportedApi(
  lowerer: Lowerer,
  feature: string,
  node: ts.Node,
  hint?: string,
): never {
  lowerer.pushDiag(unsupportedNativeApiDiag(feature, locOf(node), hint));
  throw new PoisonError();
}

export function stdlibGlobalFnOf(lowerer: Lowerer, ident: ts.Identifier): StdlibFnEntry | null {
  const entry = own(STDLIB_SURFACE.globals, ident.text);
  if (!entry) return null;
  const symbol = lowerer.resolveValueSymbol(ident);
  if (!symbol || !lowerer.isStdlibSymbol(symbol)) return null;
  return entry;
}

function requestInitLiteralKey(lowerer: Lowerer, prop: ts.ObjectLiteralElementLike): string | null {
  if (
    !ts.isPropertyAssignment(prop) &&
    !ts.isShorthandPropertyAssignment(prop) &&
    !ts.isMethodDeclaration(prop)
  ) {
    return null;
  }
  const name = prop.name;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  if (ts.isNumericLiteral(name)) return String(Number(name.text));
  if (ts.isComputedPropertyName(name)) return foldedStringKeyOf(lowerer, name.expression);
  return null;
}

function requestInitStaticBoolean(lowerer: Lowerer, value: ts.Expression): boolean | null {
  const expr = withoutParenthesesTypeWrappers(value);
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (expr.kind === ts.SyntaxKind.FalseKeyword) return false;
  const text = lowerer.checker.typeToString(lowerer.typeOf(expr));
  return text === "true" ? true : text === "false" ? false : null;
}

/** Symbols whose object value is mutated through a property write. A const
 * binding keeps the binding stable, not the object: following its initializer
 * after `init.cache = undefined` would diagnose the stale literal instead of
 * the value fetch actually observes. Built lazily and diagnostic-free. */
function requestInitPropMutatedSymbols(lowerer: Lowerer): Set<ts.Symbol> {
  if (lowerer.requestInitPropMutatedSyms) {
    return lowerer.requestInitPropMutatedSyms;
  }
  const symbols = new Set<ts.Symbol>();
  const noteBase = (target: ts.Expression): void => {
    let base = withoutParenthesesTypeWrappers(target);
    while (ts.isPropertyAccessExpression(base) || ts.isElementAccessExpression(base)) {
      base = withoutParenthesesTypeWrappers(base.expression);
    }
    if (!ts.isIdentifier(base)) return;
    try {
      const symbol = lowerer.resolveValueSymbol(base);
      if (symbol) symbols.add(symbol);
    } catch {
      /* not a traceable RequestInit candidate */
    }
  };
  for (const source of lowerer.program.getImplementationSourceFiles()) {
    if (source.isDeclarationFile) continue;
    const walk = (node: ts.Node): void => {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment &&
        (ts.isPropertyAccessExpression(node.left) || ts.isElementAccessExpression(node.left))
      ) {
        noteBase(node.left);
      } else if (
        (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
        (node.operator === ts.SyntaxKind.PlusPlusToken ||
          node.operator === ts.SyntaxKind.MinusMinusToken) &&
        (ts.isPropertyAccessExpression(node.operand) || ts.isElementAccessExpression(node.operand))
      ) {
        noteBase(node.operand);
      } else if (ts.isDeleteExpression(node)) {
        noteBase(node.expression);
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
  }
  lowerer.requestInitPropMutatedSyms = symbols;
  return symbols;
}

function requestInitConstBacked(
  lowerer: Lowerer,
  value: ts.Expression,
  seen: Set<ts.Symbol>,
): boolean {
  const expr = withoutParenthesesTypeWrappers(value);
  if (ts.isObjectLiteralExpression(expr)) return true;
  if (ts.isConditionalExpression(expr)) {
    const selected = requestInitStaticBoolean(lowerer, expr.condition);
    if (selected !== null) {
      return requestInitConstBacked(
        lowerer,
        selected ? expr.whenTrue : expr.whenFalse,
        new Set(seen),
      );
    }
    return (
      requestInitConstBacked(lowerer, expr.whenTrue, new Set(seen)) &&
      requestInitConstBacked(lowerer, expr.whenFalse, new Set(seen))
    );
  }
  if (!ts.isIdentifier(expr)) return false;
  const symbol = lowerer.resolveValueSymbol(expr);
  if (!symbol || seen.has(symbol)) return false;
  if (requestInitPropMutatedSymbols(lowerer).has(symbol)) return false;
  seen.add(symbol);
  const declarations = symbol.declarations.filter(
    (declaration): declaration is ts.VariableDeclaration =>
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer !== undefined &&
      ts.isVariableDeclarationList(declaration.parent) &&
      (declaration.parent.flags & ts.NodeFlags.Const) !== 0,
  );
  return (
    declarations.length > 0 &&
    declarations.every((declaration) =>
      requestInitConstBacked(lowerer, declaration.initializer!, new Set(seen)),
    )
  );
}

type RequestInitValueSelector =
  | { kind: "property"; key: string }
  | { kind: "index"; index: number };

/** Visit the values selected by one key or index on a const-backed object or
 * array. Property symbols can come from annotations rather than the literal
 * supplying the runtime value, so tracing follows receiver initializers. */
function visitRequestInitConstSelectedValues(
  lowerer: Lowerer,
  value: ts.Expression,
  selector: RequestInitValueSelector,
  seen: Set<ts.Symbol>,
  visit: (value: ts.Expression) => void,
): boolean {
  const expr = withoutParenthesesTypeWrappers(value);
  if (selector.kind === "property" && ts.isObjectLiteralExpression(expr)) {
    // Last contributor wins. A definite later property (including one from
    // a statically traced spread) hides earlier values exactly as it does at
    // runtime; a conditional/missing spread keeps the earlier contributor
    // in the possible-value set.
    for (let i = expr.properties.nodes.length - 1; i >= 0; i--) {
      const property = expr.properties.nodes[i]!;
      if (ts.isSpreadAssignment(property)) {
        const defines = visitRequestInitConstSelectedValues(
          lowerer,
          property.expression,
          selector,
          new Set(seen),
          visit,
        );
        if (defines) return true;
        continue;
      }
      if (requestInitLiteralKey(lowerer, property) !== selector.key) continue;
      if (ts.isPropertyAssignment(property)) {
        visit(property.initializer);
      } else if (ts.isShorthandPropertyAssignment(property) && ts.isIdentifier(property.name)) {
        visit(property.name);
      }
      return true;
    }
    return false;
  }
  if (selector.kind === "index" && ts.isArrayLiteralExpression(expr)) {
    const element = expr.elements.nodes[selector.index];
    if (element === undefined || ts.isOmittedExpression(element) || ts.isSpreadElement(element)) {
      return false;
    }
    visit(element);
    return true;
  }
  if (ts.isConditionalExpression(expr)) {
    const selected = requestInitStaticBoolean(lowerer, expr.condition);
    if (selected !== null) {
      return visitRequestInitConstSelectedValues(
        lowerer,
        selected ? expr.whenTrue : expr.whenFalse,
        selector,
        seen,
        visit,
      );
    }
    const whenTrue = visitRequestInitConstSelectedValues(
      lowerer,
      expr.whenTrue,
      selector,
      new Set(seen),
      visit,
    );
    const whenFalse = visitRequestInitConstSelectedValues(
      lowerer,
      expr.whenFalse,
      selector,
      new Set(seen),
      visit,
    );
    return whenTrue && whenFalse;
  }
  if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
    const member = ts.isPropertyAccessExpression(expr)
      ? expr.name.text
      : foldedStringKeyOf(lowerer, expr.argumentExpression);
    if (member === null) return false;
    const nested: ts.Expression[] = [];
    const receiverDefines = visitRequestInitConstSelectedValues(
      lowerer,
      expr.expression,
      { kind: "property", key: member },
      new Set(seen),
      (value) => nested.push(value),
    );
    let nestedDefines = nested.length > 0;
    for (const value of nested) {
      if (!visitRequestInitConstSelectedValues(lowerer, value, selector, new Set(seen), visit)) {
        nestedDefines = false;
      }
    }
    return receiverDefines && nestedDefines;
  }
  if (!ts.isIdentifier(expr)) return false;
  const symbol = lowerer.resolveValueSymbol(expr);
  if (!symbol || seen.has(symbol)) return false;
  if (requestInitPropMutatedSymbols(lowerer).has(symbol)) return false;
  seen.add(symbol);
  let sawDeclaration = false;
  let defines = true;
  for (const declaration of symbol.declarations) {
    if (
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer !== undefined &&
      ts.isVariableDeclarationList(declaration.parent) &&
      (declaration.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      sawDeclaration = true;
      if (
        !visitRequestInitConstSelectedValues(
          lowerer,
          declaration.initializer,
          selector,
          new Set(seen),
          visit,
        )
      ) {
        defines = false;
      }
    }
  }
  return sawDeclaration && defines;
}

type RequestInitBindingSelector =
  | { kind: "property"; key: string }
  | { kind: "index"; index: number };

function requestInitConstBindingSource(
  lowerer: Lowerer,
  declaration: ts.BindingElement,
): { initializer: ts.Expression; selectors: RequestInitBindingSelector[] } | null {
  const selectors: RequestInitBindingSelector[] = [];
  let current = declaration;
  while (true) {
    const pattern = current.parent;
    if (ts.isObjectBindingPattern(pattern)) {
      if (current.dotDotDotToken) return null;
      const key = fetchObjectBindingMemberName(lowerer, current);
      if (key === null) return null;
      selectors.unshift({ kind: "property", key });
    } else if (ts.isArrayBindingPattern(pattern)) {
      if (current.dotDotDotToken) return null;
      const index = pattern.elements.nodes.indexOf(current);
      if (index < 0) return null;
      selectors.unshift({ kind: "index", index });
    } else {
      return null;
    }

    const owner = pattern.parent;
    if (ts.isBindingElement(owner)) {
      current = owner;
      continue;
    }
    if (
      !ts.isVariableDeclaration(owner) ||
      owner.initializer === undefined ||
      !ts.isVariableDeclarationList(owner.parent) ||
      (owner.parent.flags & ts.NodeFlags.Const) === 0
    ) {
      return null;
    }
    return { initializer: owner.initializer, selectors };
  }
}

function visitRequestInitConstBindingValues(
  lowerer: Lowerer,
  value: ts.Expression,
  selectors: readonly RequestInitBindingSelector[],
  seen: Set<ts.Symbol>,
  visit: (value: ts.Expression) => void,
): boolean {
  const selector = selectors[0];
  if (selector === undefined) {
    visit(value);
    return true;
  }
  let nestedDefines = true;
  const visitNested = (nested: ts.Expression): void => {
    if (
      !visitRequestInitConstBindingValues(lowerer, nested, selectors.slice(1), new Set(seen), visit)
    ) {
      nestedDefines = false;
    }
  };
  const defines = visitRequestInitConstSelectedValues(lowerer, value, selector, seen, visitNested);
  return defines && nestedDefines;
}

function fenceRequestInitProperty(
  lowerer: Lowerer,
  access: ts.PropertyAccessExpression | ts.ElementAccessExpression,
  seen: Set<ts.Symbol>,
): void {
  const key = ts.isPropertyAccessExpression(access)
    ? access.name.text
    : foldedStringKeyOf(lowerer, access.argumentExpression);
  if (key === null) return;
  visitRequestInitConstSelectedValues(
    lowerer,
    access.expression,
    { kind: "property", key },
    new Set(),
    (value) => fenceRequestInitValueInner(lowerer, value, seen),
  );
  if (!requestInitConstBacked(lowerer, access.expression, new Set())) return;
  const symbol = ts.isPropertyAccessExpression(access)
    ? lowerer.checker.getSymbolAtLocation(access.name)
    : lowerer.checker.getPropertyOfType(lowerer.typeOf(access.expression), key);
  if (!symbol || seen.has(symbol)) return;
  seen.add(symbol);
  for (const declaration of symbol.declarations) {
    if (ts.isPropertyAssignment(declaration)) {
      fenceRequestInitValueInner(lowerer, declaration.initializer, seen);
    } else if (ts.isShorthandPropertyAssignment(declaration) && ts.isIdentifier(declaration.name)) {
      fenceRequestInitValueInner(lowerer, declaration.name, seen);
    }
  }
}

/** Whether a RequestInit body value is certainly a FormData: every
 * non-nullish arm of its type is the stdlib FormData, whose multipart
 * encoding the native fetch does not implement. Blob and File arms are
 * BodyInit's supported forms, and a union that also holds a string or bytes
 * arm stays compilable because the value at run time may be one of those. */
function definiteFormDataBody(lowerer: Lowerer, type: ts.Type): boolean {
  const base = lowerer.checker.getBaseTypeOfLiteralType(type);
  const arms = base.isUnionType() ? ts.constituentTypes(base) : [base];
  let seen = false;
  for (const arm of arms) {
    if ((arm.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0)
      continue;
    const sym = arm.getAliasSymbol() ?? arm.getSymbol();
    if (sym === undefined || ts.symbolName(sym) !== "FormData" || !lowerer.isStdlibSymbol(sym))
      return false;
    seen = true;
  }
  return seen;
}

function fenceRequestInitObject(
  lowerer: Lowerer,
  init: ts.ObjectLiteralExpression,
  seen: Set<ts.Symbol>,
): void {
  const contextual = lowerer.checker.getContextualType(init);
  const contextualArms = contextual?.isUnionType()
    ? ts.constituentTypes(contextual)
    : contextual
      ? [contextual]
      : [];
  const rows = node24FetchCompatProfile().inventory.entries.filter(
    (entry) => entry.owner === "RequestInit" && entry.placement === "dictionary",
  );
  const shadowed = new Set<string>();
  const fence = (row: (typeof rows)[number], value: ts.Expression | null, blame: ts.Node): void => {
    const memberSym = (): ts.Symbol | undefined =>
      contextualArms
        .map((arm) => lowerer.checker.getPropertyOfType(arm, row.member))
        .find((member) => member !== undefined);
    if (value !== null) {
      const type = lowerer.typeOf(withoutParenthesesTypeWrappers(value));
      if (
        ts.isVoidExpression(withoutParenthesesTypeWrappers(value)) ||
        (type.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0
      ) {
        return;
      }
      // Node sends a FormData body as a multipart encoding. The native fetch
      // has none, and its USVString fallback would send "[object FormData]"
      // under text/plain, a silent divergence: refuse the type by name.
      // Blob and File bodies send their bytes and type, as Node does.
      if (!lowerer.dynamic && row.member === "body" && definiteFormDataBody(lowerer, type)) {
        lowerer.noLowering(
          "RequestInit body 'FormData' in a static build",
          blame,
          "the native fetch sends string, Uint8Array, ReadableStream, Blob, File, or null bodies; a FormData body needs multipart encoding, which the native fetch does not implement",
          memberSym(),
        );
      }
    }
    // An island build (--dynamic) runs the engine's fetch, which takes
    // every member the inventory does not call unsupported.
    if (lowerer.dynamic ? row.status !== "unsupported" : row.status === "static") return;
    // A dispatcher in a program that contains the built-in undici is sent
    // through (fetch-dispatcher.ts); one that cannot be that package's is
    // refused here, the others where the call runs.
    if (!lowerer.dynamic && row.member === "dispatcher" && programHasUndiciPackage(lowerer)) {
      if (value !== null && definitelyNoUndiciDispatcher(lowerer, value)) {
        lowerer.noLowering(
          "RequestInit option 'dispatcher' holding an object that is no dispatcher of the undici package",
          blame,
          "fetch sends a request through an Agent, Pool, Client or ProxyAgent of the undici package, or an instance of a class that extends its Dispatcher; an object that implements dispatch() itself has no lowering",
          memberSym(),
        );
      }
      return;
    }
    const sym = memberSym();
    lowerer.noLowering(
      `RequestInit option '${row.member}'${lowerer.dynamic ? "" : " in a static build"}`,
      blame,
      row.reason ??
        "the native static RequestInit surface is method, headers, body, duplex, redirect, signal, cache, and credentials (priority is ignored, as Node ignores it)",
      sym,
    );
  };

  // Object spread is last-write-wins. Walk from the end and trace only the
  // effective contributor for each dictionary member; a definite later
  // `cache: undefined`, for example, suppresses an earlier unsupported
  // cache value just as WebIDL observes at runtime.
  for (let index = init.properties.nodes.length - 1; index >= 0; index--) {
    const prop = init.properties.nodes[index]!;
    if (ts.isSpreadAssignment(prop)) {
      for (const row of rows) {
        if (shadowed.has(row.member)) continue;
        const defines = visitRequestInitConstSelectedValues(
          lowerer,
          prop.expression,
          { kind: "property", key: row.member },
          new Set(seen),
          (value) => fence(row, value, value),
        );
        if (defines) shadowed.add(row.member);
      }
      continue;
    }
    const key = requestInitLiteralKey(lowerer, prop);
    if (key === null || shadowed.has(key)) continue;
    shadowed.add(key);
    const row = rows.find((entry) => entry.member === key);
    if (!row) continue;
    const value = ts.isPropertyAssignment(prop)
      ? prop.initializer
      : ts.isShorthandPropertyAssignment(prop) && ts.isIdentifier(prop.name)
        ? prop.name
        : null;
    fence(row, value, prop);
  }
}

/** Fence statically knowable RequestInit gaps through the ordinary value
 * plumbing, not only when the fetch argument's AST is itself an object
 * literal. Const aliases and object spreads preserve the same dictionary
 * members, so follow their initializers until the profile can make the
 * decision. Runtime-computed values keep both fetch runtimes' defensive
 * validation because there is no source member to diagnose. */
function fenceRequestInitValueInner(
  lowerer: Lowerer,
  value: ts.Expression,
  seen: Set<ts.Symbol>,
): void {
  const expr = withoutParenthesesTypeWrappers(value);
  if (ts.isObjectLiteralExpression(expr)) {
    fenceRequestInitObject(lowerer, expr, seen);
    return;
  }
  if (ts.isConditionalExpression(expr)) {
    const selected = requestInitStaticBoolean(lowerer, expr.condition);
    if (selected !== null) {
      fenceRequestInitValueInner(lowerer, selected ? expr.whenTrue : expr.whenFalse, seen);
    } else {
      fenceRequestInitValueInner(lowerer, expr.whenTrue, seen);
      fenceRequestInitValueInner(lowerer, expr.whenFalse, seen);
    }
    return;
  }
  if (ts.isPropertyAccessExpression(expr) || ts.isElementAccessExpression(expr)) {
    fenceRequestInitProperty(lowerer, expr, seen);
    return;
  }
  if (!ts.isIdentifier(expr)) return;
  // Import bindings point at an ImportSpecifier declaration, not the
  // exported const whose initializer carries the dictionary members.
  // Chase the value alias so local and cross-module const plumbing share
  // the same source-profile fence.
  const symbol = lowerer.resolveValueSymbol(expr);
  if (!symbol || seen.has(symbol)) return;
  if (requestInitPropMutatedSymbols(lowerer).has(symbol)) return;
  seen.add(symbol);
  for (const declaration of symbol.declarations) {
    if (ts.isBindingElement(declaration)) {
      const source = requestInitConstBindingSource(lowerer, declaration);
      if (source !== null) {
        visitRequestInitConstBindingValues(
          lowerer,
          source.initializer,
          source.selectors,
          new Set(seen),
          (bindingValue) => fenceRequestInitValueInner(lowerer, bindingValue, new Set(seen)),
        );
      }
      continue;
    }
    if (
      !ts.isVariableDeclaration(declaration) ||
      declaration.initializer === undefined ||
      !ts.isVariableDeclarationList(declaration.parent) ||
      (declaration.parent.flags & ts.NodeFlags.Const) === 0
    ) {
      continue;
    }
    fenceRequestInitValueInner(lowerer, declaration.initializer, seen);
  }
}

function fenceRequestInitValue(lowerer: Lowerer, value: ts.Expression): void {
  // The browser target's fetch is the page's own: every RequestInit member
  // the DOM types admit (cache, credentials, mode, ...) is the browser's to
  // honour. The inventory below is Node's (undici) surface.
  if (browserTarget() && lowerer.dynamic) return;
  fenceRequestInitValueInner(lowerer, value, new Set());
}

/** The RequestInit members the typed literal lowering carries at their
 * declared types. Other members keep the checked-dynamic literal path (and
 * its fences). */
const REQUEST_INIT_STRING_FIELDS: ReadonlySet<string> = new Set([
  "method",
  "redirect",
  "cache",
  "credentials",
  "duplex",
]);
const REQUEST_INIT_DYN_FIELDS: ReadonlySet<string> = new Set(["body", "signal"]);
const REQUEST_INIT_MEMBERS: ReadonlySet<string> = new Set([
  ...REQUEST_INIT_STRING_FIELDS,
  ...REQUEST_INIT_DYN_FIELDS,
  "headers",
]);

/** A static object/array HeadersInit literal: build the native Headers the
 * constructor would build, appending the literal's pairs through the
 * handle's own conversion, without a checked-dynamic object. Null when the
 * literal is not the plain record/array of string pairs the lowering
 * carries. */
export function lowerStaticHeadersInit(
  lowerer: Lowerer,
  literal: ts.ObjectLiteralExpression | ts.ArrayLiteralExpression,
): IrExpr | null {
  const pairs: { name: IrExpr; value: IrExpr }[] = [];
  const loc = locOf(literal);
  const box = (value: IrExpr): IrExpr => lowerer.coerceInto(literal, value, DYN);
  if (ts.isObjectLiteralExpression(literal)) {
    const seen = new Set<string>();
    for (const property of literal.properties.nodes) {
      if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property))
        return null;
      const key = requestInitLiteralKey(lowerer, property);
      if (key === null || seen.has(key)) return null;
      seen.add(key);
      const valueNode = (
        ts.isPropertyAssignment(property) ? property.initializer : property.name
      ) as ts.Expression;
      if (lowerer.irTypeOf(valueNode).kind !== "string") return null;
      pairs.push({
        name: box({ kind: "strLit", value: key, type: STRING, loc }),
        value: lowerer.lowerExprExpecting(valueNode, DYN),
      });
    }
  } else {
    for (const element of literal.elements.nodes) {
      if (!ts.isArrayLiteralExpression(element) || element.elements.nodes.length !== 2) return null;
      const nameNode = element.elements.nodes[0];
      const valueNode = element.elements.nodes[1];
      if (nameNode === undefined || valueNode === undefined) return null;
      if (ts.isOmittedExpression(nameNode) || ts.isOmittedExpression(valueNode)) return null;
      if (
        lowerer.irTypeOf(nameNode).kind !== "string" ||
        lowerer.irTypeOf(valueNode).kind !== "string"
      ) {
        return null;
      }
      pairs.push({
        name: lowerer.lowerExprExpecting(nameNode, DYN),
        value: lowerer.lowerExprExpecting(valueNode, DYN),
      });
    }
  }
  const builder = lowerer.declareHiddenLocal("%headersInit", DYN);
  const builderRef = varRef(builder.id, DYN, loc);
  const stmts: IrStmt[] = [
    {
      kind: "varDecl",
      localId: builder.id,
      init: { kind: "libCall", fn: "fetch.headersBuilderNew", args: [], type: DYN, loc },
      loc,
    },
    ...pairs.map((pair): IrStmt => ({
      kind: "exprStmt",
      expr: {
        kind: "libCall",
        fn: "fetch.headersBuilderAdd",
        args: [builderRef, pair.name, pair.value],
        type: VOID,
        loc,
      },
      loc,
    })),
  ];
  return { kind: "seqExpr", stmts, result: builderRef, type: DYN, loc };
}

/** Whether `lowerStaticHeadersInit` can carry this literal, decided WITHOUT
 * lowering any name or value: the whole-literal check lets a failed fast
 * path cost nothing (otherwise earlier fields were lowered before a later
 * unsupported one made the RequestInit fall back, and the dynamic literal
 * then lowered them again). Mirrors that helper's null conditions
 * exactly. */
function staticHeadersInitSupported(
  lowerer: Lowerer,
  literal: ts.ObjectLiteralExpression | ts.ArrayLiteralExpression,
): boolean {
  if (ts.isObjectLiteralExpression(literal)) {
    const seen = new Set<string>();
    for (const property of literal.properties.nodes) {
      if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property))
        return false;
      const key = requestInitLiteralKey(lowerer, property);
      if (key === null || seen.has(key)) return false;
      seen.add(key);
      const valueNode = (
        ts.isPropertyAssignment(property) ? property.initializer : property.name
      ) as ts.Expression;
      if (lowerer.irTypeOf(valueNode).kind !== "string") return false;
    }
    return true;
  }
  for (const element of literal.elements.nodes) {
    if (!ts.isArrayLiteralExpression(element) || element.elements.nodes.length !== 2) return false;
    const nameNode = element.elements.nodes[0];
    const valueNode = element.elements.nodes[1];
    if (nameNode === undefined || valueNode === undefined) return false;
    if (ts.isOmittedExpression(nameNode) || ts.isOmittedExpression(valueNode)) return false;
    if (
      lowerer.irTypeOf(nameNode).kind !== "string" ||
      lowerer.irTypeOf(valueNode).kind !== "string"
    ) {
      return false;
    }
  }
  return true;
}

/** A static RequestInit literal: the fields it names evaluate in source
 * order into hidden locals, then a typed native entry builds the same
 * dictionary the checked-dynamic literal would, so the fetch/Request call
 * stays in the static tier. Null when the literal is not the plain
 * supported subset (a spread, accessor, duplicate key, unsupported member,
 * or a value outside its declared type). */
export function lowerStaticRequestInit(
  lowerer: Lowerer,
  literal: ts.ObjectLiteralExpression,
): IrExpr | null {
  const loc = locOf(literal);
  const seen = new Set<string>();
  for (const property of literal.properties.nodes) {
    if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) {
      return null;
    }
    const key = requestInitLiteralKey(lowerer, property);
    if (key === null || !REQUEST_INIT_MEMBERS.has(key) || seen.has(key)) return null;
    seen.add(key);
  }
  // Validate every field's lowering eligibility before lowering ANY value.
  // A later unsupported field (`cache: undefined`, a non-string method, an
  // uncarried headers literal) makes the caller lower this literal through
  // the checked-dynamic path; lowering the earlier fields first only to
  // discard them charged nested constructor expressions twice per level.
  for (const property of literal.properties.nodes) {
    const key = requestInitLiteralKey(lowerer, property)!;
    const valueNode = (
      ts.isPropertyAssignment(property) ? property.initializer : property.name
    ) as ts.Expression;
    if (REQUEST_INIT_STRING_FIELDS.has(key)) {
      if (lowerer.irTypeOf(valueNode).kind !== "string") return null;
    } else if (key === "headers") {
      if (ts.isObjectLiteralExpression(valueNode) || ts.isArrayLiteralExpression(valueNode)) {
        if (!staticHeadersInitSupported(lowerer, valueNode)) return null;
      } else if (lowerer.irTypeOf(valueNode).kind !== "dyn") {
        return null;
      }
    }
  }
  const stmts: IrStmt[] = [];
  const values = new Map<string, IrExpr>();
  for (const property of literal.properties.nodes) {
    const key = requestInitLiteralKey(lowerer, property)!;
    const valueNode = (
      ts.isPropertyAssignment(property) ? property.initializer : property.name
    ) as ts.Expression;
    let value: IrExpr | null;
    if (REQUEST_INIT_STRING_FIELDS.has(key)) {
      value = lowerer.lowerExprExpecting(valueNode, STRING);
    } else if (key === "headers") {
      value =
        ts.isObjectLiteralExpression(valueNode) || ts.isArrayLiteralExpression(valueNode)
          ? lowerStaticHeadersInit(lowerer, valueNode)
          : lowerer.lowerExprExpecting(valueNode, DYN);
      if (value === null) return null;
    } else {
      value = lowerer.lowerExprExpecting(valueNode, DYN);
    }
    const local = lowerer.declareHiddenLocal(`%requestInit.${key}`, value.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
    values.set(key, varRef(local.id, value.type, loc));
  }
  const field = (key: string): IrExpr[] =>
    REQUEST_INIT_STRING_FIELDS.has(key)
      ? [boolLit(values.has(key), loc), values.get(key) ?? strLit("", loc)]
      : [boolLit(values.has(key), loc), values.get(key) ?? dynUndefinedExpr(loc)];
  return {
    kind: "seqExpr",
    stmts,
    result: {
      kind: "libCall",
      fn: "fetch.requestInit",
      args: [
        ...field("method"),
        ...field("headers"),
        ...field("body"),
        ...field("signal"),
        ...field("redirect"),
        ...field("cache"),
        ...field("credentials"),
        ...field("duplex"),
      ],
      type: DYN,
      loc,
    },
    type: DYN,
    loc,
  };
}

/** USER-code `fetch(url)` / `fetch(url, init)` — the ambient global
 * (provenance, not the name: a user's own `fetch` never matches).
 *
 * The static tier owns URL requests directly: scr_fetch_static runs
 * over the native net/http/tls stack, consumes a checked-dynamic
 * RequestInit object, and returns a promise of an opaque native
 * Response handle. AbortSignal and readable Web Streams are native
 * checked-dynamic handles too, so cancellation and streaming bodies
 * stay engine-free.
 *
 * Under --dynamic (the browser target's page included) the engine's own
 * fetch executes: the url marshals in (strings; template results), an init
 * OBJECT LITERAL builds natively in the island through the existing
 * 'any'-contextual literal path (RequestInit maps to jsval, so field values
 * marshal individually and an AbortSignal handle passes straight through),
 * and the engine's promise bridges to a static `promise of jsval`
 * (jsBridgePromise) — `await fetch(...)` parks the fiber like any await and
 * resumes with the Response HANDLE. Member reads/calls on the handle are
 * engine ops; typed extraction happens at the user's narrowing sites
 * through the validated-exit machinery. Null for anything that isn't THE
 * ambient fetch, so lowerCall keeps trying. */
export function lowerFetchCall(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  // `fetch(…)`, and the same function named through the global object
  // (`globalThis.fetch(…)`). The spelling decides first: most calls are
  // neither.
  const spelled = ts.isIdentifier(call.expression)
    ? call.expression.text
    : ts.isPropertyAccessExpression(call.expression)
      ? call.expression.name.text
      : null;
  if (spelled !== "fetch" || call.questionDotToken) return null;
  const callee = builtinCalleeName(lowerer, call);
  if (callee === null) return null;
  const symbol = lowerer.resolveValueSymbol(callee);
  if (!symbol || !lowerer.isStdlibSymbol(symbol)) return null;
  if (call.arguments.nodes.length < 1) return null;
  refuseWrittenBuiltin(lowerer, call, callee);
  const loc = locOf(call);
  const initNode = call.arguments.nodes[1];
  if (initNode !== undefined) fenceRequestInitValue(lowerer, initNode);
  if (!lowerer.dynamic) {
    const inputNode = call.arguments.nodes[0]!;
    const input = lowerer.lowerExpr(inputNode);
    let init: IrExpr;
    if (initNode === undefined) {
      init = dynUndefinedExpr(loc);
    } else if (ts.isObjectLiteralExpression(initNode)) {
      init = lowerStaticRequestInit(lowerer, initNode) ?? lowerDynObjectLiteral(lowerer, initNode);
    } else {
      init = lowerer.lowerExprExpecting(initNode, DYN);
    }

    // Calling a WebIDL operation has two distinct phases: JavaScript
    // first evaluates every argument expression, then the callee converts
    // those values. In particular, evaluating RequestInit may mutate a
    // URL object passed as input; its href must not be snapshotted until
    // all argument expressions (including ignored surplus ones) ran.
    const inputLocal = lowerer.declareHiddenLocal("%fetchInput", input.type);
    const initLocal = lowerer.declareHiddenLocal("%fetchInit", init.type);
    const inputRef: IrExpr = {
      kind: "varRef",
      localId: inputLocal.id,
      type: input.type,
      loc: locOf(inputNode),
    };
    const initRef: IrExpr = {
      kind: "varRef",
      localId: initLocal.id,
      type: init.type,
      loc,
    };
    const stmts: IrStmt[] = [
      { kind: "varDecl", localId: inputLocal.id, init: input, loc },
      { kind: "varDecl", localId: initLocal.id, init, loc },
    ];
    for (const argument of call.arguments.nodes.slice(2)) {
      if (ts.isSpreadElement(argument)) {
        lowerer.noLowering(
          "spread surplus arguments on static fetch()",
          argument,
          "pass surplus arguments without spread syntax",
        );
      }
      const discarded = ts.isVoidExpression(argument)
        ? lowerer.lowerExpr(argument.expression)
        : lowerer.lowerExpr(argument);
      stmts.push({ kind: "exprStmt", expr: discarded, loc: discarded.loc });
    }
    // A union input holding a URL arm (`string | URL`) converts through the
    // checked-dynamic input path, which reads the URL's href at the call
    // like the bare-URL arm below; narrowing it to a string would throw on
    // the URL arm.
    const unionWithUrl =
      input.type.kind === "union" &&
      (lowerer.unions.get(input.type.unionId)?.arms.some((arm) => arm.kind === "url") ?? false) &&
      lowerer.dynConvertible(input.type);
    const dynInput: IrExpr | null =
      input.type.kind === "dyn"
        ? inputRef
        : unionWithUrl
          ? { kind: "dynFrom", value: inputRef, type: DYN, loc: locOf(inputNode) }
          : null;
    const url: IrExpr =
      input.type.kind === "url"
        ? {
            kind: "libCall",
            fn: "url.href",
            args: [inputRef],
            type: STRING,
            loc: locOf(inputNode),
          }
        : dynInput !== null
          ? dynInput
          : lowerer.coerceInto(inputNode, inputRef, STRING);
    const answer: IrExpr = {
      kind: "libCall",
      fn: dynInput !== null ? "fetch.input" : "fetch.start",
      args: [url, initRef],
      type: { kind: "promise", inner: DYN },
      loc,
    };
    // An init that carries a dispatcher of the built-in undici goes to
    // that package's fetch (fetch-dispatcher.ts).
    const routed = fetchThroughDispatcher(lowerer, initNode, dynInput ?? url, initRef, answer, loc);
    return { kind: "seqExpr", stmts, result: routed, type: answer.type, loc };
  }
  const fetchFn: IrExpr = { kind: "jsOp", op: "globalGet", name: "fetch", args: [], type: JSVAL, loc };
  // Init OBJECT LITERALS build natively in the island (the general
  // 'any'-contextual literal path can't claim them: the optional param's
  // contextual type is `RequestInit | undefined`, a union) — field
  // values marshal individually, so an AbortSignal HANDLE passes
  // through and dashed header keys ("content-type") are plain engine
  // property names. Non-literal inits marshal as a whole (JSON-safe
  // records; a signal field inside one fences with the boundary rule).
  const args = call.arguments.nodes.map((a) =>
    ts.isObjectLiteralExpression(a)
      ? lowerIslandObjectLiteral(lowerer, a)
      : lowerer.jsvalIn(lowerer.lowerExpr(a), a),
  );
  const raw: IrExpr = { kind: "jsOp", op: "callFn", args: [fetchFn, ...args], type: JSVAL, loc };
  return { kind: "jsBridgePromise", value: raw, type: { kind: "promise", inner: JSVAL }, loc };
}

/** The Response body reads the compiler lowers to a native body read of
 * the handle (lowerStaticResponseCall). */
const RESPONSE_BODY_MEMBERS: ReadonlySet<string> = new Set([
  "json",
  "text",
  "bytes",
  "arrayBuffer",
  "blob",
]);

/** Static Response.json(): consume the native Response's readable body
 * stream and parse its UTF-8 payload into the ordinary checked-dynamic
 * JSON tree. Syntax and stream failures reject at await like the web API. */
export function lowerStaticResponseCall(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (
    lowerer.dynamic ||
    call.questionDotToken ||
    (!ts.isPropertyAccessExpression(call.expression) &&
      !ts.isElementAccessExpression(call.expression))
  ) {
    return null;
  }
  const access = call.expression;
  const member = staticResponseMemberName(lowerer, access);
  if (
    access.questionDotToken ||
    member === null ||
    (!RESPONSE_BODY_MEMBERS.has(member) && member !== "clone") ||
    call.arguments.nodes.length !== 0
  ) {
    return null;
  }
  // A program that can add the member to a fetch handle answers the own
  // property at the call, as Node does: the native body read would answer
  // the prototype method instead, so the call keeps the checked-dynamic
  // dispatch whose table lookup comes first.
  if (fetchMemberMayBeOwn(lowerer, member)) return null;
  const recvType = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(access.expression));
  const sym = recvType.getAliasSymbol() ?? recvType.getSymbol();
  if (!sym || ts.symbolName(sym) !== "Response" || !lowerer.isStdlibSymbol(sym)) return null;
  const recv = lowerer.lowerExpr(access.expression);
  if (recv.type.kind !== "dyn") return null;
  return lowerStaticFixedFetchMethodCall(lowerer, call, access, member, recv, [], (receiver) =>
    member === "clone"
      ? {
          kind: "libCall",
          fn: "fetch.responseClone",
          args: [receiver],
          type: DYN,
          loc: locOf(call),
        }
      : member === "text" || member === "bytes"
        ? {
            kind: "libCall",
            fn: member === "text" ? "fetch.responseText" : "fetch.responseBytes",
            args: [receiver],
            type: {
              kind: "promise",
              inner: member === "text" ? STRING : BYTES_U8,
            },
            loc: locOf(call),
          }
        : {
            kind: "libCall",
            fn:
              member === "arrayBuffer"
                ? "fetch.responseArrayBuffer"
                : member === "blob"
                  ? "fetch.responseBlob"
                  : "fetch.responseJson",
            args: [receiver],
            type: { kind: "promise", inner: DYN },
            loc: locOf(call),
          },
  );
}

type StaticResponseAccess = ts.PropertyAccessExpression | ts.ElementAccessExpression;

/** The typed accessor each Response property read lowers to. The value's
 * static type is the one the interface declares, so the runtime entry
 * answers it unboxed. */
const RESPONSE_READ_ACCESSORS: ReadonlyMap<string, { fn: string; type: IrType }> = new Map([
  ["status", { fn: "fetch.responseStatus", type: F64 }],
  ["ok", { fn: "fetch.responseOk", type: BOOL }],
  ["statusText", { fn: "fetch.responseStatusText", type: STRING }],
  ["url", { fn: "fetch.responseUrl", type: STRING }],
  ["redirected", { fn: "fetch.responseRedirected", type: BOOL }],
  ["type", { fn: "fetch.responseType", type: STRING }],
  ["bodyUsed", { fn: "fetch.responseBodyUsed", type: BOOL }],
  ["headers", { fn: "fetch.responseHeaders", type: DYN }],
  ["body", { fn: "fetch.responseBody", type: DYN }],
]);

/** A Response prototype property read on a typed Response: read it through
 * the native handle's typed accessor, so the read stays in the static tier
 * instead of lowering to the class-dispatch helper (dyn.class.property),
 * whose dynamic operation makes the whole function dynamic. A program that
 * can add the property to a handle keeps the fully dynamic path, which
 * reads the own-property table at the call. A bracket read is lowered only
 * for a string-literal key, whose runtime value is the static one. */
export function lowerStaticResponseRead(
  lowerer: Lowerer,
  access: StaticResponseAccess,
): IrExpr | null {
  if (access.questionDotToken) return null;
  if (ts.isElementAccessExpression(access) && !ts.isStringLiteralLike(access.argumentExpression))
    return null;
  const member = staticResponseMemberName(lowerer, access);
  if (member === null) return null;
  const accessor = RESPONSE_READ_ACCESSORS.get(member);
  if (accessor === undefined) return null;
  if (fetchMemberMayBeOwn(lowerer, member)) return null;
  const recvType = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(access.expression));
  const sym = recvType.getAliasSymbol() ?? recvType.getSymbol();
  if (!sym || ts.symbolName(sym) !== "Response" || !lowerer.isStdlibSymbol(sym)) return null;
  const recv = lowerer.lowerExpr(access.expression);
  if (recv.type.kind !== "dyn") return null;
  return {
    kind: "libCall",
    fn: accessor.fn,
    args: [recv],
    type: accessor.type,
    loc: locOf(access),
  };
}

/** A `Headers.get/has/forEach` call on a typed Headers: call the handle's
 * own implementation at a fixed method name through a typed native entry,
 * so the call stays in the static tier instead of lowering to dynInvoke.
 * `get` answers `string | null`; the checked-dynamic result converts to the
 * declared union at the boundary. A bracket call is lowered only for a
 * string-literal key. */
export function lowerStaticHeadersCall(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (
    call.questionDotToken ||
    (!ts.isPropertyAccessExpression(call.expression) &&
      !ts.isElementAccessExpression(call.expression))
  ) {
    return null;
  }
  const access = call.expression;
  if (access.questionDotToken) return null;
  if (ts.isElementAccessExpression(access) && !ts.isStringLiteralLike(access.argumentExpression))
    return null;
  const member = staticResponseMemberName(lowerer, access);
  if (member !== "get" && member !== "has" && member !== "forEach") return null;
  const args = call.arguments.nodes;
  if (args.some(ts.isSpreadElement)) return null;
  if ((member === "get" || member === "has") && args.length !== 1) return null;
  if (member === "forEach" && (args.length < 1 || args.length > 2)) return null;
  if (fetchMemberMayBeOwn(lowerer, member)) return null;
  const recvType = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(access.expression));
  const sym = recvType.getAliasSymbol() ?? recvType.getSymbol();
  if (!sym || ts.symbolName(sym) !== "Headers" || !lowerer.isStdlibSymbol(sym)) return null;
  const recv = lowerer.lowerExpr(access.expression);
  if (recv.type.kind !== "dyn") return null;
  const loc = locOf(call);
  if (member === "get") {
    const raw: IrExpr = {
      kind: "libCall",
      fn: "fetch.headersGet",
      args: [recv, lowerer.lowerExprExpecting(args[0]!, DYN)],
      type: DYN,
      loc,
    };
    return lowerer.coerceInto(call, raw, lowerer.irTypeOf(call));
  }
  if (member === "has") {
    return {
      kind: "libCall",
      fn: "fetch.headersHas",
      args: [recv, lowerer.lowerExprExpecting(args[0]!, DYN)],
      type: BOOL,
      loc,
    };
  }
  const callback = lowerer.lowerExprExpecting(args[0]!, DYN);
  const thisArg =
    args[1] === undefined ? dynUndefinedExpr(loc) : lowerer.lowerExprExpecting(args[1], DYN);
  return {
    kind: "libCall",
    fn: "fetch.headersForEach",
    args: [recv, callback, thisArg],
    type: VOID,
    loc,
  };
}

function staticResponseMemberName(lowerer: Lowerer, access: StaticResponseAccess): string | null {
  if (ts.isPropertyAccessExpression(access)) return access.name.text;
  const members = fetchElementMemberNames(lowerer, access.argumentExpression);
  return members?.length === 1 ? members[0]! : null;
}

/** A singleton computed member is still an evaluated JavaScript expression.
 * The specialized static bridges know the only permitted method name, but
 * must preserve receiver -> key -> arguments order and reject a lying cast
 * whose runtime key is not that name. */
function lowerStaticFixedFetchMethodCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: StaticResponseAccess,
  member: string,
  receiver: IrExpr,
  argumentValues: readonly IrExpr[],
  invoke: (receiver: IrExpr, args: IrExpr[]) => IrExpr,
): IrExpr {
  if (ts.isPropertyAccessExpression(access)) {
    return invoke(receiver, [...argumentValues]);
  }
  const loc = locOf(call);
  const key = lowerer.lowerExprExpecting(access.argumentExpression, STRING);
  const receiverLocal = lowerer.declareHiddenLocal("%fetchReceiver", receiver.type);
  const keyLocal = lowerer.declareHiddenLocal("%fetchMember", STRING);
  const argumentLocals = argumentValues.map((argument) =>
    lowerer.declareHiddenLocal("%fetchMethodArg", argument.type),
  );
  const receiverRef: IrExpr = {
    kind: "varRef",
    localId: receiverLocal.id,
    type: receiverLocal.type,
    loc,
  };
  const keyRef: IrExpr = {
    kind: "varRef",
    localId: keyLocal.id,
    type: STRING,
    loc,
  };
  const argumentRefs = argumentLocals.map<IrExpr>((argument) => ({
    kind: "varRef",
    localId: argument.id,
    type: argument.type,
    loc,
  }));
  const answer = invoke(receiverRef, argumentRefs);
  const throwMismatch = nodeThrowExpr(
    1,
    "",
    `${ts.getTextOfNode(access)} is not a function`,
    answer.type,
    loc,
  );
  const stmts: IrStmt[] = [
    { kind: "varDecl", localId: receiverLocal.id, init: receiver, loc },
    { kind: "varDecl", localId: keyLocal.id, init: key, loc },
    // A computed call resolves the property before evaluating arguments.
    // Native Web handles dispatch methods by name rather than storing
    // callable properties, so perform the keyed read for its ordering and
    // nullish-receiver check, then use the fixed native invocation below.
    {
      kind: "exprStmt",
      expr: {
        kind: "dynKeyGet",
        value: receiverRef,
        key: keyRef,
        type: DYN,
        loc,
      },
      loc,
    },
    ...argumentValues.map((argument, index): IrStmt => ({
      kind: "varDecl",
      localId: argumentLocals[index]!.id,
      init: argument,
      loc: argument.loc,
    })),
  ];
  // A void call (`controller["abort"]()`) cannot be a ternary arm. Its
  // result is discarded, so the key check throws before the call as a
  // statement instead.
  if (answer.type.kind === "void") {
    stmts.push({
      kind: "if",
      cond: {
        kind: "strEq",
        negated: true,
        left: keyRef,
        right: { kind: "strLit", value: member, type: STRING, loc },
        type: BOOL,
        loc,
      },
      then: [{ kind: "exprStmt", expr: throwMismatch, loc }],
      else_: null,
      loc,
    });
    return { kind: "seqExpr", stmts, result: answer, type: answer.type, loc };
  }
  return {
    kind: "seqExpr",
    stmts,
    result: {
      kind: "ternary",
      cond: {
        kind: "strEq",
        negated: false,
        left: keyRef,
        right: { kind: "strLit", value: member, type: STRING, loc },
        type: BOOL,
        loc,
      },
      then: answer,
      else_: throwMismatch,
      type: answer.type,
      loc,
    },
    type: answer.type,
    loc,
  };
}

function fetchElementMemberNames(lowerer: Lowerer, keyExpr: ts.Expression): string[] | null {
  if (
    ts.isPropertyAccessExpression(keyExpr) &&
    lowerer.isStdlibGlobal(keyExpr.expression, "Symbol") &&
    (keyExpr.name.text === "iterator" ||
      keyExpr.name.text === "asyncIterator" ||
      keyExpr.name.text === "toStringTag")
  ) {
    return [`[Symbol.${keyExpr.name.text}]`];
  }
  const key = lowerer.typeOf(keyExpr);
  if (key.isStringLiteralType()) return [key.value];
  if (!key.isUnionType()) return null;
  const members: string[] = [];
  for (const arm of ts.constituentTypes(key)) {
    if (!arm.isStringLiteralType()) return null;
    if (!members.includes(arm.value)) members.push(arm.value);
  }
  return members;
}

function fetchAccessMemberNames(lowerer: Lowerer, access: StaticResponseAccess): string[] | null {
  return ts.isPropertyAccessExpression(access)
    ? [access.name.text]
    : fetchElementMemberNames(lowerer, access.argumentExpression);
}

function fetchInventoryStatus(
  owner: string,
  member: string,
  placement: "static" | "prototype" | "prototype-symbol",
): "static" | "dynamic-only" | "unsupported" | "out-of-scope" | null {
  return (
    node24FetchCompatProfile().inventory.entries.find(
      (entry) => entry.owner === owner && entry.member === member && entry.placement === placement,
    )?.status ?? null
  );
}

function fetchInventoryReason(
  owner: string,
  member: string,
  placement: "static" | "prototype" | "prototype-symbol",
): string | undefined {
  return node24FetchCompatProfile().inventory.entries.find(
    (entry) => entry.owner === owner && entry.member === member && entry.placement === placement,
  )?.reason;
}

/** Constructor-object operations are distinct from Response instance
 * methods. The inventory marks the former unsupported in both tiers; fence
 * them explicitly so the generic call fallback cannot report SC1090 for
 * Response.json while the other statics report SC2020. */
export function fenceUnsupportedFetchConstructorMember(
  lowerer: Lowerer,
  access: StaticResponseAccess,
): IrExpr | null {
  if (!lowerer.isStdlibGlobal(access.expression, "Response")) return null;
  const members = fetchAccessMemberNames(lowerer, access);
  if (members === null) return null;
  const member = members.find(
    (candidate) => fetchInventoryStatus("Response", candidate, "static") === "unsupported",
  );
  if (member === undefined) return null;
  lowerer.noLowering(
    `Response.${member}`,
    access,
    "Response static constructor-object operations have no compiler lowering in either tier",
  );
}

function hasLiveWebMutableArm(lowerer: Lowerer, type: IrType): boolean {
  if (type.kind === "record" || type.kind === "array" || type.kind === "bytes") {
    return true;
  }
  if (type.kind !== "union") return false;
  return (
    lowerer.unions.get(type.unionId)?.arms.some((arm) => hasLiveWebMutableArm(lowerer, arm)) ??
    false
  );
}

/** Box mutable data for Web API slots that expose the exact JavaScript
 * value again. Ordinary dynFrom remains the documented copy boundary;
 * this capsule is deliberately limited to records/arrays/bytes (including
 * those selected at runtime from a union) that the live materializer can
 * snapshot and commit. */
export function lowerLiveWebValue(lowerer: Lowerer, node: ts.Expression, lowered?: IrExpr): IrExpr {
  const value = lowered ?? lowerer.lowerExpr(node);
  if (
    hasLiveWebMutableArm(lowerer, value.type) &&
    canConvertToDyn(
      value.type,
      (id) => lowerer.shapes.get(id),
      (id) => lowerer.unions.get(id),
    )
  ) {
    return {
      kind: "dynFrom",
      value,
      liveRef: true,
      type: DYN,
      loc: value.loc,
    };
  }
  return lowerer.coerceInto(node, value, DYN);
}

function fetchMethodArgumentIsLive(
  owner: string,
  members: readonly string[],
  index: number,
): boolean {
  return (
    (index === 0 &&
      ((owner === "ReadableStreamDefaultController" &&
        members.some((member) => member === "enqueue" || member === "error")) ||
        ((owner === "ReadableStream" || owner === "ReadableStreamDefaultReader") &&
          members.includes("cancel")) ||
        (owner === "AbortController" && members.includes("abort")))) ||
    (index === 1 &&
      owner === "AbortSignal" &&
      members.some((member) => member === "addEventListener" || member === "removeEventListener"))
  );
}

/** Whether the interface's type declares `member` (or the fetch inventory
 * knows it). A name the interface does not declare is an own property the
 * program may have added — Node answers the access with that property, or
 * with undefined when none exists — so the static fence leaves it to the
 * runtime's own-property table rather than refusing it by name. */
function fetchDeclaresMember(
  lowerer: Lowerer,
  recvType: ts.Type,
  owner: string,
  member: string,
): boolean {
  if (member.startsWith("[Symbol.")) return true;
  if (lowerer.checker.getPropertyOfType(recvType, member) !== undefined) return true;
  return fetchInventoryStatus(owner, member, "prototype") !== null;
}

/** The adopted undici Response declaration is wider than the native static
 * handle. Keep the supported fallback slice on checked-dynamic dispatch, but
 * fence every other declared member before the generic dyn keyed-read/call
 * paths can turn a missing handle operation into a runtime TypeError. */
export function fenceStaticResponseMember(
  lowerer: Lowerer,
  access: StaticResponseAccess,
  use: "read" | "call",
): IrExpr | null {
  const recvType = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(access.expression));
  const sym = recvType.getAliasSymbol() ?? recvType.getSymbol();
  if (!sym || ts.symbolName(sym) !== "Response" || !lowerer.isStdlibSymbol(sym)) return null;
  const members = fetchAccessMemberNames(lowerer, access);
  if (members === null) return null;
  const status = (member: string) =>
    fetchInventoryStatus(
      "Response",
      member,
      member.startsWith("[Symbol.") ? "prototype-symbol" : "prototype",
    );
  const declared = (member: string) => fetchDeclaresMember(lowerer, recvType, "Response", member);
  // An island build runs every member the inventory does not call
  // unsupported in the engine.
  if (lowerer.dynamic && members.every((member) => status(member) !== "unsupported")) {
    return null;
  }
  const projected = staticFetchMembers();
  const supported = (member: string) =>
    use === "call"
      ? projected.responseCalls.has(member) ||
        // A body read the program can shadow is dispatched through the
        // handle's own-property table instead (lowerStaticResponseCall).
        (RESPONSE_BODY_MEMBERS.has(member) && fetchMemberMayBeOwn(lowerer, member))
      : projected.responseReads.has(member);
  if (
    !lowerer.dynamic &&
    members.every((candidate) => !declared(candidate) || supported(candidate))
  )
    return null;
  const member = members.find((candidate) =>
    lowerer.dynamic
      ? status(candidate) === "unsupported"
      : declared(candidate) && !supported(candidate),
  )!;
  if (status(member) === "unsupported") {
    lowerer.noLowering(
      `Response.${member}`,
      access,
      fetchInventoryReason("Response", member, "prototype") ??
        "this Response operation has no compiler lowering in either tier",
      sym,
    );
  }
  lowerer.noLowering(
    `Response.${member} in a static build`,
    access,
    "the native static Response surface is status/ok/statusText/type/url/redirected/headers/body/bodyUsed plus json(), text(), bytes(), and arrayBuffer(), and the static error() and redirect(); use --dynamic for the wider Web API",
    sym,
  );
}

/** Response Headers are native checked-dynamic handles. Keep their exact
 * supported method slice aligned with the compatibility census so newly
 * observed Node members cannot fall through to a runtime missing-method
 * error in an engine-free build. */
export function fenceStaticHeadersMember(
  lowerer: Lowerer,
  access: StaticResponseAccess,
  use: "read" | "call",
): IrExpr | null {
  const recvType = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(access.expression));
  const sym = recvType.getAliasSymbol() ?? recvType.getSymbol();
  if (!sym || ts.symbolName(sym) !== "Headers" || !lowerer.isStdlibSymbol(sym)) return null;
  const members = fetchAccessMemberNames(lowerer, access);
  if (members === null) return null;
  const status = (member: string) =>
    fetchInventoryStatus(
      "Headers",
      member,
      member.startsWith("[Symbol.") ? "prototype-symbol" : "prototype",
    );

  // An island build runs every member the inventory does not call
  // unsupported in the engine.
  if (lowerer.dynamic && members.every((member) => status(member) !== "unsupported")) {
    return null;
  }
  const headersCalls = staticFetchMembers().headersCalls;
  // A symbol-keyed member the profile calls static is called like the named
  // ones (`headers[Symbol.iterator]()`).
  const callable = (member: string): boolean =>
    headersCalls.has(member) || (member.startsWith("[Symbol.") && status(member) === "static");
  const declared = (member: string) => fetchDeclaresMember(lowerer, recvType, "Headers", member);
  const member = members.find((candidate) =>
    lowerer.dynamic
      ? status(candidate) === "unsupported"
      : declared(candidate) && (use !== "call" || !callable(candidate)),
  );
  if (member === undefined) return null;
  if (status(member) === "unsupported") {
    lowerer.noLowering(
      `Headers.${member}`,
      access,
      "symbol-keyed Headers iteration has no compiler lowering in either tier; call entries() with --dynamic instead",
      sym,
    );
  }
  lowerer.noLowering(
    `Headers.${member} in a static build`,
    access,
    "the native static Headers surface is append/delete/get/getSetCookie/has/set/forEach, keys()/values()/entries() and iteration, each as a call; a method read as a value is unsupported",
    sym,
  );
}

/** The native AbortController handle dispatches `abort()` directly and
 * exposes `.signal` as data, but it has no first-class function value for
 * the prototype method. Fence method extraction before the checked-dynamic
 * keyed-read fallback can answer `undefined` without a diagnostic. */
export function fenceStaticAbortControllerMemberRead(
  lowerer: Lowerer,
  access: StaticResponseAccess,
): IrExpr | null {
  if (lowerer.dynamic) return null;
  const symbol = isStdlibFetchInterface(lowerer, access.expression, "AbortController");
  if (!symbol) return null;
  const members = fetchAccessMemberNames(lowerer, access);
  if (members === null || !members.includes("abort")) return null;
  lowerer.noLowering(
    "AbortController.abort through method extraction in a static build",
    access,
    "call controller.abort(...) directly; the native AbortController handle does not expose abort as a first-class function value",
    symbol,
  );
}

/** JavaScript sources read web stream values through their handles'
 * checked-dynamic surfaces (scr_webstreams.c), not the static lowerings. */
function inJavaScript(node: ts.Node): boolean {
  return isJsSourceFile(ts.getSourceFileOfNode(node));
}

function isStdlibFetchInterface(lowerer: Lowerer, node: ts.Node, owner: string): ts.Symbol | null {
  const type = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(node));
  for (const symbol of [type.getSymbol(), type.getAliasSymbol()]) {
    // NodeJS.ReadableStream shares the WHATWG interface's name.
    if (
      symbol !== undefined &&
      ts.symbolName(symbol) === owner &&
      lowerer.isStdlibSymbol(symbol) &&
      !symbol.declarations.some(
        (d) => ts.isInterfaceDeclaration(d) && isDeclaredInAmbientNamespace(d, "NodeJS"),
      )
    )
      return symbol;
  }
  return null;
}

/** The statically represented element channel of a native Web
 * ReadableStream. The stream itself remains an opaque checked-dynamic
 * handle, but its generic argument is the contract reader.read() exits
 * through. Null means this is not the standard-library ReadableStream or
 * its element cannot be represented statically. */
export function staticReadableStreamElementType(
  lowerer: Lowerer,
  node: ts.Expression,
): IrType | null {
  if (lowerer.dynamic || !isStdlibFetchInterface(lowerer, node, "ReadableStream")) {
    return null;
  }
  const type = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(node));
  const [element] = lowerer.checker.getTypeArguments(type as ts.TypeReference);
  return element ? lowerer.mapTypeOf(element) : DYN;
}

function fetchObjectBindingMemberName(lowerer: Lowerer, element: ts.BindingElement): string | null {
  const name =
    element.propertyName ??
    (element.name !== undefined && ts.isIdentifier(element.name) ? element.name : undefined);
  if (name === undefined) return null;
  if (ts.isIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name)) return name.text;
  if (ts.isNumericLiteral(name)) return String(Number(name.text));
  if (ts.isComputedPropertyName(name)) {
    const members = fetchElementMemberNames(lowerer, name.expression);
    return members?.length === 1 ? members[0]! : null;
  }
  return null;
}

function fetchObjectAssignmentMemberName(
  lowerer: Lowerer,
  property: ts.ObjectLiteralElementLike,
): string | null {
  if (ts.isSpreadAssignment(property)) return null;
  const name = property.name;
  if (name === undefined) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  if (ts.isNumericLiteral(name)) return String(Number(name.text));
  if (ts.isComputedPropertyName(name)) {
    const members = fetchElementMemberNames(lowerer, name.expression);
    return members?.length === 1 ? members[0]! : null;
  }
  return null;
}

function fetchInterfaceInventoryOwner(
  lowerer: Lowerer,
  node: ts.Node,
): { owner: string; symbol: ts.Symbol } | null {
  const type = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(node));
  const symbol = [type.getSymbol(), type.getAliasSymbol()].find(
    (candidate) =>
      candidate !== undefined &&
      node24FetchCompatProfile().inventory.interfaces.includes(ts.symbolName(candidate)) &&
      lowerer.isStdlibSymbol(candidate),
  );
  return symbol ? { owner: ts.symbolName(symbol), symbol } : null;
}

function fenceFetchObjectMembers(
  lowerer: Lowerer,
  ownerNode: ts.Node,
  members: readonly { member: string; node: ts.Node }[],
): void {
  const resolved = fetchInterfaceInventoryOwner(lowerer, ownerNode);
  if (!resolved) return;
  const { owner, symbol } = resolved;
  for (const { member, node } of members) {
    const row = node24FetchCompatProfile().inventory.entries.find(
      (entry) =>
        entry.owner === owner &&
        entry.member === member &&
        (entry.placement === "prototype" ||
          entry.placement === "prototype-inherited" ||
          entry.placement === "prototype-symbol"),
    );
    if (!row || row.status === "out-of-scope") continue;
    if (lowerer.dynamic && row.status !== "unsupported") continue;
    // Static data properties retain the ordinary checked-dynamic keyed-read
    // lowering. Only a method extraction loses the receiver that its direct
    // call bridge would preserve; non-static rows keep their inventory fence.
    const operation = node24FetchCompatProfile().operations.find(
      (candidate) => candidate.id === row.id,
    );
    if (!lowerer.dynamic && row.status === "static" && operation?.kind === "property") {
      continue;
    }
    lowerer.noLowering(
      `${owner}.${member}${lowerer.dynamic ? "" : " through object destructuring in a static build"}`,
      node,
      row.reason ??
        "the direct lowered read/call form has a compiler bridge, but extracting this member as a value does not",
      symbol,
    );
  }
}

/** Object binding syntax reads members without constructing property-access
 * nodes, so the ordinary Response/Headers/ReadableStream chokepoints never
 * see it. Attribute those reads to the same inventory rows before generic
 * dyn/jsval destructuring either reports SC1031 or admits an unsupported
 * member in the dynamic tier. */
export function fenceFetchObjectBinding(lowerer: Lowerer, pattern: ts.ObjectBindingPattern): void {
  fenceFetchObjectMembers(
    lowerer,
    pattern,
    pattern.elements.nodes.flatMap((element) => {
      if (element.dotDotDotToken) return [];
      const member = fetchObjectBindingMemberName(lowerer, element);
      return member === null ? [] : [{ member, node: element }];
    }),
  );
}

/** Assignment-position object destructuring is the same member-read form as
 * a binding pattern, but its source type lives on the right-hand expression
 * instead of the target AST. */
export function fenceFetchObjectAssignment(
  lowerer: Lowerer,
  target: ts.ObjectLiteralExpression,
  source: ts.Expression,
): void {
  fenceFetchObjectMembers(
    lowerer,
    source,
    target.properties.nodes.flatMap((property) => {
      const member = fetchObjectAssignmentMemberName(lowerer, property);
      return member === null ? [] : [{ member, node: property }];
    }),
  );
}

/** Iteration syntax invokes Headers[Symbol.iterator] without constructing
 * an element-access node, so the member chokepoint above never sees it.
 * Keep engine-free builds on the same SC2020 profile row for for-of,
 * array spread, and array destructuring. The dynamic tier uses the
 * engine's iterator protocol and is intentionally allowed. */
export function fenceStaticHeadersIteration(lowerer: Lowerer, node: ts.Node): void {
  if (lowerer.dynamic) return;
  // The initializer is the value being iterated. Asking for the binding
  // pattern's synthesized tuple type can panic in TypeScript serialization.
  const source =
    ts.isArrayBindingPattern(node) &&
    ts.isVariableDeclaration(node.parent) &&
    node.parent.initializer
      ? node.parent.initializer
      : node;
  const value = ts.isExpression(source) ? withoutParenthesesTypeWrappers(source) : source;
  const sym = isStdlibFetchInterface(lowerer, value, "Headers");
  if (!sym) return;
  // The profile decides: a static row iterates the handle's live step.
  if (fetchInventoryStatus("Headers", "[Symbol.iterator]", "prototype-symbol") === "static") return;
  lowerer.noLowering(
    "Headers.[Symbol.iterator] in a static build",
    node,
    "Headers iteration requires --dynamic; append/delete/get/getSetCookie/has/set/forEach remain engine-free",
    sym,
  );
}

/** Bracket-spelled calls on a profiled fetch/Web-stream handle. A call such
 * as `headers["get"](name)` is still a method reference in JavaScript: the
 * receiver must remain bound. Lower it before the generic callee-as-value
 * path (which correctly fences bare method extraction), evaluating receiver,
 * key, and arguments once in source order. Finite string-literal unions
 * dispatch through fixed-name calls after the key value is captured. */
export function lowerFetchElementMethodCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  if (
    call.questionDotToken ||
    !ts.isElementAccessExpression(call.expression) ||
    call.expression.questionDotToken ||
    call.arguments.nodes.some((argument) => ts.isSpreadElement(argument))
  ) {
    return null;
  }
  const access = call.expression;
  const resolved = fetchInterfaceInventoryOwner(lowerer, access.expression);
  if (!resolved) return null;
  const members = fetchElementMemberNames(lowerer, access.argumentExpression);
  if (
    members === null ||
    members.length === 0 ||
    members.some((member) => member.startsWith("[Symbol."))
  ) {
    return null;
  }
  const rows = members.map((member) =>
    node24FetchCompatProfile().inventory.entries.find(
      (entry) =>
        entry.owner === resolved.owner &&
        entry.member === member &&
        (entry.placement === "prototype" || entry.placement === "prototype-inherited"),
    ),
  );
  if (
    rows.some(
      (row) =>
        row === undefined ||
        row.status === "out-of-scope" ||
        (lowerer.dynamic ? row.status === "unsupported" : row.status !== "static"),
    )
  ) {
    return null;
  }

  const receiver = lowerer.lowerExpr(access.expression);
  // In the island the handle is an engine value (jsval) and the call runs
  // as an engine method call; the static tier holds a checked-dynamic dyn.
  if (receiver.type.kind !== (lowerer.dynamic ? "jsval" : "dyn")) return null;
  const key = lowerer.lowerExpr(access.argumentExpression);
  if (key.type.kind !== "string") return null;
  const loc = locOf(call);
  const receiverLocal = lowerer.declareHiddenLocal("%fetchReceiver", lowerer.dynamic ? JSVAL : DYN);
  const keyLocal = lowerer.declareHiddenLocal("%fetchMember", STRING);
  const calleeLocal = lowerer.dynamic ? lowerer.declareHiddenLocal("%fetchMethod", JSVAL) : null;
  const argumentValues = call.arguments.nodes.map((argument, index) =>
    lowerer.dynamic
      ? lowerer.jsvalIn(lowerer.lowerExpr(argument), argument)
      : fetchMethodArgumentIsLive(resolved.owner, members, index)
        ? lowerLiveWebValue(lowerer, argument)
        : lowerer.lowerExprExpecting(argument, DYN),
  );
  const argumentLocals = argumentValues.map((argument) =>
    lowerer.declareHiddenLocal("%fetchMethodArg", argument.type),
  );
  const receiverRef: IrExpr = {
    kind: "varRef",
    localId: receiverLocal.id,
    type: receiverLocal.type,
    loc,
  };
  const keyRef: IrExpr = {
    kind: "varRef",
    localId: keyLocal.id,
    type: STRING,
    loc,
  };
  const calleeRef: IrExpr | null =
    calleeLocal === null
      ? null
      : {
          kind: "varRef",
          localId: calleeLocal.id,
          type: JSVAL,
          loc,
        };
  const memberReadStmt: IrStmt =
    calleeLocal === null
      ? {
          kind: "exprStmt",
          expr: {
            kind: "dynKeyGet",
            value: receiverRef,
            key: keyRef,
            type: DYN,
            loc,
          },
          loc,
        }
      : {
          kind: "varDecl",
          localId: calleeLocal.id,
          init: {
            kind: "jsOp",
            op: "getIdx",
            args: [receiverRef, { kind: "jsMarshal", value: keyRef, type: JSVAL, loc }],
            type: JSVAL,
            loc,
          },
          loc,
        };
  const argumentRefs = argumentLocals.map<IrExpr>((argument) => ({
    kind: "varRef",
    localId: argument.id,
    type: argument.type,
    loc,
  }));
  const staticResponsePromise: IrType | null =
    !lowerer.dynamic &&
    resolved.owner === "Response" &&
    call.arguments.nodes.length === 0 &&
    members.every((member) => member === "text" || member === "bytes") &&
    members.every((member) => !fetchMemberMayBeOwn(lowerer, member))
      ? (() => {
          // The checker spells this call as
          // `Promise<string> | Promise<Uint8Array>`, a promise union that
          // intentionally has no IR representation. At an await site its
          // result is the ordinary representable value union; use that
          // contextual type for the bridge's fulfillment adapter.
          const inner = ts.isAwaitExpression(call.parent)
            ? lowerer.mapTypeOf(lowerer.typeOf(call.parent))
            : null;
          return inner ? { kind: "promise", inner } : null;
        })()
      : null;
  const invoke = (member: string): IrExpr =>
    lowerer.dynamic
      ? {
          kind: "jsOp",
          op: "callFnThis",
          args: [calleeRef!, receiverRef, ...argumentRefs],
          type: JSVAL,
          loc,
        }
      : staticResponsePromise !== null
        ? {
            kind: "libCall",
            fn: member === "text" ? "fetch.responseText" : "fetch.responseBytes",
            args: [receiverRef],
            type: staticResponsePromise,
            loc,
          }
        : {
            kind: "dynInvoke",
            recv: receiverRef,
            method: member,
            calleeName: ts.getTextOfNode(access),
            args: argumentRefs,
            type: DYN,
            loc,
          };
  // Literal-string unions share the STRING carrier. A cast can therefore
  // smuggle a different runtime key into this call; validate all arms and
  // throw "is not a function" rather than dispatching every mismatch to the
  // last member.
  const invocationType = staticResponsePromise ?? (lowerer.dynamic ? JSVAL : DYN);
  let result: IrExpr = nodeThrowExpr(
    1,
    "",
    `${ts.getTextOfNode(access)} is not a function`,
    invocationType,
    loc,
  );
  for (let index = members.length - 1; index >= 0; index--) {
    const member = members[index]!;
    result = {
      kind: "ternary",
      cond: {
        kind: "strEq",
        negated: false,
        left: keyRef,
        right: { kind: "strLit", value: member, type: STRING, loc },
        type: BOOL,
        loc,
      },
      then: invoke(member),
      else_: result,
      type: result.type,
      loc,
    };
  }
  const declared = lowerer.dynamic ? pageExitDeclared(lowerer, call) : null;
  if (
    declared &&
    (declared.kind === "f64" || declared.kind === "bool" || declared.kind === "string")
  ) {
    result = { kind: "jsExit", value: result, type: declared, loc };
  }
  return {
    kind: "seqExpr",
    stmts: [
      { kind: "varDecl", localId: receiverLocal.id, init: receiver, loc },
      { kind: "varDecl", localId: keyLocal.id, init: key, loc },
      memberReadStmt,
      ...argumentValues.map((argument, index): IrStmt => ({
        kind: "varDecl",
        localId: argumentLocals[index]!.id,
        init: argument,
        loc: argument.loc,
      })),
    ],
    result,
    type: result.type,
    loc,
  };
}

/** The fallback ambient declaration intentionally exposes only the native
 * stream slice, but @types/node adopts the complete WHATWG ReadableStream
 * interface. Fence that wider surface before its checked-dynamic handle can
 * fall through to a runtime missing-method error. */
export function fenceStaticReadableStreamMember(
  lowerer: Lowerer,
  access: StaticResponseAccess,
  use: "read" | "call",
): IrExpr | null {
  if (inJavaScript(access.expression)) return null;
  const sym = isStdlibFetchInterface(lowerer, access.expression, "ReadableStream");
  if (!sym) return null;
  const members = fetchAccessMemberNames(lowerer, access);
  if (members === null) return null;
  const status = (member: string) =>
    fetchInventoryStatus(
      "ReadableStream",
      member,
      member.startsWith("[Symbol.") ? "prototype-symbol" : "prototype",
    );
  // An island build runs every member the inventory does not call
  // unsupported in the engine.
  if (lowerer.dynamic && members.every((member) => status(member) !== "unsupported")) {
    return null;
  }
  const projected = staticFetchMembers();
  const supported = (member: string) =>
    use === "call"
      ? projected.readableStreamCalls.has(member)
      : projected.readableStreamReads.has(member);
  if (!lowerer.dynamic && members.every(supported)) return null;
  const member = members.find((candidate) =>
    lowerer.dynamic ? status(candidate) === "unsupported" : !supported(candidate),
  )!;
  if (status(member) === "unsupported") {
    lowerer.noLowering(
      `ReadableStream.${member}`,
      access,
      fetchInventoryReason(
        "ReadableStream",
        member,
        member.startsWith("[Symbol.") ? "prototype-symbol" : "prototype",
      ) ?? "this ReadableStream operation has no compiler lowering in either tier",
      sym,
    );
  }
  lowerer.noLowering(
    `ReadableStream.${member} in a static build`,
    access,
    "ReadableStream's locked compiles as a read, and getReader(), cancel(), tee(), pipeTo(), pipeThrough() and values() as direct calls; [Symbol.asyncIterator]() compiles when consumed directly by for await, while explicit symbol access remains unsupported",
    sym,
  );
}

/** Static AbortSignal constructors and ReadableStream.from(). These
 * ambient globals have no first-class constructor-object representation;
 * claim the direct calls by declaration provenance before the general
 * member-call path tries to lower the receiver as a value. */
function staticFirstArgWithSurplusArgs(
  lowerer: Lowerer,
  call: ts.CallExpression,
  first: IrExpr,
): IrExpr {
  const loc = locOf(call);
  if (call.arguments.nodes.length <= 1) return first;
  const firstLocal = lowerer.declareHiddenLocal("%fetchArg", first.type);
  const firstRef: IrExpr = {
    kind: "varRef",
    localId: firstLocal.id,
    type: first.type,
    loc,
  };
  const stmts: IrStmt[] = [{ kind: "varDecl", localId: firstLocal.id, init: first, loc }];
  for (const argument of call.arguments.nodes.slice(1)) {
    if (ts.isSpreadElement(argument)) {
      lowerer.noLowering(
        "spread surplus arguments on the static fetch companion APIs",
        argument,
        "pass surplus arguments without spread syntax",
      );
    }
    // The callee ignores the value, but JavaScript still evaluates every
    // surplus argument in source order. A direct void has the operand's
    // effects and no additional work of its own.
    const discarded = ts.isVoidExpression(argument)
      ? lowerer.lowerExpr(argument.expression)
      : lowerer.lowerExpr(argument);
    stmts.push({ kind: "exprStmt", expr: discarded, loc: discarded.loc });
  }
  return {
    kind: "seqExpr",
    stmts,
    result: firstRef,
    type: first.type,
    loc,
  };
}

function staticCallWithSurplusArgs(
  lowerer: Lowerer,
  call: ts.CallExpression,
  first: IrExpr,
  result: (first: IrExpr) => IrExpr,
): IrExpr {
  return result(staticFirstArgWithSurplusArgs(lowerer, call, first));
}

export function lowerStaticFetchCompanionCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  if (
    lowerer.dynamic ||
    call.questionDotToken ||
    !ts.isPropertyAccessExpression(call.expression) ||
    call.expression.questionDotToken ||
    !ts.isIdentifier(call.expression.expression)
  ) {
    return null;
  }
  const root = call.expression.expression;
  // JavaScript reads the web stream classes as constructor values
  // (web-streams-dyn.ts).
  if (webStreamClassKindOf(lowerer, root) !== null) return null;
  const symbol = lowerer.resolveValueSymbol(root);
  if ((!symbol || !lowerer.isStdlibSymbol(symbol)) && !isStreamWebReadableStream(lowerer, root))
    return null;
  const loc = locOf(call);
  if (root.text === "AbortSignal") {
    noteEventListeners(lowerer, loc);
    switch (call.expression.name.text) {
      case "timeout":
        if (call.arguments.nodes[0] && ts.isSpreadElement(call.arguments.nodes[0])) {
          return null;
        }
        return staticCallWithSurplusArgs(
          lowerer,
          call,
          call.arguments.nodes[0]
            ? lowerer.lowerExprExpecting(call.arguments.nodes[0], DYN)
            : dynUndefinedExpr(loc),
          (first) => ({
            kind: "libCall",
            fn: "abort.timeout",
            args: [first],
            type: DYN,
            loc,
          }),
        );
      case "abort":
        if (call.arguments.nodes.length === 0) {
          return {
            kind: "libCall",
            fn: "abort.now",
            args: [dynUndefinedExpr(loc)],
            type: DYN,
            loc,
          };
        }
        if (ts.isSpreadElement(call.arguments.nodes[0]!)) return null;
        return staticCallWithSurplusArgs(
          lowerer,
          call,
          lowerLiveWebValue(lowerer, call.arguments.nodes[0]!),
          (first) => ({
            kind: "libCall",
            fn: "abort.now",
            args: [first],
            type: DYN,
            loc,
          }),
        );
      case "any": {
        const first = call.arguments.nodes[0];
        if (first && ts.isSpreadElement(first)) return null;
        // An array literal of signals crosses as a native array of dyn
        // elements; a generic iterable keeps the checked-dynamic sequence
        // path (a declared AbortSignal[] maps to the checked-dynamic array
        // representation itself).
        let sparseLiteral = false;
        if (first && ts.isArrayLiteralExpression(first)) {
          for (const element of first.elements.nodes) {
            if (ts.isSpreadElement(element) || ts.isOmittedExpression(element))
              sparseLiteral = true;
          }
        }
        if (first && ts.isArrayLiteralExpression(first) && !sparseLiteral) {
          return staticCallWithSurplusArgs(
            lowerer,
            call,
            lowerer.lowerExprExpecting(first, arrayOf(DYN)),
            (value) => ({
              kind: "libCall",
              fn: "abort.anyArray",
              args: [value],
              type: DYN,
              loc,
            }),
          );
        }
        return staticCallWithSurplusArgs(
          lowerer,
          call,
          first ? lowerer.lowerExprExpecting(first, DYN) : dynUndefinedExpr(loc),
          (value) => ({
            kind: "libCall",
            fn: "abort.any",
            args: [value],
            type: DYN,
            loc,
          }),
        );
      }
      default:
        return null;
    }
  }
  if (
    root.text === "ReadableStream" &&
    call.expression.name.text === "from" &&
    (!call.arguments.nodes[0] || !ts.isSpreadElement(call.arguments.nodes[0]))
  ) {
    if (!call.arguments.nodes[0]) {
      return {
        kind: "libCall",
        fn: "fetch.streamFrom",
        args: [dynUndefinedExpr(loc)],
        type: DYN,
        loc,
      };
    }
    let source = lowerer.lowerExpr(call.arguments.nodes[0]!);
    // A readonly tuple satisfies the fallback's readonly-array overload,
    // but maps to a monomorphic record in IR. Reuse the ordinary
    // tuple→array width conversion with the resolved generic parameter so
    // `ReadableStream.from([1, 2] as const)` follows every other tuple
    // flowing into a readonly T[] slot.
    if (source.type.kind === "record") {
      const signature = lowerer.checker.getResolvedSignature(call);
      const iterableParam = signature?.getParameters()[0];
      const iterableType = iterableParam
        ? lowerer.mapTypeOf(lowerer.checker.getTypeOfSymbol(iterableParam))
        : null;
      if (iterableType?.kind === "array") {
        source = lowerer.widthCoerce(source, iterableType) ?? source;
      }
    }
    const preserve =
      source.type.kind === "string" ||
      (source.type.kind === "bytes" && source.type.elem === "u8") ||
      (source.type.kind === "array" &&
        canConvertToDyn(
          source.type.elem,
          (id) => lowerer.shapes.get(id),
          (id) => lowerer.unions.get(id),
        ));
    if (!preserve) {
      // Any other iterable, a compiled generator among them, steps through
      // the web stream classes' own from (scr_webstreams.c), which reads
      // the iterator protocol rather than the native streams' index walk.
      return staticCallWithSurplusArgs(
        lowerer,
        call,
        lowerer.lowerExprExpecting(call.arguments.nodes[0]!, DYN),
        (first) => ({
          kind: "libCall",
          fn: "webstream.from",
          args: [first],
          type: DYN,
          loc,
        }),
      );
    }
    return staticCallWithSurplusArgs(lowerer, call, source, (first) => ({
      kind: "libCall",
      fn: "fetch.streamFrom",
      // Arrays and bytes must cross by reference: their iterators read each
      // entry at pull time, so mutations after ReadableStream.from() remain
      // observable just as they are in Node.
      args: [first],
      type: DYN,
      loc,
    }));
  }
  return null;
}

/** `AbortController.abort(reason?)` mutates the native signal shared with
 * `.signal` and fetch. Preserve a mutable reason's identity just like
 * `AbortSignal.abort(reason)`; surplus arguments still evaluate in order and
 * are ignored by the runtime operation. */
export function lowerStaticAbortControllerCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  const access = call.expression;
  // An optional chain (`controller?.abort()`) lowers the call again once it
  // has narrowed the receiver (Lowerer.chainHandled). An island build calls
  // the engine's controller.
  if (
    lowerer.dynamic ||
    (call.questionDotToken && !lowerer.chainHandled.has(call)) ||
    call.arguments.nodes.some((argument) => ts.isSpreadElement(argument)) ||
    (!ts.isPropertyAccessExpression(access) && !ts.isElementAccessExpression(access)) ||
    (access.questionDotToken && !lowerer.chainHandled.has(access)) ||
    staticResponseMemberName(lowerer, access) !== "abort"
  ) {
    return null;
  }
  const receiverTs = lowerer.checker.getBaseTypeOfLiteralType(
    access.questionDotToken
      ? lowerer.checker.getNonNullableType(lowerer.typeOf(access.expression))
      : lowerer.typeOf(access.expression),
  );
  const symbol = receiverTs.getAliasSymbol() ?? receiverTs.getSymbol();
  if (
    symbol === undefined ||
    ts.symbolName(symbol) !== "AbortController" ||
    !symbol.declarations.some(
      (d) => ts.isInterfaceDeclaration(d) && lowerer.isStdlibFile(ts.getSourceFileOfNode(d)),
    )
  ) {
    return null;
  }
  const receiver = lowerer.lowerExpr(access.expression);
  if (receiver.type.kind !== "dyn") return null;
  const loc = locOf(call);
  const first = call.arguments.nodes[0]
    ? lowerLiveWebValue(lowerer, call.arguments.nodes[0])
    : dynUndefinedExpr(loc);
  const args = [staticFirstArgWithSurplusArgs(lowerer, call, first)];
  return lowerStaticFixedFetchMethodCall(
    lowerer,
    call,
    access,
    "abort",
    receiver,
    args,
    (receiverRef, [reason]) => ({
      kind: "libCall",
      fn: "abort.controllerAbort",
      args: [receiverRef, reason!],
      type: VOID,
      loc,
    }),
  );
}

/** Controller chunks and error reasons are dyn-handle calls, but unlike a
 * general checked-dynamic boundary the Web Streams contract preserves their
 * object identity for the reader/source callbacks that observe them. */
export function lowerStaticReadableStreamControllerCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  const access = call.expression;
  if (
    lowerer.dynamic ||
    inJavaScript(call) ||
    call.questionDotToken ||
    call.arguments.nodes.length > 1 ||
    (!ts.isPropertyAccessExpression(access) && !ts.isElementAccessExpression(access)) ||
    access.questionDotToken
  ) {
    return null;
  }
  const member = staticResponseMemberName(lowerer, access);
  if (member !== "enqueue" && member !== "error") return null;
  const receiverTs = lowerer.checker.getBaseTypeOfLiteralType(lowerer.typeOf(access.expression));
  const symbol = receiverTs.getAliasSymbol() ?? receiverTs.getSymbol();
  if (
    symbol === undefined ||
    ts.symbolName(symbol) !== "ReadableStreamDefaultController" ||
    !symbol.declarations.some(
      (d) => ts.isInterfaceDeclaration(d) && lowerer.isStdlibFile(ts.getSourceFileOfNode(d)),
    )
  ) {
    return null;
  }
  const recv = lowerer.lowerExpr(access.expression);
  if (recv.type.kind !== "dyn") return null;
  const loc = locOf(call);
  const args = [
    call.arguments.nodes[0]
      ? lowerLiveWebValue(lowerer, call.arguments.nodes[0])
      : dynUndefinedExpr(loc),
  ];
  return lowerStaticFixedFetchMethodCall(
    lowerer,
    call,
    access,
    member,
    recv,
    args,
    (receiver, argumentRefs) => ({
      kind: "dynInvoke",
      recv: receiver,
      method: member,
      calleeName: ts.getTextOfNode(access),
      args: argumentRefs,
      type: DYN,
      loc,
    }),
  );
}

/** `ReadableStream.cancel(reason)` and default-reader `cancel(reason)` pass
 * the same reason object to the underlying source's cancel callback. Keep a
 * live typed-reference capsule instead of the general dyn boundary's copy. */
export function lowerStaticReadableStreamCancelCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  const access = call.expression;
  if (
    lowerer.dynamic ||
    inJavaScript(call) ||
    call.questionDotToken ||
    call.arguments.nodes.length > 1 ||
    call.arguments.nodes.some((argument) => ts.isSpreadElement(argument)) ||
    (!ts.isPropertyAccessExpression(access) && !ts.isElementAccessExpression(access)) ||
    access.questionDotToken ||
    staticResponseMemberName(lowerer, access) !== "cancel"
  ) {
    return null;
  }
  const resolved = fetchInterfaceInventoryOwner(lowerer, access.expression);
  if (resolved?.owner !== "ReadableStream" && resolved?.owner !== "ReadableStreamDefaultReader") {
    return null;
  }
  const receiver = lowerer.lowerExpr(access.expression);
  if (receiver.type.kind !== "dyn") return null;
  const loc = locOf(call);
  const args = [
    call.arguments.nodes[0]
      ? lowerLiveWebValue(lowerer, call.arguments.nodes[0])
      : dynUndefinedExpr(loc),
  ];
  return lowerStaticFixedFetchMethodCall(
    lowerer,
    call,
    access,
    "cancel",
    receiver,
    args,
    (receiverRef, argumentRefs) => ({
      kind: "dynInvoke",
      recv: receiverRef,
      method: "cancel",
      calleeName: ts.getTextOfNode(access),
      args: argumentRefs,
      type: DYN,
      loc,
    }),
  );
}

/** The EventTarget surface AbortSignal inherits, plus throwIfAborted, on a
 * typed signal. The signal keeps its checked-dynamic handle (identity,
 * listener state, reason), but the fixed declared members lower to typed
 * native calls: the runtime checks the receiver and runs the same event
 * engine. Listeners keep their JavaScript identity — functions box by
 * closure identity and mutable record/array/bytes listeners cross as live
 * capsules — so duplicate detection and removeEventListener still match
 * Node. */
export function lowerStaticAbortSignalListenerCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  const access = call.expression;
  if (
    lowerer.dynamic ||
    call.questionDotToken ||
    call.arguments.nodes.some((arg) => ts.isSpreadElement(arg)) ||
    (!ts.isPropertyAccessExpression(access) && !ts.isElementAccessExpression(access)) ||
    (access.questionDotToken && !lowerer.chainHandled.has(access))
  ) {
    return null;
  }
  const member = staticResponseMemberName(lowerer, access);
  if (member === null) return null;
  const handle = abortHandleOf(lowerer, access.expression);
  const plainTarget = handle === null && isStdlibEventTargetReceiver(lowerer, access.expression);
  if (handle !== "AbortSignal" && !plainTarget) return null;
  const args = call.arguments.nodes;
  // A plain EventTarget keeps its checked-dynamic dispatch: the listener
  // object's identity is the only thing the native EventTarget engine needs
  // from the call, and the runtime resolves the remaining method surface.
  if (plainTarget) {
    if ((member !== "addEventListener" && member !== "removeEventListener") || args.length < 2) {
      return null;
    }
    const recv = lowerer.lowerExpr(access.expression);
    if (recv.type.kind !== "dyn") return null;
    const loc = locOf(call);
    noteEventListeners(lowerer, loc);
    const values = args.map((arg, index) =>
      index === 1 ? lowerLiveWebValue(lowerer, arg) : lowerer.lowerExprExpecting(arg, DYN),
    );
    return lowerStaticFixedFetchMethodCall(
      lowerer,
      call,
      access,
      member,
      recv,
      values,
      (receiver, argumentRefs) => ({
        kind: "dynInvoke",
        recv: receiver,
        method: member,
        calleeName: ts.getTextOfNode(access),
        args: argumentRefs,
        type: DYN,
        loc,
      }),
    );
  }
  if (
    ((member === "addEventListener" || member === "removeEventListener") &&
      (args.length < 2 || args.length > 3)) ||
    (member === "dispatchEvent" && args.length !== 1) ||
    (member === "throwIfAborted" && args.length !== 0) ||
    (member !== "addEventListener" &&
      member !== "removeEventListener" &&
      member !== "dispatchEvent" &&
      member !== "throwIfAborted")
  ) {
    return null;
  }
  const recv = lowerer.lowerExpr(access.expression);
  if (recv.type.kind !== "dyn") return null;
  const loc = locOf(call);
  if (member !== "throwIfAborted") noteEventListeners(lowerer, loc);
  let values: IrExpr[];
  if (member === "addEventListener" || member === "removeEventListener") {
    values = [
      lowerer.lowerExprExpecting(args[0]!, DYN),
      lowerLiveWebValue(lowerer, args[1]!),
      args[2] === undefined ? dynUndefinedExpr(loc) : lowerer.lowerExprExpecting(args[2], DYN),
    ];
  } else if (member === "dispatchEvent") {
    values = [lowerer.lowerExprExpecting(args[0]!, DYN)];
  } else {
    values = [];
  }
  const fn =
    member === "addEventListener"
      ? "abort.signalAddEventListener"
      : member === "removeEventListener"
        ? "abort.signalRemoveEventListener"
        : member === "dispatchEvent"
          ? "abort.signalDispatchEvent"
          : "abort.signalThrowIfAborted";
  const type: IrType = member === "dispatchEvent" ? BOOL : VOID;
  return lowerStaticFixedFetchMethodCall(
    lowerer,
    call,
    access,
    member,
    recv,
    values,
    (receiver, argumentRefs) => ({
      kind: "libCall",
      fn,
      args: [receiver, ...argumentRefs],
      type,
      loc,
    }),
  );
}

/** `new EventTarget()`, `new Event(type, options?)` and `new
 * CustomEvent(type, options?)`: native handles built from the checked
 * argument vector (Node validates it in the constructor). */
export function lowerEventTargetNew(lowerer: Lowerer, expr: ts.NewExpression): IrExpr | null {
  const name = stdlibGlobalNameOf(lowerer, expr.expression);
  if (
    name !== "EventTarget" &&
    name !== "Event" &&
    name !== "CustomEvent" &&
    name !== "MessageEvent" &&
    name !== "CloseEvent"
  )
    return null;
  const args = expr.arguments?.nodes ?? [];
  if (args.some(ts.isSpreadElement)) return null;
  const loc = locOf(expr);
  if (name === "EventTarget") noteEventListeners(lowerer, loc);
  const values = args.map((arg) =>
    ts.isObjectLiteralExpression(arg)
      ? lowerDynObjectLiteral(lowerer, arg)
      : lowerer.lowerExprExpecting(arg, DYN),
  );
  if (name === "EventTarget") {
    const result: IrExpr = { kind: "libCall", fn: "event.targetNew", args: [], type: DYN, loc };
    if (values.length === 0) return result;
    return {
      kind: "seqExpr",
      stmts: values.map((value): IrStmt => ({ kind: "exprStmt", expr: value, loc: value.loc })),
      result,
      type: DYN,
      loc,
    };
  }
  return {
    kind: "libCall",
    fn:
      name === "Event"
        ? "event.new"
        : name === "CustomEvent"
          ? "event.customNew"
          : name === "MessageEvent"
            ? "event.messageNew"
            : "event.closeNew",
    args: [{ kind: "dynArrLit", elems: values, type: DYN, loc }],
    type: DYN,
    loc,
  };
}

export function lowerAbortControllerNew(lowerer: Lowerer, expr: ts.NewExpression): IrExpr | null {
  const spelled = ts.isIdentifier(expr.expression)
    ? expr.expression.text
    : ts.isPropertyAccessExpression(expr.expression)
      ? expr.expression.name.text
      : null;
  if (spelled !== "AbortController") return null;
  const named = builtinCalleeName(lowerer, expr);
  if (named === null) return null;
  const symbol = lowerer.resolveValueSymbol(named);
  if (!symbol || !lowerer.isStdlibSymbol(symbol)) return null;
  refuseWrittenBuiltin(lowerer, expr, named);
  const args = expr.arguments?.nodes ?? [];
  if (args.some((argument) => ts.isSpreadElement(argument))) return null;
  const loc = locOf(expr);
  if (lowerer.dynamic) {
    const ctor: IrExpr = {
      kind: "jsOp",
      op: "globalGet",
      name: "AbortController",
      args: [],
      type: JSVAL,
      loc,
    };
    return {
      kind: "jsOp",
      op: "construct",
      args: [
        ctor,
        ...args.map((argument) => lowerer.jsvalIn(lowerer.lowerExpr(argument), argument)),
      ],
      type: JSVAL,
      loc,
    };
  }
  noteEventListeners(lowerer, loc);
  const result: IrExpr = {
    kind: "libCall",
    fn: "abort.controllerNew",
    args: [],
    type: DYN,
    loc,
  };
  if (args.length === 0) return result;
  return {
    kind: "seqExpr",
    stmts: args.map((argument): IrStmt => ({
      kind: "exprStmt",
      expr: lowerer.lowerExpr(argument),
      loc: locOf(argument),
    })),
    result,
    type: DYN,
    loc,
  };
}

/** An import binding of node:stream/web's ReadableStream, which IS the
 * global class (`import { ReadableStream } from "node:stream/web"`). */
function isStreamWebReadableStream(lowerer: Lowerer, ident: ts.Identifier): boolean {
  return ident.text === "ReadableStream" && lowerer.isStdlibGlobal(ident, "ReadableStream");
}

/** `new ReadableStream(source?)`. Static builds box the source record into
 * the checked-dynamic tree; dynamic builds construct the island's Web
 * stream directly so the returned handle composes with dynamic fetch. */
export function lowerStaticReadableStreamNew(
  lowerer: Lowerer,
  expr: ts.NewExpression,
): IrExpr | null {
  if (!ts.isIdentifier(expr.expression) || expr.expression.text !== "ReadableStream") {
    return null;
  }
  const symbol = lowerer.resolveValueSymbol(expr.expression);
  if (
    (!symbol || !lowerer.isStdlibSymbol(symbol)) &&
    !isStreamWebReadableStream(lowerer, expr.expression)
  )
    return null;
  const args = expr.arguments?.nodes ?? [];
  if (args.length > 1) return null;
  const loc = locOf(expr);
  if (lowerer.dynamic) {
    const ctor: IrExpr = {
      kind: "jsOp",
      op: "globalGet",
      name: "ReadableStream",
      args: [],
      type: JSVAL,
      loc,
    };
    const source =
      args[0] === undefined
        ? null
        : ts.isObjectLiteralExpression(args[0])
          ? lowerIslandObjectLiteral(lowerer, args[0])
          : lowerer.jsvalIn(lowerer.lowerExpr(args[0]), args[0]);
    return {
      kind: "jsOp",
      op: "construct",
      args: source === null ? [ctor] : [ctor, source],
      type: JSVAL,
      loc,
    };
  }
  const source =
    args.length === 0
      ? dynUndefinedExpr(loc)
      : ts.isObjectLiteralExpression(args[0]!)
        ? lowerDynObjectLiteral(lowerer, args[0]!)
        : lowerLiveWebValue(lowerer, args[0]!);
  return {
    kind: "libCall",
    fn: "fetch.streamNew",
    args: [source],
    type: DYN,
    loc,
  };
}

/** `new TransformStream()`: the identity transform, a native handle whose
 * readable side is a native ReadableStream and whose writable side is the
 * runtime's WritableStream. A TransformStream with a transformer or
 * queuing strategies is built with the web stream classes instead
 * (web-streams-dyn.ts, lowerWebStreamNew). */
export function lowerStaticTransformStreamNew(
  lowerer: Lowerer,
  expr: ts.NewExpression,
): IrExpr | null {
  if (stdlibGlobalNameOf(lowerer, expr.expression) !== "TransformStream") return null;
  if ((expr.arguments?.nodes.length ?? 0) > 0) return null;
  return { kind: "libCall", fn: "fetch.transformNew", args: [], type: DYN, loc: locOf(expr) };
}

/** Native Request and Headers values share the fetch runtime's handles. */
export function lowerFetchWebNew(lowerer: Lowerer, expr: ts.NewExpression): IrExpr | null {
  const name = stdlibGlobalNameOf(lowerer, expr.expression);
  if (name !== "Request" && name !== "Headers") return null;
  const args = expr.arguments?.nodes ?? [];
  if (args.some(ts.isSpreadElement)) return null;
  const loc = locOf(expr);
  if (lowerer.dynamic)
    return {
      kind: "jsOp",
      op: "construct",
      args: [
        { kind: "jsOp", op: "globalGet", name, args: [], type: JSVAL, loc },
        ...args.map((arg) => lowerer.jsvalIn(lowerer.lowerExpr(arg), arg)),
      ],
      type: JSVAL,
      loc,
    };
  if (name === "Request" && args[1]) fenceRequestInitValue(lowerer, args[1]);
  const lowered = args.map((arg, index) => {
    if (name === "Request" && index === 1 && ts.isObjectLiteralExpression(arg)) {
      return lowerStaticRequestInit(lowerer, arg) ?? lowerDynObjectLiteral(lowerer, arg);
    }
    if (
      name === "Headers" &&
      index === 0 &&
      (ts.isObjectLiteralExpression(arg) || ts.isArrayLiteralExpression(arg))
    ) {
      return lowerStaticHeadersInit(lowerer, arg) ?? lowerLiveWebValue(lowerer, arg);
    }
    return ts.isObjectLiteralExpression(arg)
      ? lowerDynObjectLiteral(lowerer, arg)
      : lowerLiveWebValue(lowerer, arg);
  });
  return {
    kind: "libCall",
    fn: name === "Request" ? "fetch.requestNew" : "fetch.headersNew",
    args:
      name === "Request"
        ? [lowered[0] ?? dynUndefinedExpr(loc), lowered[1] ?? dynUndefinedExpr(loc)]
        : [lowered[0] ?? dynUndefinedExpr(loc)],
    type: DYN,
    loc,
  };
}

export function lowerResponseNew(lowerer: Lowerer, expr: ts.NewExpression): IrExpr | null {
  if (stdlibGlobalNameOf(lowerer, expr.expression) !== "Response") return null;
  const args = expr.arguments?.nodes ?? [];
  if (args.some(ts.isSpreadElement)) return null;
  const loc = locOf(expr);
  if (lowerer.dynamic) {
    const ctor: IrExpr = {
      kind: "jsOp",
      op: "globalGet",
      name: "Response",
      args: [],
      type: JSVAL,
      loc,
    };
    const lowered = args.map((arg) =>
      ts.isObjectLiteralExpression(arg)
        ? lowerIslandObjectLiteral(lowerer, arg)
        : lowerer.jsvalIn(lowerer.lowerExpr(arg), arg),
    );
    return {
      kind: "jsOp",
      op: "construct",
      args: [ctor, ...lowered],
      type: JSVAL,
      loc,
    };
  }
  return lowerResponseConstruction(lowerer, args, loc, false);
}

/** Static `Response.json(data, init?)`: the data crosses into the runtime's
 * checked-dynamic JSON serializer (toJSON hooks included) after ResponseInit
 * converts, then the response initializes as the constructor does. */
export function lowerResponseStaticJson(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (call.questionDotToken || !ts.isPropertyAccessExpression(call.expression)) return null;
  const access = call.expression;
  if (access.questionDotToken || access.name.text !== "json") return null;
  if (!lowerer.isStdlibGlobal(access.expression, "Response")) return null;
  if (call.arguments.nodes.some(ts.isSpreadElement) || call.arguments.nodes.length === 0)
    return null;
  return lowerResponseConstruction(lowerer, call.arguments.nodes, locOf(call), true);
}

/** Static `Response.error()`: the error response Node's undici answers —
 * type "error", status 0, an empty status text, a null body and no
 * headers. Its arguments evaluate for their effects, as a call's do in
 * Node, and the call ignores them. */
export function lowerResponseStaticError(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (call.questionDotToken || !ts.isPropertyAccessExpression(call.expression)) return null;
  const access = call.expression;
  if (access.questionDotToken || access.name.text !== "error") return null;
  if (!lowerer.isStdlibGlobal(access.expression, "Response")) return null;
  const loc = locOf(call);
  if (call.arguments.nodes.some(ts.isSpreadElement)) return null;
  const stmts: IrStmt[] = [];
  for (const argument of call.arguments.nodes) {
    const value = lowerer.lowerExpr(argument);
    if (value.kind !== "unitLit") stmts.push({ kind: "exprStmt", expr: value, loc: value.loc });
  }
  const result: IrExpr = {
    kind: "libCall",
    fn: "fetch.responseError",
    args: [],
    type: DYN,
    loc,
  };
  return stmts.length === 0 ? result : { kind: "seqExpr", stmts, result, type: DYN, loc };
}

/** Static `Response.redirect(url, status?)`: the URL must parse as an
 * absolute one (Node's "Failed to parse URL from <input>" TypeError), the
 * status must land in 300..399 (Node's RangeError, the number truncated as
 * WebIDL converts it), and the response answers the parsed URL as its
 * Location header with a null body. Extra arguments evaluate for their
 * effects; the call reads the first two. */
export function lowerResponseStaticRedirect(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  if (call.questionDotToken || !ts.isPropertyAccessExpression(call.expression)) return null;
  const access = call.expression;
  if (access.questionDotToken || access.name.text !== "redirect") return null;
  if (!lowerer.isStdlibGlobal(access.expression, "Response")) return null;
  if (call.arguments.nodes.some(ts.isSpreadElement) || call.arguments.nodes.length === 0)
    return null;
  const loc = locOf(call);
  const args = call.arguments.nodes;
  /* Arguments evaluate in source order — url, status, then the arguments
   * Node's redirect ignores — before the runtime converts the url and the
   * status. The conversions themselves stay in the call: the runtime parses
   * the url and then coerces the status, as WebIDL converts them. */
  const stmts: IrStmt[] = [];
  const capture = (node: ts.Expression, name: string): IrExpr => {
    const value = lowerer.lowerExprExpecting(node, DYN);
    const local = lowerer.declareHiddenLocal(name, value.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: value, loc: value.loc });
    return varRef(local.id, local.type, value.loc);
  };
  const url = capture(args[0]!, "%redirectUrl");
  const status =
    args[1] !== undefined ? capture(args[1], "%redirectStatus") : dynUndefinedExpr(loc);
  for (const argument of args.slice(2)) {
    const discarded = lowerer.lowerExpr(argument);
    if (discarded.kind !== "unitLit")
      stmts.push({ kind: "exprStmt", expr: discarded, loc: discarded.loc });
  }
  const result: IrExpr = {
    kind: "libCall",
    fn: "fetch.responseRedirect",
    args: [url, status],
    type: DYN,
    loc,
  };
  return { kind: "seqExpr", stmts, result, type: DYN, loc };
}

function lowerResponseConstruction(
  lowerer: Lowerer,
  args: readonly ts.Expression[],
  loc: SrcLoc,
  json: boolean,
): IrExpr {
  const toDyn = (node: ts.Expression | undefined, value: IrExpr, what: string): IrExpr => {
    if (node === undefined) return dynUndefinedExpr(loc);
    if (value.type.kind === "dyn") return value;
    if (what === "JSON data") {
      const boxed = lowerer.coerceToExpected(value, DYN);
      if (boxed.type.kind === "dyn") return boxed;
      lowerer.noLowering(
        `Response.json of '${lowerer.fmt(value.type)}' values`,
        node,
        "the data must cross the checked-dynamic boundary (number, string, boolean, null, records, arrays, and 'unknown')",
      );
    }
    /* A user class can satisfy ResponseInit structurally through plain
     * fields. Project just the declared dictionary members into a record,
     * then use the ordinary checked-dynamic copy. objRecordWidthHelper
     * deliberately declines accessors/methods, whose observable reads
     * cannot be moved into the runtime WebIDL conversion phase. */
    if (what === "an init value" && value.type.kind === "object") {
      const sourceType = lowerer.typeOf(node);
      const fields: { name: string; type: IrType }[] = [];
      for (const name of ["headers", "status", "statusText"]) {
        const property = lowerer.checker.getPropertyOfType(sourceType, name);
        if (!property) continue;
        const propertyType = lowerer.checker.getTypeOfSymbolAtLocation(property, node);
        const mapped = lowerer.mapTypeOf(propertyType);
        if (!mapped || mapped.kind === "void") {
          lowerer.noLowering(
            `new Response with ${what} of type '${lowerer.fmt(value.type)}'`,
            node,
            `the '${name}' field does not have a checked-dynamic representation`,
          );
        }
        fields.push({ name, type: mapped });
      }
      const recordType: IrType = {
        kind: "record",
        shapeId: lowerer.shapes.intern(
          fields,
          false,
          undefined,
          fields.map((field) => field.name),
        ),
      };
      const projected = lowerer.widthCoerce(value, recordType);
      if (projected && lowerer.dynConvertible(projected.type)) {
        return {
          kind: "dynFrom",
          value: projected,
          liveRef: true,
          type: DYN,
          loc: value.loc,
        };
      }
    }
    if (value.kind === "unitLit" || lowerer.dynConvertible(value.type)) {
      if (what === "an init value" && hasLiveWebMutableArm(lowerer, value.type)) {
        return {
          kind: "dynFrom",
          value,
          liveRef: true,
          type: DYN,
          loc: value.loc,
        };
      }
      return {
        kind: "dynFrom",
        value,
        type: DYN,
        loc: value.loc,
      };
    }
    lowerer.noLowering(
      `new Response with ${what} of type '${lowerer.fmt(value.type)}'`,
      node,
      "the static constructor accepts string, Uint8Array, ReadableStream, null, and the declared ResponseInit dictionary",
    );
  };

  const bodyNode = args[0];
  const body =
    bodyNode === undefined
      ? ({ kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc } satisfies IrExpr)
      : lowerer.lowerExpr(bodyNode);
  const initNode = args[1];
  const init =
    initNode === undefined
      ? ({ kind: "unitLit", unit: "undefined", type: { kind: "undefinedT" }, loc } satisfies IrExpr)
      : ts.isObjectLiteralExpression(initNode)
        ? lowerDynObjectLiteral(lowerer, initNode, (node, value) =>
            lowerLiveWebValue(lowerer, node, value),
          )
        : lowerer.lowerExpr(initNode);

  /* JavaScript evaluates every argument expression before WebIDL starts
   * converting either BodyInit or ResponseInit. Capture the raw values in
   * source order; only the final libCall boxes the body and gives typed init
   * values a live capsule for the runtime's later dictionary reads. This is
   * observable when argument evaluation or BodyInit coercion mutates a
   * Uint8Array body or a typed ResponseInit record. Unit-valued expressions
   * still execute, then contribute the corresponding undefined/null literal. */
  const stmts: IrStmt[] = [];
  const capture = (value: IrExpr, name: string): IrExpr => {
    if (isUnitType(value.type) || value.type.kind === "void") {
      if (value.kind !== "unitLit") {
        stmts.push({ kind: "exprStmt", expr: value, loc: value.loc });
      }
      return value.type.kind === "nullT"
        ? { kind: "unitLit", unit: "null", type: value.type, loc: value.loc }
        : {
            kind: "unitLit",
            unit: "undefined",
            type: { kind: "undefinedT" },
            loc: value.loc,
          };
    }
    const local = lowerer.declareHiddenLocal(name, value.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: value, loc: value.loc });
    return {
      kind: "varRef",
      localId: local.id,
      type: local.type,
      loc: value.loc,
    };
  };
  const bodyRef = capture(body, "%responseBody");
  const initRef = capture(init, "%responseInit");
  for (const argument of args.slice(2)) {
    const discarded = ts.isVoidExpression(argument)
      ? lowerer.lowerExpr(argument.expression)
      : lowerer.lowerExpr(argument);
    stmts.push({ kind: "exprStmt", expr: discarded, loc: discarded.loc });
  }
  const result: IrExpr = {
    kind: "libCall",
    fn: json ? "fetch.responseJsonStatic" : "fetch.responseNew",
    args: [
      toDyn(bodyNode, bodyRef, json ? "JSON data" : "a body"),
      toDyn(initNode, initRef, "an init value"),
    ],
    type: DYN,
    loc,
  };
  return { kind: "seqExpr", stmts, result, type: DYN, loc };
}

/** A static default reader's read() exits the native checked-dynamic
 * transport into the checker's concrete chunk type. An exact chunk type
 * preserves ReadableStream.from(array)'s element identity; structural
 * widening keeps the compiler's ordinary copy-based width semantics. */
export function lowerStaticReadableStreamReaderCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
): IrExpr | null {
  const access = call.expression;
  if (
    lowerer.dynamic ||
    inJavaScript(call) ||
    call.questionDotToken ||
    call.arguments.nodes.length !== 0 ||
    (!ts.isPropertyAccessExpression(access) && !ts.isElementAccessExpression(access)) ||
    access.questionDotToken
  ) {
    return null;
  }
  const member = staticResponseMemberName(lowerer, access);
  if (member !== "read") return null;
  const receiverTs = lowerer.typeOf(access.expression);
  const symbol = receiverTs.getSymbol();
  if (
    symbol === undefined ||
    ts.symbolName(symbol) !== "ReadableStreamDefaultReader" ||
    !symbol.declarations.some(
      (d) => ts.isInterfaceDeclaration(d) && lowerer.isStdlibFile(ts.getSourceFileOfNode(d)),
    )
  ) {
    return null;
  }
  const type = lowerer.mapTypeOf(lowerer.typeOf(call));
  if (type?.kind !== "promise" || type.inner.kind !== "record") {
    return null;
  }
  const receiver = lowerer.lowerExprExpecting(access.expression, DYN);
  return lowerStaticFixedFetchMethodCall(
    lowerer,
    call,
    access,
    "read",
    receiver,
    [],
    (receiverRef) => ({
      kind: "libCall",
      fn: "fetch.readerRead",
      args: [receiverRef],
      type,
      loc: locOf(call),
    }),
  );
}

/** The pre-bounding refusal for a computed specifier whose values the
 * build cannot turn into literal edges. */
const COMPUTED_SPECIFIER_REFUSAL =
  "dynamic import() of computed specifiers (the module graph resolves at " +
  "build time — the specifier must be a string literal)";

/** `import(spec)` at a user site. Static builds compile program modules and
 * supported Node builtins to a native Promise<moduleNs> (lowerResolvedImport,
 * lowerBoundedDynamicImport). Island builds (--dynamic, the browser target's
 * page) keep the island-backed path (lowerIslandDynamicImport). Null for
 * anything that isn't `import(...)`. */
export function lowerDynamicImportCall(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
  if (call.expression.kind !== ts.SyntaxKind.ImportKeyword) return null;
  // Import attributes are refused whatever the specifier is, so the check
  // runs before the bounded-specifier lowering can claim the call.
  if (call.arguments.nodes.length !== 1) {
    lowerer.unsupported("SC1090", call, "dynamic import() with import attributes");
  }
  const arg = call.arguments.nodes[0];
  if (arg === undefined) {
    lowerer.unsupported("SC1090", call, COMPUTED_SPECIFIER_REFUSAL, undefined, "dynamic-import");
  }
  if (lowerer.dynamic) return lowerIslandDynamicImport(lowerer, call);
  // The specifier text must be known at build time. A written string literal
  // asks the checker: collectDynamicImports recorded that answer under the
  // same key, and it is the answer Node receives after compilation (`./a.js`
  // maps to a.ts). A constant expression (`import("node:" + "fs")`,
  // `import(FS)`) names one module too, so it needs no selector; like every
  // value the load names at run time, it is recorded under the bounded key.
  // A specifier that is not a compile-time constant may still be bounded to
  // a set of values (a module-local parameter every call of which passes a
  // literal); the bounded lowering picks the arm at run time (SPEC §5.1).
  if (ts.isStringLiteralLike(arg)) return lowerResolvedImport(lowerer, call, arg.text, false);
  const folded = staticString(lowerer, arg);
  if (folded !== null) return lowerResolvedImport(lowerer, call, folded, true);
  return lowerBoundedDynamicImport(lowerer, call, arg);
}

/** `import(spec)` in an island build. The call lowers to
 * island.importDyn(key): the engine loads the module (embedded npm graph, a
 * shipped local .js/.mjs the build embedded, or a builtin shim —
 * collectDynamicImports resolved and embedded the specifier at collection
 * time) and answers an ENGINE promise of the namespace object, bridged to a
 * static `Promise<jsval>` (jsBridgePromise, the fetch precedent) — so
 * `await import(x)` parks the fiber and resumes with the namespace HANDLE,
 * and a load/evaluation failure crosses as a catchable rejection, exactly
 * where Node puts it. Specifiers must be string literals, or a `const`
 * holding a Node builtin the page compiles natively (importCallSpecifier):
 * the module graph is a BUILD-time artifact — a runtime-computed name has
 * nothing to embed, and the fence says so. On the browser target one of the
 * program's own modules is compiled into this module, and a Node builtin a
 * native page compiles is the compiler's own library: both resolve as a
 * static build's do. */
function lowerIslandDynamicImport(lowerer: Lowerer, call: ts.CallExpression): IrExpr {
  const loc = locOf(call);
  const arg = importCallSpecifier(lowerer, call);
  if (arg === null) {
    lowerer.unsupported(
      "SC1090",
      call,
      "dynamic import() of computed specifiers (the module graph embeds at " +
        "build time — the specifier must be a string literal)",
    );
  }
  // A computed site (a `const` naming the builtin) is recorded under the
  // bounded key (collectOneDynamicImport).
  const bounded = !ts.isStringLiteralLike(call.arguments.nodes[0]!);
  const res = lowerer.dynImports.get(dynImportKey(ts.getSourceFileOfNode(call).fileName, arg.text, bounded));
  if ((browserTarget() && res?.kind === "program-module") || res?.kind === "static-builtin") {
    return lowerResolvedImport(lowerer, call, arg.text, bounded);
  }
  if (!res) {
    // Collection walks every file before bodies lower, so a missing
    // entry is a lowerer bug, not user error.
    throw new InternalCompilerError(`lowerer bug: unresolved dynamic import '${arg.text}'`);
  }
  if (res.kind === "program-module") {
    return lowerOwnDynamicModuleImport(lowerer, call, arg);
  }
  // On the WasmGC emitter a package outside the program is the page's to load (the fork's): the host's
  // island.importDyn answers what the page provides (instantiateWasmGc's modules or importModule) and otherwise
  // rejects as a failed import, a TypeError the program can catch. Upstream's build-time rejection record has no
  // diagnostic of its own, so the statement would otherwise vanish.
  if (res.kind === "rejected" && wasmGcEmitterTarget()) {
    const pageImport: IrExpr = {
      kind: "libCall",
      fn: "island.importDyn",
      args: [{ kind: "strLit", value: arg.text, type: STRING, loc }],
      type: JSVAL,
      loc,
    };
    return { kind: "jsBridgePromise", value: pageImport, type: { kind: "promise", inner: JSVAL }, loc };
  }
  if (res.kind !== "module") {
    throw new PoisonError(); // resolution failed — collection reported it
  }
  const raw: IrExpr = {
    kind: "libCall",
    fn: "island.importDyn",
    args: [{ kind: "strLit", value: res.key, type: STRING, loc }],
    type: JSVAL,
    loc,
  };
  return { kind: "jsBridgePromise", value: raw, type: { kind: "promise", inner: JSVAL }, loc };
}


/** The package an `import()` names when the program does not compile that
 * package (the selection never judged it: nothing imports it statically),
 * or null: the refusal lowerResolvedImport reports for the call. */
function uncompiledImportPackage(lowerer: Lowerer, call: ts.CallExpression): string | null {
  if (call.expression.kind !== ts.SyntaxKind.ImportKeyword) return null;
  if (call.arguments.nodes.length !== 1) return null;
  const arg = call.arguments.nodes[0]!;
  const literal = ts.isStringLiteralLike(arg);
  const specifier = literal ? arg.text : staticString(lowerer, arg);
  if (specifier === null) return null;
  const file = ts.getSourceFileOfNode(call).fileName;
  if (lowerer.dynImports.get(dynImportKey(file, specifier, !literal)) !== undefined) return null;
  return resolveNpmImport(file, specifier)?.packageName ?? null;
}

/** The package a refusal names as outside the compiled module graph
 * (unsupportedPackageImportDiag, unsupportedPackageValueDiag). */
const OUTSIDE_GRAPH_PACKAGE =
  /npm package '([^']+)' statically: its implementation is not part of the compiled module graph/;

/** The way forward for an `import()` of a package the build does not
 * compile: a static import is what puts a package in the module graph. */
const LAZY_PACKAGE_HINT =
  "add a static import so the package joins the module graph, or let it run in a Node island";

/** `statement` was abandoned with `refusals`. Where one of them names a
 * package the program does not compile, the build answers it with a Node
 * island and lowers the program again, and the statement then lowers as far
 * as its next such package: `Promise.all([import("a"), import("b"),
 * import("c")])` took one build round per package, each a reload of the
 * program and a lowering. Every `import()` inside the statement that names
 * such a package is refused the same way once the statement lowers that
 * far, so those refusals are reported here, with the first: one round
 * decides every package of the statement.
 *
 * Functions and classes DECLARED inside the statement lower on their own
 * and report for themselves; function expressions lower with the statement
 * and count. */
export function reportUncompiledImportsOf(
  lowerer: Lowerer,
  statement: ts.Node,
  refusals: readonly ScrDiagnostic[],
): void {
  const named = new Set<string>();
  for (const d of refusals) {
    const pkg = d.code === "SC2013" ? OUTSIDE_GRAPH_PACKAGE.exec(d.message) : null;
    if (pkg !== null) named.add(pkg[1]!);
  }
  if (named.size === 0) return;
  const walk = (node: ts.Node): void => {
    if (node !== statement && (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)))
      return;
    if (ts.isCallExpression(node)) {
      const pkg = uncompiledImportPackage(lowerer, node);
      if (pkg !== null && !named.has(pkg)) {
        named.add(pkg);
        lowerer.pushDiag(unsupportedPackageImportDiag(pkg, locOf(node), LAZY_PACKAGE_HINT));
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(statement);
}

/** The single module a build-time specifier names, lowered the way the site
 * that spelled it is: its recorded entry answers the arm. A written literal
 * asks the checker; a folded constant, like every bounded value, names the
 * file Node loads at run time and carries that module. */
function lowerResolvedImport(
  lowerer: Lowerer,
  call: ts.CallExpression,
  specifier: string,
  bounded: boolean,
): IrExpr {
  const res = lowerer.dynImports.get(
    dynImportKey(ts.getSourceFileOfNode(call).fileName, specifier, bounded),
  );
  if (res === undefined) {
    // A package nothing imports statically was never judged by the
    // selection, so the program does not compile it. The call gets the
    // refusal a static import of that package gets, which names the
    // package: under the automatic policy the package then runs in a Node
    // island (node-islands/growth.ts) and the next round loads it at this
    // call (lower-node-island.ts, lowerIslandLoadCall).
    const npm = resolveNpmImport(ts.getSourceFileOfNode(call).fileName, specifier);
    if (npm !== null) {
      lowerer.pushDiag(
        unsupportedPackageImportDiag(npm.packageName, locOf(call), LAZY_PACKAGE_HINT),
      );
      throw new PoisonError();
    }
    lowerer.refuseUnsupportedApi("'import()'", call);
  }
  if (res.kind === "rejected") return lowerRejectedImport(lowerer, call, res.crash);
  if (res.kind === "program-module") {
    // A bounded value's entry carries the module its text named under
    // Node's exact-file rules; the literal site re-reads its own module.
    return res.dep !== undefined
      ? lowerOwnStaticModuleImportResolved(lowerer, call, specifier, res.dep)
      : lowerOwnStaticModuleImport(lowerer, call, specifier);
  }
  // The island's kinds (an embedded module, an unshimmed builtin, an
  // unresolved specifier) are lowerIslandDynamicImport's.
  if (res.kind !== "static-builtin") lowerer.refuseUnsupportedApi("'import()'", call);
  // node:constants resolves the one checked-dynamic namespace object its
  // `import * as` binding gets: the merged CommonJS object's names plus
  // "default", sorted, on a null-prototype object (builtinConstantsEsmNamespace).
  // Its names come from the platform, so a static census cannot list them.
  if (res.module === "constants")
    return lowerStaticNamespaceImport(lowerer, call, DYN, null, undefined, () =>
      builtinConstantsEsmNamespace(lowerer, locOf(call)),
    );
  return lowerStaticNamespaceImport(
    lowerer,
    call,
    { kind: "moduleNs", moduleId: `builtin:${res.module}` },
    null,
    // Node's punycode module reports DEP0040 when its body first runs,
    // which a dynamic import does here rather than at link time; the
    // import's own load reports even from a dependency, whose require()
    // would not.
    res.module === "punycode" ? [lowerer.punycodeDynamicImportWarning(call)] : undefined,
  );
}

/** A computed import() whose specifier the build can bound (SPEC §5.1): a
 * selector over the bounded values, each arm the literal site's own
 * lowering. Values answer the builtins, Node's own rejections, and (slice
 * B2) the program modules they name; an entry with no resolved module keeps
 * the pre-bounding refusal, and Top refuses with the first source that
 * could not be bounded. The default arm is unreachable while the bound is
 * sound; it throws ERR_MODULE_NOT_FOUND rather than falling through. */
function lowerBoundedDynamicImport(
  lowerer: Lowerer,
  call: ts.CallExpression,
  arg: ts.Expression,
): IrExpr {
  const loc = locOf(call);
  const bound = boundSpecifier(lowerer.specifierBoundContext(), arg);
  if (bound.kind !== "set") {
    const at = ts.getSourceFileOfNode(bound.at);
    const line = ts.getLineAndCharacterOfPosition(at, ts.tokenStartOfNode(bound.at)).line + 1;
    lowerer.unsupported(
      "SC1090",
      call,
      `dynamic import() with a specifier that cannot be bounded at build time ` +
        `(at ${at.fileName}:${line}: ${bound.why})`,
      "pass a string literal, a const, or a parameter of a module-local function every " +
        "call of which passes one",
      "dynamic-import",
    );
  }
  const sf = ts.getSourceFileOfNode(call);
  const expected = lowerer.mapTypeOf(lowerer.typeOf(call));
  if (expected === undefined || expected === null) lowerer.refuseUnsupportedApi("'import()'", call);
  const arms: { value: string; expr: IrExpr }[] = [];
  for (const value of bound.values) {
    const res = lowerer.dynImports.get(dynImportKey(sf.fileName, value, true));
    if (res === undefined) lowerer.refuseUnsupportedApi("'import()'", call);
    let arm: IrExpr;
    if (res.kind === "rejected") {
      arm = lowerRejectedImport(lowerer, call, res.crash);
    } else if (res.kind === "program-module") {
      // A bounded value that named a program module lowers exactly as the
      // literal site of the same specifier would (SPEC §5.1, §4.1 step 2).
      // A path value carries the exact file it named; any other value
      // resolves the way a literal of its text does.
      arm =
        res.dep !== undefined
          ? lowerOwnStaticModuleImportResolved(lowerer, call, value, res.dep)
          : lowerOwnStaticModuleImport(lowerer, call, value);
    } else if (res.kind === "static-builtin") {
      arm = lowerStaticNamespaceImport(lowerer, call, {
        kind: "moduleNs",
        moduleId: `builtin:${res.module}`,
      });
    } else {
      // The island's kinds have no static form.
      lowerer.refuseUnsupportedApi("'import()'", call);
    }
    const coerced = lowerer.coerceToExpected(arm, expected);
    if (!typeEquals(coerced.type, expected)) {
      lowerer.unsupported(
        "SC1090",
        call,
        `dynamic import() of '${value}' (its namespace does not convert to ` +
          `'${lowerer.fmt(expected)}')`,
        undefined,
        "dynamic-import",
      );
    }
    arms.push({ value, expr: coerced });
  }
  const specifier = lowerer.declareHiddenLocal("%specifier", STRING);
  const specifierRef = (): IrExpr => varRef(specifier.id, STRING, loc);
  let result: IrExpr = {
    kind: "libCall",
    fn: "error.nodeThrow",
    args: [
      numLit(0, loc),
      strLit("ERR_MODULE_NOT_FOUND", loc),
      {
        kind: "strConcat",
        left: strLit("Cannot find module '", loc),
        right: {
          kind: "strConcat",
          left: specifierRef(),
          right: strLit("'", loc),
          type: STRING,
          loc,
        },
        type: STRING,
        loc,
      },
    ],
    type: expected,
    loc,
  };
  for (let i = arms.length - 1; i >= 0; i--) {
    const arm = arms[i]!;
    result = {
      kind: "ternary",
      cond: {
        kind: "strEq",
        negated: false,
        left: specifierRef(),
        right: strLit(arm.value, loc),
        type: { kind: "bool" },
        loc,
      },
      then: arm.expr,
      else_: result,
      type: expected,
      loc,
    };
  }
  return {
    kind: "seqExpr",
    stmts: [
      {
        kind: "varDecl",
        localId: specifier.id,
        init: lowerer.lowerExprExpecting(arg, STRING),
        loc,
      },
    ],
    result,
    type: expected,
    loc,
  };
}

/** An import() Node rejects before any module of its graph evaluates
 * (a package marked never loaded, a refused edge in the module's static
 * graph): the promise rejects on a microtask with Node's error, and the
 * module never joins the compiled graph. Its namespace is never produced,
 * so the result is typed dynamically. */
function lowerRejectedImport(
  lowerer: Lowerer,
  call: ts.CallExpression,
  crash: StartupCrash,
): IrExpr {
  const loc = locOf(call);
  const resultT: IrType & { kind: "promise" } = { kind: "promise", inner: DYN };
  const fnName = lowerer.closureName(loc, "_rejectedImport");
  const fnType: IrType & { kind: "func" } = { kind: "func", params: [], ret: resultT };
  const fnCtx = newFnCtx(true, null, fnType, DYN);
  fnCtx.isAsync = true;
  lowerer.fnStack.push(fnCtx);
  try {
    const hop: IrExpr = {
      kind: "awaitExpr",
      value: {
        kind: "intrinsic",
        name: "promise.resolve",
        args: [],
        type: { kind: "promise", inner: VOID },
        loc,
      },
      type: VOID,
      loc,
    };
    const errorKind = crash.className === "%TypeError" ? 1 : 0;
    const body: IrStmt[] = [
      { kind: "exprStmt", expr: hop, loc },
      {
        kind: "exprStmt",
        expr: nodeThrowExpr(errorKind, crash.code ?? "", crash.message, VOID, loc, crash.url),
        loc,
      },
      { kind: "return", value: dynUndefinedExpr(loc), loc },
    ];
    const ctx = lowerer.ctx;
    lowerer.liftedFns.push({
      name: fnName,
      params: [],
      returnType: DYN,
      locals: ctx.locals,
      captures: ctx.captures ?? [],
      body,
      async: true,
      loc,
    });
  } finally {
    lowerer.fnStack.pop();
  }
  return {
    kind: "callValue",
    callee: { kind: "closure", fnName, captures: [], type: fnType, loc },
    args: [],
    type: resultT,
    loc,
  };
}

/** The compiled module a literal specifier names. A FOLDED specifier
 * (a `const` or a `+` concatenation) carries no module symbol on its
 * argument node, so it resolves through the checker's program import
 * resolution instead; only modules already in the program resolve. */
function programImportTarget(
  lowerer: Lowerer,
  call: ts.CallExpression,
  specifier: string,
): ts.SourceFile | null {
  const arg = call.arguments.nodes[0];
  if (arg !== undefined && ts.isStringLiteralLike(arg)) {
    const modSym = lowerer.checker.getSymbolAtLocation(arg);
    for (const d of modSym ? modSym.declarations : []) {
      if (ts.isSourceFile(d) && !d.isDeclarationFile) return d;
    }
  }
  const resolved = lowerer.facts.importedModule(ts.getSourceFileOfNode(call), specifier);
  return resolved !== null && !resolved.isDeclarationFile ? resolved : null;
}

/** Static literal import of one compiled ESM module. The async helper's
 * first operation is an await of an already-settled promise: evaluation
 * therefore starts on a microtask, after the importer's synchronous
 * tail, matching import(). Its result is the module's singleton nominal
 * namespace token; member reads resolve separately to live exports. */
function lowerOwnStaticModuleImport(
  lowerer: Lowerer,
  call: ts.CallExpression,
  specifier: string,
): IrExpr {
  return lowerOwnStaticModuleImportResolved(
    lowerer,
    call,
    specifier,
    programImportTarget(lowerer, call, specifier),
  );
}

/** `lowerOwnStaticModuleImport` for a module the site names by value rather
 * than by a literal node: a BOUNDED dynamic-import arm (SPEC §5.1) resolves
 * its module at run time, so the caller passes the module and the specifier
 * text it came from. The fences are the literal site's. */
function lowerOwnStaticModuleImportResolved(
  lowerer: Lowerer,
  call: ts.CallExpression,
  spec: string,
  dep: ts.SourceFile | null,
): IrExpr {
  if (dep !== null && (dep.fileName.endsWith(".cts") || isCjsJsFile(dep, lowerer.program))) {
    lowerer.unsupported(
      "SC1090",
      call,
      `dynamic import of the program's own CommonJS module '${spec}' ` +
        "(its namespace comes from module.exports through Node's CJS lexer, " +
        "which has no compiled story — require it, or import it statically)",
    );
  }
  if (dep === null || lowerer.initNameOf.get(dep) === undefined) {
    lowerer.unsupported(
      "SC1090",
      call,
      `dynamic import of the program's own module '${spec}' ` +
        "(this module is not part of the compiled module graph)",
    );
  }
  // The call's type is Promise<typeof import(...)>, whose mapper carries the
  // canonical module namespace id. A bounded arm's type is a widened promise
  // with no moduleNs to read, so it falls back to the same spelling
  // moduleNamespaceIdOfType produces — the module's one identity either way.
  const mapped = lowerer.mapTypeOf(lowerer.typeOf(call));
  const inner: IrType & { kind: "moduleNs" } =
    mapped?.kind === "promise" && mapped.inner.kind === "moduleNs"
      ? mapped.inner
      : { kind: "moduleNs", moduleId: `file:${tsgoPath(resolve(dep.fileName))}` };
  return lowerStaticNamespaceImport(lowerer, call, inner, dep);
}

/** Builds a fresh native promise for a static module namespace. Source
 * modules run/await their guarded initializer after the mandatory hop;
 * builtins only take the hop and resolve their immortal token. A target
 * that has a checked-dynamic value instead of a namespace token passes it
 * as `resolveValue`. */
function lowerStaticNamespaceImport(
  lowerer: Lowerer,
  call: ts.CallExpression,
  ns: IrType,
  dep: ts.SourceFile | null = null,
  /** Statements the module's own load runs, after the import's hop. */
  loaded?: readonly IrStmt[],
  /** A checked-dynamic value to resolve instead of a namespace token. */
  resolveValue?: () => IrExpr,
): IrExpr {
  const loc = locOf(call);
  const resultT: IrType & { kind: "promise" } = { kind: "promise", inner: ns };
  const fnName = lowerer.closureName(loc, "_staticImport");
  const fnType: IrType & { kind: "func" } = { kind: "func", params: [], ret: resultT };
  const fnCtx = newFnCtx(true, null, fnType, ns);
  fnCtx.isAsync = true;
  lowerer.fnStack.push(fnCtx);
  try {
    const hop: IrExpr = {
      kind: "awaitExpr",
      value: {
        kind: "intrinsic",
        name: "promise.resolve",
        args: [],
        type: { kind: "promise", inner: VOID },
        loc,
      },
      type: VOID,
      loc,
    };
    const body: IrStmt[] = [{ kind: "exprStmt", expr: hop, loc }];
    if (dep !== null) appendStaticModuleInit(lowerer, dep, body, loc);
    if (loaded !== undefined) body.push(...loaded);
    let resolved: IrExpr;
    if (resolveValue !== undefined) resolved = resolveValue();
    else if (ns.kind === "moduleNs")
      // An import's namespace value is the ES module namespace object.
      resolved = { kind: "moduleNsRef", moduleId: ns.moduleId, type: ns, loc, esmNamespace: true };
    else
      throw new InternalCompilerError(
        "lowerer bug: static import target has no namespace or value",
      );
    body.push({ kind: "return", value: resolved, loc });
    const ctx = lowerer.ctx;
    lowerer.liftedFns.push({
      name: fnName,
      params: [],
      returnType: ns,
      locals: ctx.locals,
      captures: ctx.captures ?? [],
      body,
      async: true,
      loc,
    });
  } finally {
    lowerer.fnStack.pop();
  }
  return {
    kind: "callValue",
    callee: { kind: "closure", fnName, captures: [], type: fnType, loc },
    args: [],
    type: resultT,
    loc,
  };
}

/** Appends Node's lazy source-module link/evaluation work to a static
 * import helper. This is the native twin of dynNsBuilderOf's prelude. */
function appendStaticModuleInit(
  lowerer: Lowerer,
  dep: ts.SourceFile,
  body: IrStmt[],
  loc: IrExpr["loc"],
): void {
  const linkCrash = esmNamedImportLinkCrash(lowerer.program, dep);
  if (linkCrash !== null) {
    body.push({
      kind: "throw",
      value: {
        kind: "libCall",
        fn: "error.new",
        args: [{ kind: "strLit", value: linkCrash.message, type: STRING, loc }],
        type: { kind: "object", className: linkCrash.className },
        loc,
      },
      loc,
    });
    return;
  }
  const initName = lowerer.initNameOf.get(dep);
  if (initName === undefined)
    throw new InternalCompilerError("lowerer bug: static import target has no init");
  const isAsync = lowerer.asyncInitFiles.has(dep);
  if (dep === lowerer.entry && !isAsync) return;
  const initCall: IrExpr = {
    kind: "call",
    callee: initName,
    args: [],
    type: isAsync ? { kind: "promise", inner: VOID } : VOID,
    loc,
  };
  const cyclePromiseId = lowerer.asyncCyclePromiseOf.get(dep);
  if (isAsync && cyclePromiseId !== undefined) {
    body.push({ kind: "exprStmt", expr: initCall, loc });
    const promiseT: IrType = { kind: "promise", inner: VOID };
    body.push({
      kind: "exprStmt",
      expr: {
        kind: "awaitExpr",
        value: { kind: "varRef", localId: cyclePromiseId, type: promiseT, loc },
        type: VOID,
        loc,
      },
      loc,
    });
    return;
  }
  body.push({
    kind: "exprStmt",
    expr: isAsync ? { kind: "awaitExpr", value: initCall, type: VOID, loc } : initCall,
    loc,
  });
}

export function lowerStdlibMethodCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.PropertyAccessExpression,
): IrExpr | null {
  if (lowerer.chainBlocked(access, call)) return null;
  const name = access.name.text;
  const loc = locOf(call);
  // An island build (--dynamic) runs the remaining methods in the engine:
  // the receiver and arguments marshal in, the engine executes with JS-exact
  // semantics, and the result exits (validated) to the DECLARED static
  // return type, so no jsval leaks into the program's types.
  const finish = (receiver: IrExpr, entry: StdlibFnEntry): IrExpr => {
    const args = call.arguments.nodes.map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a));
    const result: IrExpr = {
      kind: "jsOp",
      op: "callMethod",
      name,
      args: [receiver, ...args],
      type: JSVAL,
      loc,
    };
    return { kind: "jsExit", value: result, type: entry.ret, loc };
  };
  // Supported native AbortSignal statics are handled before this generic
  // method path. A static build refuses forms that reach this point without
  // a lowering; an island build mints the signal with the engine's own
  // AbortSignal, which stays a HANDLE (its checker type, AbortSignal, maps
  // to jsval) so it can ride a RequestInit literal into fetch.
  {
    const sigMember = lowerer.stdlibGlobalMember(access, "AbortSignal");
    if (
      (sigMember === "timeout" || sigMember === "abort" || sigMember === "any") &&
      call.arguments.nodes.every((argument) => !ts.isSpreadElement(argument))
    ) {
      if (!lowerer.dynamic) lowerer.refuseUnsupportedApi(`'AbortSignal.${sigMember}'`, call);
      const args = call.arguments.nodes.map((a) => lowerer.jsvalIn(lowerer.lowerExpr(a), a));
      const signalGlobal: IrExpr = {
        kind: "jsOp",
        op: "globalGet",
        name: "AbortSignal",
        args: [],
        type: JSVAL,
        loc,
      };
      return {
        kind: "jsOp",
        op: "callMethod",
        name: sigMember,
        args: [signalGlobal, ...args],
        type: JSVAL,
        loc,
      };
    }
  }
  if (
    lowerer.stdlibGlobalMember(access, "ReadableStream") === "from" &&
    call.arguments.nodes.every((argument) => !ts.isSpreadElement(argument))
  ) {
    if (!lowerer.dynamic) lowerer.refuseUnsupportedApi("'ReadableStream.from'", call);
    const streamGlobal: IrExpr = {
      kind: "jsOp",
      op: "globalGet",
      name: "ReadableStream",
      args: [],
      type: JSVAL,
      loc,
    };
    return {
      kind: "jsOp",
      op: "callMethod",
      name: "from",
      args: [
        streamGlobal,
        ...call.arguments.nodes.map((argument) =>
          lowerer.jsvalIn(lowerer.lowerExpr(argument), argument),
        ),
      ],
      type: JSVAL,
      loc,
    };
  }
  const isMath = lowerer.stdlibGlobalMember(access, "Math") !== null;
  // Island builds (--dynamic, the browser target) lower the static numeric
  // Math calls their own way (lowerIslandBuildMathCall).
  if (isMath && (browserTarget() || lowerer.dynamic)) {
    const lowered = lowerIslandBuildMathCall(lowerer, call, name, loc);
    if (lowered !== null) return lowered;
  }
  // Static numeric Math calls precede the island path. The scalar methods
  // use their declared arity; min/max and hypot accept their variadic forms.
  const staticMath = isMath ? own(STATIC_MATH_FNS, name) : undefined;
  // A missing element (a hole bound by a loop, a local or field holding a
  // missing read, or the read itself) converts to NaN, ToNumber's answer
  // for undefined, instead of trusting the checker's number type. The
  // arguments are all evaluated before any converts (lowerToNumberArguments).
  const mathArgs = (
    nodes: readonly ts.Expression[],
    lowerOther?: (node: ts.Expression) => IrExpr | null,
  ) => lowerToNumberArguments(lowerer, nodes, lowerOther);
  const afterArguments = (stmts: IrStmt[], result: IrExpr): IrExpr =>
    stmts.length === 0 ? result : { kind: "seqExpr", stmts, result, type: result.type, loc };
  // Math.hypot, and Math.max/Math.min with a spread among other arguments
  // (`Math.max(...xs, 5)`): the arguments in order, spreads flattened, as
  // one number[] the runtime folds.
  if (
    staticMath &&
    (name === "hypot" ||
      ((name === "max" || name === "min") &&
        call.arguments.nodes.length > 1 &&
        call.arguments.nodes.some(ts.isSpreadElement)))
  ) {
    // A spread whose operand is not statically a number[] (a Map's or Set's
    // iterator, a generator, an untyped JS value) still contributes every
    // value its iteration yields: the argument list packs into one
    // checked-dynamic array in source order and the runtime folds it,
    // applying ToNumber to each value as Math.max/Math.min/Math.hypot do.
    const untypedSpread = call.arguments.nodes.some(
      (a) => ts.isSpreadElement(a) && !staticallyNumericArraySpread(lowerer, a.expression),
    );
    if (untypedSpread) {
      const { stmts, pack } = dynArgumentPack(lowerer, call.arguments.nodes, loc, { blame: call });
      const mode = name === "max" ? 0 : name === "min" ? 1 : 2;
      return afterArguments(stmts, {
        kind: "libCall",
        fn: "dyn.mathFoldMany",
        args: [pack(), numLit(mode, loc)],
        type: F64,
        loc,
      });
    }
    const { stmts, values: elems } = mathArgs(call.arguments.nodes, (a) =>
      ts.isSpreadElement(a) ? lowerer.lowerExprExpecting(a.expression, arrayOf(F64)) : null,
    );
    const spreads = call.arguments.nodes.flatMap((a, i) => (ts.isSpreadElement(a) ? [i] : []));
    const packed: IrExpr = {
      kind: "arrayLit",
      elems,
      ...(spreads.length > 0 ? { spreads } : {}),
      type: arrayOf(F64),
      loc,
    };
    const fn = name === "max" ? "math.maxArr" : name === "min" ? "math.minArr" : staticMath.fn;
    return afterArguments(stmts, { kind: "libCall", fn, args: [packed], type: F64, loc });
  }
  if (staticMath && call.arguments.nodes.every((a) => !ts.isSpreadElement(a))) {
    // Math.max/Math.min at ANY plain arity — Node's are variadic. The
    // spec's reduction is a left fold of the same NaN-poisoning
    // ±0-ordered scalar compare the two-arg form lowers to, so n
    // arguments nest n-1 scalar calls (arguments still evaluate left to
    // right, before any compare that involves them). One argument is
    // the value itself (every argument here is number-typed, so the
    // spec's ToNumber is the identity — NaN included), and zero
    // arguments are the fold's seed: -Infinity for max, +Infinity for
    // min, exactly Node.
    if (name === "max" || name === "min") {
      if (call.arguments.nodes.length === 0) {
        return { kind: "numLit", value: name === "max" ? -Infinity : Infinity, type: F64, loc };
      }
      const { stmts, values: args } = mathArgs(call.arguments.nodes);
      let acc = args[0]!;
      for (let i = 1; i < args.length; i++) {
        acc = { kind: "libCall", fn: staticMath.fn, args: [acc, args[i]!], type: F64, loc };
      }
      return afterArguments(stmts, acc);
    }
    if (call.arguments.nodes.length === staticMath.arity) {
      const { stmts, values: args } = mathArgs(call.arguments.nodes);
      return afterArguments(stmts, { kind: "libCall", fn: staticMath.fn, args, type: F64, loc });
    }
  }
  // `Math.max(...xs)` / `Math.min(...xs)` over a number[]: a STATIC
  // runtime fold (NaN poisons and ±0 follows JS ordering). Mixed
  // spread/positional argument lists pack into one array above.
  if (
    isMath &&
    (name === "max" || name === "min") &&
    call.arguments.nodes.length === 1 &&
    ts.isSpreadElement(call.arguments.nodes[0]!)
  ) {
    const spread = call.arguments.nodes[0]! as ts.SpreadElement;
    let src = lowerer.lowerExpr(spread.expression);
    // JavaScript array call results retain checked storage so aliases stay
    // shared. This read-only fold can extract the inferred numeric array.
    if (src.type.kind === "dyn") {
      const inferred = lowerer.mapTypeOf(lowerer.typeOf(spread.expression));
      if (inferred?.kind === "array" && inferred.elem.kind === "f64") {
        src = lowerer.coerceInto(spread.expression, src, inferred);
      }
    }
    // A generator, or a class whose [Symbol.iterator] is a generator
    // method, drains into the number[] the fold reads.
    src = classGeneratorIterable(lowerer, src) ?? src;
    if (src.type.kind === "generator") src = generatorDrain(lowerer, src, F64, loc) ?? src;
    // An untyped iterable (`Math.min(...caps.map(f))` in JavaScript): the
    // runtime packs its values and folds their ToNumber like Node. V8 names
    // a null or undefined source by its text, calls as `f(...)`.
    if (src.type.kind === "dyn") {
      const what = ts.isCallExpression(spread.expression)
        ? `${ts.getTextOfNode(spread.expression.expression)}(...)`
        : ts.getTextOfNode(spread.expression);
      return {
        kind: "libCall",
        fn: "dyn.mathFold",
        args: [
          src,
          { kind: "boolLit", value: name === "max", type: BOOL, loc },
          { kind: "strLit", value: what, type: STRING, loc },
        ],
        type: F64,
        loc,
      };
    }
    // A fixed number tuple spreads as its positions: Node walks the
    // tuple's own array, and every position is already a number, so the
    // fold is the plain variadic form (arguments convert like any other
    // number position — an all-f64 tuple needs no ToNumber at all). The
    // receiver is bound once, then each slot is read in order.
    const tupleShape =
      src.type.kind === "record" && lowerer.isArrayValueType(src.type)
        ? lowerer.shapes.get(src.type.shapeId)
        : undefined;
    if (tupleShape?.fields.every((f) => f.type.kind === "f64")) {
      const srcType = src.type;
      const fields = [...tupleShape.fields].sort((a, b) => Number(a.name) - Number(b.name));
      const stmts: IrStmt[] = [];
      let recv = src;
      if (!isSafeToRepeat(src)) {
        const temp = lowerer.declareHiddenLocal("%tupleSpread", src.type);
        stmts.push({ kind: "varDecl", localId: temp.id, init: src, loc });
        recv = { kind: "varRef", localId: temp.id, type: src.type, loc };
      }
      const shapeId = (srcType as IrType & { kind: "record" }).shapeId;
      const values = fields.map((f): IrExpr => ({
        kind: "recordGet",
        obj: recv,
        shapeId,
        field: f.name,
        type: f.type,
        loc,
      }));
      // No positions is the fold's seed, exactly the zero-argument call.
      if (values.length === 0) {
        const seed: IrExpr = {
          kind: "numLit",
          value: name === "max" ? -Infinity : Infinity,
          type: F64,
          loc,
        };
        return afterArguments(stmts, seed);
      }
      const fn = name === "max" ? "math.max" : "math.min";
      let acc = values[0]!;
      for (let i = 1; i < values.length; i++) {
        acc = { kind: "libCall", fn, args: [acc, values[i]!], type: F64, loc };
      }
      return afterArguments(stmts, acc);
    }
    if (src.type.kind !== "array" || src.type.elem.kind !== "f64") {
      lowerer.unsupported(
        "SC1090",
        spread,
        `spreading '${lowerer.fmt(src.type)}' into Math.${name} ` +
          "(only a number[] or a fixed-length numeric tuple spreads)",
      );
    }
    return {
      kind: "libCall",
      fn: name === "max" ? "math.maxArr" : "math.minArr",
      args: [src],
      type: F64,
      loc,
    };
  }
  const mathFn = isMath ? own(STDLIB_SURFACE.math.fns, name) : undefined;
  if (mathFn && call.arguments.nodes.length === mathFn.args.length) {
    if (!lowerer.dynamic) lowerer.refuseUnsupportedApi(`'Math.${name}'`, call);
    return finish({ kind: "jsOp", op: "globalGet", name: "Math", args: [], type: JSVAL, loc }, mathFn);
  }
  const kind = lowerer.mapTypeOf(lowerer.typeOf(access.expression))?.kind;
  const entry =
    kind === "f64"
      ? own(STDLIB_SURFACE.number, name)
      : kind === "string"
        ? own(STDLIB_SURFACE.string, name)
        : undefined;
  // The native host (hostHandles with native dyn) also takes a call that
  // passes fewer arguments than declared: the compiled library answers it.
  const fewerOnNativeHost =
    hostHandlesEnabled() && nativeDyn() && call.arguments.nodes.length < (entry?.args.length ?? 0);
  if (!entry || (call.arguments.nodes.length !== entry.args.length && !fewerOnNativeHost)) return null;
  if (!lowerer.isStdlibMember(access)) return null;
  if (!lowerer.dynamic) {
    lowerer.refuseUnsupportedApi(`'.${name}()' on ${kind === "f64" ? "numbers" : "strings"}`, call);
  }
  // Native host: the page has no Number/String prototype to run the method
  // on; the compiled library answers (the dyn method call on the primitive).
  if (hostHandlesEnabled() && nativeDyn()) {
    const recv = lowerer.coerceToExpected(lowerer.lowerExpr(access.expression), DYN);
    const args = dynCallArgs(lowerer, call);
    const result: IrExpr = {
      kind: "dynInvoke",
      recv,
      method: name,
      calleeName: ts.getTextOfNode(access),
      args,
      type: DYN,
      loc,
    };
    return lowerer.coerceInto(call, result, entry.ret);
  }
  return finish(lowerer.jsvalIn(lowerer.lowerExpr(access.expression), access.expression), entry);
}

/** The static numeric Math calls of an island build (--dynamic, the browser
 * target): an argument may be an island handle (jsval), and the browser
 * lanes fold with their own runtime calls. Every argument evaluates first;
 * then each untyped one converts by ToNumber in order (undefined is NaN,
 * null and false 0, a string its number, an object its valueOf), never by
 * the checked number cast, as Math's functions do. Null where the call is
 * not one of these forms (lowerStdlibMethodCall goes on). */
function lowerIslandBuildMathCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  name: string,
  loc: SrcLoc,
): IrExpr | null {
  const argNodes = call.arguments.nodes;
  const staticMath = own(STATIC_MATH_FNS, name);
  const untypedNumber = (a: ts.Expression): boolean => {
    const type = lowerer.typeOf(a),
      mapped = lowerer.mapTypeOf(type);
    // JavaScript may pass anything here; TypeScript only what its checker calls a number or untyped.
    if (isJsSourceFile(ts.getSourceFileOfNode(a)))
      return mapped?.kind !== "f64" || readsUntypedResult(lowerer.checker, a);
    return mapped?.kind === "dyn" || mapped?.kind === "jsval";
  };
  const numberArgs = (): { stmts: IrStmt[]; args: IrExpr[] } => {
    const untyped = argNodes.map(untypedNumber);
    if (!untyped.some(Boolean))
      return { stmts: [], args: argNodes.map((a) => lowerer.lowerExprExpecting(a, F64)) };
    const stmts: IrStmt[] = [];
    const held = argNodes.map((a, i) => {
      const v = untyped[i] ? lowerer.lowerExpr(a) : lowerer.lowerExprExpecting(a, F64);
      const local = lowerer.declareHiddenLocal("%mathArg", v.type);
      stmts.push({ kind: "varDecl", localId: local.id, init: v, loc: v.loc });
      return { local, type: v.type };
    });
    const args = held.map(({ local, type }, i): IrExpr => {
      const ref: IrExpr = { kind: "varRef", localId: local.id, type, loc };
      return untyped[i]
        ? {
            kind: "libCall",
            fn: "dyn.toNumberCoerce",
            args: [lowerer.coerceInto(argNodes[i]!, ref, DYN)],
            type: F64,
            loc,
          }
        : lowerer.coerceInto(argNodes[i]!, ref, F64);
    });
    // The conversions run in order after every argument: each into its own local.
    const converted = args.map((arg) => {
      const local = lowerer.declareHiddenLocal("%mathNum", F64);
      stmts.push({ kind: "varDecl", localId: local.id, init: arg, loc });
      return { kind: "varRef", localId: local.id, type: F64, loc } as IrExpr;
    });
    return { stmts, args: converted };
  };
  const withStmts = (stmts: IrStmt[], result: IrExpr): IrExpr =>
    stmts.length ? { kind: "seqExpr", stmts, result, type: F64, loc } : result;
  /** One list of the numbers in `held` (values, and lists to spread), each
   * untyped value converted by ToNumber in order, and the function over it. */
  const overNumbers = (
    stmts: IrStmt[],
    held: readonly { value: IrExpr; spread: boolean }[],
    fn: Extract<IrExpr, { kind: "libCall" }>["fn"],
  ): IrExpr => {
    const numbers = lowerer.declareHiddenLocal("%mathNumbers", arrayOf(F64));
    const ref: IrExpr = { kind: "varRef", localId: numbers.id, type: arrayOf(F64), loc };
    stmts.push({
      kind: "varDecl",
      localId: numbers.id,
      init: { kind: "arrayLit", elems: [], type: arrayOf(F64), loc },
      loc,
    });
    const push = (value: IrExpr): IrStmt => ({
      kind: "exprStmt",
      loc,
      expr: {
        kind: "arrIntrinsic",
        method: "push",
        receiver: ref,
        type: F64,
        loc,
        args: [
          value.type.kind === "dyn"
            ? { kind: "libCall", fn: "dyn.toNumberCoerce", args: [value], type: F64, loc }
            : value,
        ],
      },
    });
    for (const { value, spread } of held) {
      if (!spread) {
        stmts.push(push(value));
        continue;
      }
      const at = lowerer.declareHiddenLocal("%mathIndex", F64);
      at.mutable = true;
      const atRef: IrExpr = { kind: "varRef", localId: at.id, type: F64, loc };
      const [length, element]: [IrExpr, IrExpr] =
        value.type.kind === "dyn"
          ? [
              { kind: "libCall", fn: "dyn.arrLen", args: [value], type: F64, loc },
              {
                kind: "libCall",
                fn: browserTarget() ? "dyn.arrayIndexGet" : "dyn.arrAt",
                args: [value, atRef],
                type: DYN,
                loc,
              },
            ]
          : [
              { kind: "arrIntrinsic", method: "length", receiver: value, args: [], type: F64, loc },
              { kind: "arrayGet", arr: value, index: atRef, type: F64, loc },
            ];
      stmts.push(
        { kind: "varDecl", localId: at.id, init: { kind: "numLit", value: 0, type: F64, loc }, loc },
        {
          kind: "while",
          loc,
          cond: { kind: "bin", op: "<", left: atRef, right: length, type: BOOL, loc },
          body: [
            push(element),
            {
              kind: "assign",
              localId: at.id,
              value: {
                kind: "bin",
                op: "+",
                left: atRef,
                right: { kind: "numLit", value: 1, type: F64, loc },
                type: F64,
                loc,
              },
              loc,
            },
          ],
        },
      );
    }
    return {
      kind: "seqExpr",
      stmts,
      type: F64,
      loc,
      result: { kind: "libCall", fn, args: [ref], type: F64, loc },
    };
  };
  /** The values an untyped source spreads: the iterator protocol collects every one first. */
  const collected = (source: IrExpr): IrExpr =>
    lowerCheckedArrayFrom(lowerer, source, loc, undefined, undefined, false, {
      kind: "strLit",
      value: "",
      type: STRING,
      loc,
    });
  const hold = (stmts: IrStmt[], value: IrExpr): IrExpr => {
    const local = lowerer.declareHiddenLocal("%mathArg", value.type);
    stmts.push({ kind: "varDecl", localId: local.id, init: value, loc });
    return { kind: "varRef", localId: local.id, type: value.type, loc };
  };
  // A spread among the arguments and an untyped one, where the compiled
  // program holds untyped values itself (native dyn): every argument
  // evaluates before the first converts.
  if (
    staticMath &&
    (name === "hypot" || name === "max" || name === "min") &&
    argNodes.some((a) => ts.isSpreadElement(a)) &&
    nativeDyn()
  ) {
    const untypedList = (list: ts.Expression): boolean => {
      const type = lowerer.typeOf(list),
        mapped = lowerer.mapTypeOf(type);
      return (
        mapped?.kind === "dyn" ||
        (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0 ||
        (isJsSourceFile(ts.getSourceFileOfNode(list)) &&
          !(mapped?.kind === "array" && mapped.elem.kind === "f64"))
      );
    };
    if (
      argNodes.some((a) => (ts.isSpreadElement(a) ? untypedList(a.expression) : untypedNumber(a)))
    ) {
      const stmts: IrStmt[] = [];
      const held = argNodes.map((a) => {
        if (!ts.isSpreadElement(a)) {
          return {
            value: hold(
              stmts,
              untypedNumber(a)
                ? lowerer.coerceInto(a, lowerer.lowerExpr(a), DYN)
                : lowerer.lowerExprExpecting(a, F64),
            ),
            spread: false,
          };
        }
        const list: IrExpr = untypedList(a.expression)
          ? collected(lowerer.coerceInto(a.expression, lowerer.lowerExpr(a.expression), DYN))
          : {
              kind: "arrayLit",
              elems: [lowerer.lowerExprExpecting(a.expression, arrayOf(F64))],
              spreads: [0],
              type: arrayOf(F64),
              loc,
            };
        return { value: hold(stmts, list), spread: true };
      });
      return overNumbers(
        stmts,
        held,
        name === "hypot" ? staticMath.fn : name === "max" ? "math.maxArr" : "math.minArr",
      );
    }
  }
  if (staticMath && name === "hypot") {
    if (argNodes.every((a) => !ts.isSpreadElement(a))) {
      const { stmts, args } = numberArgs();
      return withStmts(stmts, {
        kind: "libCall",
        fn: staticMath.fn,
        args: [{ kind: "arrayLit", elems: args, type: arrayOf(F64), loc }],
        type: F64,
        loc,
      });
    }
    const elems = argNodes.map((a) =>
      ts.isSpreadElement(a)
        ? lowerer.lowerExprExpecting(a.expression, arrayOf(F64))
        : lowerer.lowerExprExpecting(a, F64),
    );
    const spreads = argNodes.flatMap((a, i) => (ts.isSpreadElement(a) ? [i] : []));
    const packed: IrExpr = {
      kind: "arrayLit",
      elems,
      ...(spreads.length > 0 ? { spreads } : {}),
      type: arrayOf(F64),
      loc,
    };
    return { kind: "libCall", fn: staticMath.fn, args: [packed], type: F64, loc };
  }
  if (staticMath && argNodes.every((a) => !ts.isSpreadElement(a))) {
    // Math.max/Math.min at ANY plain arity — Node's are variadic: a left
    // fold of the scalar compare (arguments evaluate left to right, before
    // any compare that involves them); zero arguments are the fold's seed.
    if (name === "max" || name === "min") {
      if (argNodes.length === 0) {
        return { kind: "numLit", value: name === "max" ? -Infinity : Infinity, type: F64, loc };
      }
      const { stmts, args } = numberArgs();
      // (alone it is converted to a number all the same: a number slot that holds undefined answers NaN)
      let acc: IrExpr =
        args.length === 1 && nativePageWithoutEngine()
          ? { kind: "libCall" as const, fn: "num.canon" as const, args, type: F64, loc }
          : args[0]!;
      for (let i = 1; i < args.length; i++) {
        acc = { kind: "libCall", fn: staticMath.fn, args: [acc, args[i]!], type: F64, loc };
      }
      return withStmts(stmts, acc);
    }
    if (argNodes.length === staticMath.arity) {
      const { stmts, args } = numberArgs();
      return withStmts(stmts, { kind: "libCall", fn: staticMath.fn, args, type: F64, loc });
    }
  }
  // `Math.max(...xs)` / `Math.min(...xs)` over a number[]: a STATIC runtime
  // fold (JS-exact: NaN poisons, ±0 order by the JS rules, the empty array
  // yields ∓Infinity like the zero-arg calls).
  if (
    (name === "max" || name === "min") &&
    argNodes.length === 1 &&
    ts.isSpreadElement(argNodes[0]!)
  ) {
    const spread = argNodes[0]! as ts.SpreadElement;
    let src = lowerer.lowerExpr(spread.expression);
    // JavaScript array call results retain checked storage so aliases stay
    // shared. This read-only fold can extract the inferred numeric array.
    if (src.type.kind === "dyn") {
      const inferred = lowerer.mapTypeOf(lowerer.typeOf(spread.expression));
      if (inferred?.kind === "array" && inferred.elem.kind === "f64") {
        src = lowerer.coerceInto(spread.expression, src, inferred);
      }
    }
    // A generator object or class iterable spreads through the checked iterator protocol too.
    if (nativeDyn() && (src.type.kind === "generator" || lowerer.isIterableObject(src.type)))
      src = lowerer.coerceInto(spread.expression, src, DYN);
    // Native dyn: an untyped source spreads as JS does (the iterator
    // protocol collects every value first), then each value takes ToNumber
    // in order, then the fold.
    if (src.type.kind === "dyn" && nativeDyn()) {
      const stmts: IrStmt[] = [],
        value = hold(stmts, collected(src));
      return overNumbers(stmts, [{ value, spread: true }], name === "max" ? "math.maxArr" : "math.minArr");
    }
    // A numeric tuple (`Math.max(...emitter.colour)` of a `[number, number, number]`) rebuilds as a number[] first.
    if (src.type.kind === "record" && lowerer.shapes.get(src.type.shapeId)?.tuple === true)
      src = lowerer.widthCoerce(src, arrayOf(F64)) ?? src;
    if (src.type.kind !== "array" || src.type.elem.kind !== "f64") {
      lowerer.unsupported(
        "SC1090",
        spread,
        `spreading '${lowerer.fmt(src.type)}' into Math.${name} (only a number[] spreads)`,
      );
    }
    return {
      kind: "libCall",
      fn: name === "max" ? "math.maxArr" : "math.minArr",
      args: [src],
      type: F64,
      loc,
    };
  }
  // Mixed positional/spread argument lists (`Math.max(0, ...xs)`): the same
  // packed-array form hypot uses (spread elements flatten in order, every
  // argument evaluates left to right before the fold), then the static fold.
  if ((name === "max" || name === "min") && argNodes.some((a) => ts.isSpreadElement(a))) {
    const elems = argNodes.map((a) =>
      ts.isSpreadElement(a)
        ? lowerer.lowerExprExpecting(a.expression, arrayOf(F64))
        : lowerer.lowerExprExpecting(a, F64),
    );
    const spreads = argNodes.flatMap((a, i) => (ts.isSpreadElement(a) ? [i] : []));
    const packed: IrExpr = { kind: "arrayLit", elems, spreads, type: arrayOf(F64), loc };
    return {
      kind: "libCall",
      fn: name === "max" ? "math.maxArr" : "math.minArr",
      args: [packed],
      type: F64,
      loc,
    };
  }
  return null;
}

/** Whether a call-argument spread operand is statically a `number[]` (or a
 * numeric tuple): the element type is known, so the array a spread builds
 * needs no checked conversion. Every other operand — a Map's or Set's
 * iterator, a generator, an untyped JavaScript value — takes the
 * checked-dynamic pack path, where its iteration feeds ToNumber. */
function staticallyNumericArraySpread(lowerer: Lowerer, node: ts.Expression): boolean {
  const type = lowerer.mapTypeOf(lowerer.typeOf(node));
  if (type?.kind === "array") return type.elem.kind === "f64";
  if (type?.kind !== "record") return false;
  const shape = lowerer.shapes.get(type.shapeId);
  return shape?.tuple === true && shape.fields.every((field) => field.type.kind === "f64");
}

export function lowerMathProperty(
  lowerer: Lowerer,
  expr: ts.PropertyAccessExpression,
): IrExpr | null {
  const member = lowerer.stdlibGlobalMember(expr, "Math");
  if (member === null) return null;
  const loc = locOf(expr);
  const value = mathMemberValue(lowerer, member, loc);
  if (value !== null) return value;
  const propType = own(STDLIB_SURFACE.math.props, member);
  if (propType !== undefined) {
    if (lowerer.dynamic) {
      const math: IrExpr = { kind: "jsOp", op: "globalGet", name: "Math", args: [], type: JSVAL, loc };
      const read: IrExpr = { kind: "jsOp", op: "getProp", name: member, args: [math], type: JSVAL, loc };
      return { kind: "jsExit", value: read, type: propType, loc };
    }
    lowerer.refuseUnsupportedApi(`'Math.${member}'`, expr);
  }
  if (
    own(STDLIB_SURFACE.math.fns, member) !== undefined ||
    own(STATIC_MATH_FNS, member) !== undefined
  ) {
    lowerer.unsupported("SC1090", expr, `Math methods as values (call '${member}' directly)`);
  }
  return null; // declared-but-untabled members fall through generically
}

/** The value of the Math member `member`: a constant, or the interned
 * native function value of a Math function. Null for other members. */
export function mathMemberValue(lowerer: Lowerer, member: string, loc: SrcLoc): IrExpr | null {
  const staticValue = own(STATIC_MATH_PROPS, member);
  if (staticValue !== undefined) {
    return { kind: "numLit", value: staticValue, type: F64, loc };
  }
  const native = own(STATIC_MATH_FNS, member);
  if (!native) return null;
  if (member === "min" || member === "max" || member === "hypot")
    return lowerer.lowerNativeCallableValue(
      {
        fn: member === "min" ? "math.minArr" : member === "max" ? "math.maxArr" : "math.hypotArr",
        params: [arrayOf(F64)],
        result: F64,
        valueParams: [{ mode: "rest", type: F64 }],
        valueLength: 2,
      },
      `Math.${member}`,
      loc,
    );
  const params = Array.from({ length: native.arity }, () => F64);
  return lowerer.lowerNativeCallableValue(
    {
      fn: native.fn,
      params,
      result: F64,
      valueParams: params.map((type) => ({ mode: "required", type })),
    },
    `Math.${member}`,
    loc,
  );
}

/** The npm package a type is declared by ("commander", "@scope/pkg"),
 * or null when the type isn't package-declared. Union parts are searched
 * too: `string | Command` fails mapping as a whole, but the blame (and
 * the --dynamic attribution) belongs to the package-declared part. */
export function npmPackageOf(lowerer: Lowerer, type: ts.Type): string | null {
  const pkg = lowerer.npmPackageOfSymbol(type.getAliasSymbol() ?? type.getSymbol());
  if (pkg) return pkg;
  if (type.isUnionType()) {
    for (const part of ts.constituentTypes(type)) {
      const partPkg = lowerer.npmPackageOf(part);
      if (partPkg) return partPkg;
    }
  }
  return null;
}

export function npmMemberFence(lowerer: Lowerer, access: ts.PropertyAccessExpression): void {
  // An island build (--dynamic) reads a package member in the engine.
  if (lowerer.dynamic) return;
  // A member read on a package-declared DATA shape (an interface, type
  // alias or mapped type a declarations-only package spells) reads data the
  // program itself holds — the request object a handler receives, a params
  // bag, a query object. The mapper already widens such a shape to the
  // checked-dynamic value when its structural rules cannot map it, so the
  // read has a representation even though the package ships no code. Only a
  // package VALUE shape (a class, a merged value declaration) has nothing
  // to read from without that package's implementation.
  const ctx = {
    isStdlibFile: (sf: ts.SourceFile) => lowerer.isStdlibFile(sf),
    isExternalTypeFile: lowerer.isExternalTypeFile,
  };
  const receiverType = lowerer.typeOf(access.expression);
  if (packageTypeIsData(receiverType, ctx)) return;
  let pkg = lowerer.npmPackageOf(receiverType);
  if (pkg === null) {
    // The receiver's type is the program's own (a spread copy, an
    // intersection with a local shape, a `Pick`) and only the member's
    // declaration is a package's. The same data test, asked of the shape
    // that declares the member: a data shape's member is data the program
    // holds, a value shape's member still has nothing to read from.
    const member = lowerer.checker.getSymbolAtLocation(access.name);
    // A member a package declares inside `declare global` (reflect-metadata's
    // metadata API on Reflect, for one) is a GLOBAL, not a package value: its
    // runtime home is the global object the program's own modules mutate, so
    // it has a representation without the package's implementation.
    const globalAugmentationMember =
      member !== undefined &&
      member.declarations !== undefined &&
      member.declarations.length > 0 &&
      member.declarations.every((declaration) => {
        for (
          let node: ts.Node | undefined = declaration.parent;
          node !== undefined;
          node = node.parent
        )
          if (
            ts.isModuleDeclaration(node) &&
            ts.isIdentifier(node.name) &&
            node.name.text === "global"
          )
            return true;
        return false;
      });
    if (globalAugmentationMember) return;
    pkg = lowerer.npmPackageOfSymbol(member);
    if (pkg !== null && member && packageMemberIsData(member, lowerer.checker, ctx)) return;
  }
  if (!pkg) return;
  lowerer.pushDiag(unsupportedPackageValueDiag(pkg, locOf(access)));
  throw new PoisonError();
}

/** The npm package a SYMBOL is declared by, or null. The symbol half of
 * npmPackageOf, also asked directly for import-alias bindings (whose
 * aliased symbol is the package's export). */
export function npmPackageOfSymbol(lowerer: Lowerer, sym: ts.Symbol | undefined): string | null {
  const decls = sym ? sym.declarations : undefined;
  if (!decls || decls.length === 0) return null;
  if (!decls.every((d) => lowerer.isNpmFile(ts.getSourceFileOfNode(d)))) return null;
  return npmPackageNameOf(ts.getSourceFileOfNode(decls[0]!).fileName);
}

/** True iff the checker's type for this node maps to jsval ('any') —
   * the island test in front of every engine-op lowering (receivers,
   * callees, assignment targets). ALSO true for an identifier bound to an
   * island-HANDLE local whose declared type says otherwise (`const {
   * readFileSync } = await import("fs")` — the binding's declared
   * function/Buffer type never held the value; the handle is the value's
   * only story), so its uses dispatch to engine ops instead of
   * re-reporting the declared type. The one exclusion is promise-mapped
   * declared types: a package promise held as a handle keeps its existing
   * checker-driven dispatch (the await/.catch bridge lowerings own it). */
  export function isIslandExpr(lowerer: Lowerer, node: ts.Expression): boolean {
    // Static builds cannot contain island handles. Avoid mapping entire
    // receiver/callee types (and their checker RPCs) just to prove that.
    if (!lowerer.dynamic) return false;
    // A member of a compiled text codec (scriptc-overrides.d.ts): the method lib.dom declares is the codec's own
    // surface, lowered by lowerTextCodecCall, not a page function.
    if (ts.isPropertyAccessExpression(node) && !isIslandExpr(lowerer, node.expression)) {
      const member = lowerer.checker.getSymbolAtLocation(node.name);
      if (member && isCompiledCodecMember(lowerer, member)) return false;
    }
    const mapped = lowerer.mapTypeOf(lowerer.typeOf(node));
    if (mapped?.kind === "jsval") return true;
    if (mapped?.kind !== "promise" && ts.isIdentifier(node)) {
      const local = lowerer.peekLocal(node);
      if (local?.type.kind === "jsval") return true;
      // File-scope handle bindings (a module global slotted jsval by the
      // island-pattern or unchecked-overload rules) take the same rule as
      // locals: the handle is the value's only story.
      if (!local && lowerer.globalOf(node)?.type.kind === "jsval") return true;
    }
    return false;
  }
/** Marshal a static value into the island (--dynamic): primitives by
 * value, JSON-safe composites as a deep copy (the documented aliasing
 * divergence). Values with no island representation — closures, class
 * instances, promises, un-validated 'unknown' — are rejected with the
 * boundary message. */
/** The call-time deferral of a FUNC-value island crossing in a JS
 * source: captures the just-recorded diagnostic into the runtime-fence
 * ledger and answers a marshaled host closure that THROWS it when
 * invoked — building the value compiles; only a call through the
 * island stops the run. Null (caller rethrows) outside the JS deferral
 * gate: TypeScript sources, probe mode, ICEs. */
export function islandFuncValueFence(
  lowerer: Lowerer,
  diagsBefore: number,
  node: ts.Node,
): IrExpr | null {
  if (!isJsSourceFile(node.getSourceFile())) return null;
  const fence = lowerer.deferToRuntimeFence(diagsBefore, node, {
    kind: "closure",
    name: () => lowerer.closureName(locOf(node), "_islfence"),
    returnType: VOID,
    type: { kind: "func", params: [], ret: VOID },
  });
  if (!fence) return null;
  return {
    kind: "jsMarshal",
    value: fence,
    type: JSVAL,
    loc: fence.loc,
  };
}


  /** The typed-array kinds lib.dom spells with a buffer type argument. */
  const VIEW_TYPE_NAMES = new Set(["ArrayBufferView", "DataView", "Uint8Array", "Uint8ClampedArray", "Int8Array", "Uint16Array", "Int16Array",
    "Uint32Array", "Int32Array", "Float16Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array"]);
  /** Page methods that WRITE into the array they are handed, at once, and answer nothing, where the declared parameter
   * admits only ArrayBuffer-backed views: the page writes into a copy, which is copied back (lowerPageWriteBackCall). */
  const WRITE_BACK = new Set(["AnalyserNode.getByteFrequencyData", "AnalyserNode.getByteTimeDomainData",
    "AnalyserNode.getFloatFrequencyData", "AnalyserNode.getFloatTimeDomainData", "AudioBuffer.copyFromChannel",
    "BiquadFilterNode.getFrequencyResponse", "IIRFilterNode.getFrequencyResponse"]);
  const WRITE_BACK_NAMES = new Set([...WRITE_BACK].map((name) => name.slice(name.indexOf(".") + 1)));
  /** The same, but answering the array or writing later: a copy would take the write, so a compiled typed array there is
   * refused (a project decision, 2026-10-19). */
  const WRITE_INTO_UNSHARED = new Set([...WRITE_BACK, "Crypto.getRandomValues", "ReadableStreamBYOBReader.read"]);

  /** Whether the page position `node` flows into admits only ArrayBuffer-backed views: lib.dom's BufferSource
   * (`ArrayBufferView<ArrayBuffer> | ArrayBuffer`, WebIDL without [AllowShared]) and the typed arrays it spells with
   * `<ArrayBuffer>`. A position that also admits a view over any buffer (`ArrayBufferLike`, `AllowSharedBufferSource`,
   * `SharedArrayBuffer`) takes the module memory's view as it is. */
  function pageWantsUnsharedView(lowerer: Lowerer, node: ts.Node, elements = false): boolean {
    const checker = lowerer.checker;
    let declared = ts.isExpression(node) ? checker.getContextualType(node) ?? (ts.isAsExpression(node) ? lowerer.typeOf(node) : undefined) : undefined;
    // A call argument answers to the parameter as DECLARED: a generic parameter's contextual type is instantiated from
    // the argument itself (`getRandomValues<T extends ArrayBufferView | null>(array: T)` sees Uint8Array<ArrayBuffer>
    // for a fresh array), so the type parameter's constraint decides.
    const call = node.parent;
    if (call && (ts.isCallExpression(call) || ts.isNewExpression(call)) && (call.arguments?.nodes ?? []).includes(node as ts.Expression)) {
      const signature = checker.getResolvedSignature(call);
      const declaration = signature ? checker.signatureDeclaration(signature) : undefined;
      const index = (call.arguments?.nodes ?? []).indexOf(node as ts.Expression);
      const parameter = declaration && ts.isFunctionLike(declaration) ? declaration.parameters.nodes[Math.min(index, declaration.parameters.nodes.length - 1)] : undefined;
      if (parameter?.type && !parameter.dotDotDotToken && declaration && ts.isFunctionLike(declaration)) {
        const written = parameter.type;
        const typeParameter = ts.isTypeReferenceNode(written) && ts.isIdentifier(written.typeName)
          ? declaration.typeParameters?.nodes.find((tp) => tp.name.text === (written.typeName as ts.Identifier).text) : undefined;
        // An unconstrained type parameter admits any view: no copy.
        declared = typeParameter ? (typeParameter.constraint ? checker.getTypeAtLocation(typeParameter.constraint) : undefined)
          : checker.getTypeAtLocation(written);
      }
    }
    if (!declared || (declared.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) return false;
    // An array position (`new Blob(parts: BlobPart[])`): its elements are the views.
    if (elements) {
      if (!checker.isArrayType(declared)) return false;
      declared = checker.getTypeArguments(declared as ts.TypeReference)[0];
      if (!declared) return false;
    }
    let unsharedOnly = false;
    for (const part of declared.isUnionType() ? ts.constituentTypes(declared) : [declared]) {
      const symbol = part.getSymbol();
      if (!symbol || !lowerer.isStdlibSymbol(symbol)) continue;
      // `BufferSource | SharedArrayBuffer`, as @webgpu/types writes [AllowShared]: a buffer that is shared, so views of one too.
      if (symbol.name === "SharedArrayBuffer") return false;
      if (!VIEW_TYPE_NAMES.has(symbol.name)) continue;
      const buffer = checker.getTypeArguments(part as ts.TypeReference)[0];
      // A view over a SharedArrayBuffer (or any buffer) is admitted: no copy.
      if (!buffer || buffer.isUnionType() || buffer.getSymbol()?.name !== "ArrayBuffer") return false;
      unsharedOnly = true;
    }
    return unsharedOnly;
  }

  /** The first argument of `postMessage(…)` or `x.postMessage(…)` under native any on the native page lane: it crosses by
   * reference, and the host reads the message itself, where a copy made of host objects would lose shared references and
   * not end on a cycle. */
  function isPostedMessage(node: ts.Node): boolean {
    if (!nativePageWithoutEngine() || !nativeAnyEnabled()) return false;
    const call = node.parent;
    if (call === undefined || !ts.isCallExpression(call) || call.arguments.nodes[0] !== node) return false;
    const callee = call.expression;
    return (ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : "") === "postMessage";
  }

  /** Native any on the native page lane: the value a member write gives a page object (`window.state = obj`,
   * `el[key] = fiber`), which crosses by reference as untyped code's own writes do (the runtime's hi_dynjs_key_set): the
   * member keeps the object itself, and reading it back answers it. A member the page owns reads a copy as data. And
   * an operand of an equality with a page value. */
  function isPageMemberWrite(node: ts.Node): boolean {
    if (!nativePageWithoutEngine() || !nativeAnyEnabled()) return false;
    const p = node.parent;
    if (p === undefined || !ts.isBinaryExpression(p)) return false;
    // An operand of an equality against a page value (`window.state === obj`) crosses the same way: a copy would never
    // be the object the page holds.
    const op = p.operatorToken.kind;
    if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
        op === ts.SyntaxKind.EqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) return true;
    return op === ts.SyntaxKind.EqualsToken && p.right === node && (ts.isPropertyAccessExpression(p.left) || ts.isElementAccessExpression(p.left));
  }

  /** Native any on the native page lane: a typed object on its way to the page (a host function's argument, a property of a
   * page object, the console) as the value untyped code holds, so both take one route. The JSON route loses undefined,
   * functions and class instances. Null where the lane or the type keeps its own route. */
  export function untypedForPage(lowerer: Lowerer, e: IrExpr): IrExpr | null {
    if (!nativePageWithoutEngine() || !nativeAnyEnabled()) return null;
    if (e.type.kind !== "union" && e.type.kind !== "object" && e.type.kind !== "record" && e.type.kind !== "array") return null;
    return lowerer.dynConvertible(e.type) ? lowerer.coerceToExpected(e, DYN) : null;
  }

  /** The page method `node` is an argument of, as `Interface.member`, when lib.dom declares it. */
  function stdlibCalleeOf(lowerer: Lowerer, node: ts.Node): string | null {
    const call = node.parent;
    if (!call || !ts.isCallExpression(call) || !call.arguments.nodes.includes(node as ts.Expression)) return null;
    const signature = lowerer.checker.getResolvedSignature(call);
    const declaration = signature ? lowerer.checker.signatureDeclaration(signature) : undefined;
    const owner = declaration?.parent;
    if (!declaration || !owner || !ts.isInterfaceDeclaration(owner) || !declaration.getSourceFile().isDeclarationFile) return null;
    const name = declaration.name;
    return name && ts.isIdentifier(name) ? `${owner.name.text}.${name.text}` : null;
  }

  /** `analyser.getByteFrequencyData(data)` with a compiled typed array: the page gets what any ArrayBuffer-only position
   * gets (a copy over a shared memory, else the view), and the compiled array then takes its elements. */
  export function lowerPageWriteBackCall(lowerer: Lowerer, call: ts.CallExpression): IrExpr | null {
    const access = call.expression;
    if (!ts.isPropertyAccessExpression(access) || !WRITE_BACK_NAMES.has(access.name.text) || !browserTarget() || call.questionDotToken || access.questionDotToken) return null;
    const first = call.arguments.nodes[0], callee = first ? stdlibCalleeOf(lowerer, first) : null;
    if (callee === null || !WRITE_BACK.has(callee) || call.arguments.nodes.some((arg) => lowerer.exprSubstitutions.has(arg))) return null;
    const loc = locOf(call), written: { array: IrExpr; page: IrExpr }[] = [], held: ts.Expression[] = [];
    try {
      for (const arg of call.arguments.nodes) {
        if (!pageWantsUnsharedView(lowerer, arg)) continue;
        const value = lowerer.lowerExpr(arg);
        if (value.type.kind !== "bytes") continue;
        const array = lowerer.declareHiddenLocal("%written", value.type), page = lowerer.declareHiddenLocal("%writtenPage", JSVAL);
        const arrayRef: IrExpr = { kind: "varRef", localId: array.id, type: value.type, loc }, pageRef: IrExpr = { kind: "varRef", localId: page.id, type: JSVAL, loc };
        written.push({ array: arrayRef, page: pageRef });
        held.push(arg);
        lowerer.exprSubstitutions.set(arg, () => ({ kind: "seqExpr", stmts: [
          { kind: "varDecl", localId: array.id, init: value, loc },
          { kind: "varDecl", localId: page.id, init: { kind: "jsMarshal", value: arrayRef, type: JSVAL, unshared: true, loc }, loc },
        ], result: pageRef, type: JSVAL, loc }));
      }
      if (written.length === 0) return null;
      const result = lowerer.lowerExpr(call);
      const answer = result.type.kind === "void" ? null : lowerer.declareHiddenLocal("%writtenResult", result.type);
      return { kind: "seqExpr", stmts: [
        answer ? { kind: "varDecl", localId: answer.id, init: result, loc } : { kind: "exprStmt", expr: result, loc },
        ...written.map(({ array, page }): IrStmt => ({ kind: "exprStmt", loc, expr: { kind: "jsOp", op: "callMethod", name: "set",
          args: [{ kind: "jsMarshal", value: array, type: JSVAL, loc }, page], type: JSVAL, loc } })),
      ], result: answer ? { kind: "varRef", localId: answer.id, type: result.type, loc } : dynUndefinedExpr(loc), type: answer ? result.type : DYN, loc };
    } finally {
      for (const arg of held) lowerer.exprSubstitutions.delete(arg);
    }
  }

  export function jsvalIn(lowerer: Lowerer, e: IrExpr, node: ts.Node): IrExpr {
    if (e.type.kind === "jsval") return e;
    // A builtin module's namespace (native): its namespace object, as an untyped value (coerceToExpected's rule).
    if (e.type.kind === "moduleNs" && e.type.moduleId.startsWith("builtin:") && llvmLaneTarget() && nativeDyn()) {
      const value = lowerer.coerceToExpected(e, DYN);
      if (value.type.kind === "dyn") return lowerer.coerceToExpected(value, JSVAL);
    }
    // A compiled typed array is a view over the module memory, which the linked build shares: at a position that
    // admits only ArrayBuffer-backed views (Blob parts, TextDecoder, DecompressionStream writes) the page takes a
    // copy instead (a project decision, 2026-10-19); [AllowShared] positions (GPU writes) keep the view, zero-copy.
    if (e.type.kind === "bytes" && browserTarget() && pageWantsUnsharedView(lowerer, node)) {
      const callee = stdlibCalleeOf(lowerer, node);
      if (callee && WRITE_INTO_UNSHARED.has(callee)) {
        lowerer.unsupported("SC1090", node, `a compiled typed array handed to ${callee}, which writes into it: the position admits only ` +
          `ArrayBuffer-backed views, so the page would write into a copy (pass a page-owned array and copy its result in)`);
      }
      return { kind: "jsMarshal", value: e, type: JSVAL, unshared: true, loc: e.loc };
    }
    // An array of views at such an array position (`new Blob(chunks)`): each shared view in it is copied. Through an
    // assertion (`chunks as BlobPart[]`) the array crosses as its source type: the asserted union's typed-array arms
    // share one representation, so its elements would not know their own element kind.
    if (e.type.kind === "array" && browserTarget() && pageWantsUnsharedView(lowerer, node, true)) {
      let source: ts.Node = node;
      while (ts.isParenthesizedExpression(source)) source = source.expression;
      const value = e.type.elem.kind !== "bytes" && (ts.isAsExpression(source) || ts.isTypeAssertion(source))
        ? lowerer.lowerExpr(source.expression) : e;
      if (value.type.kind === "array" && value.type.elem.kind === "bytes") {
        return { kind: "jsMarshal", value, type: JSVAL, unshared: true, loc: e.loc };
      }
    }
    const ctorIdentity = lowerer.primitiveCtorIdentity(e);
    if (ctorIdentity?.type.kind === "jsval") return ctorIdentity;
    // A conditional whose branches are page values exited to typed shapes
    // (`multisample: c ? { count, alphaToCoverageEnabled: true } : { count }`
    // inside a page descriptor: each literal is built on the page, then the
    // conditional's typed union would check it back): entering the page
    // again keeps the page values themselves — no lossy round trip, and
    // each branch's object identity is the one it built.
    if (e.kind === "ternary") {
      const pageOf = (branch: IrExpr): IrExpr | null =>
        branch.kind === "jsExit" && !branch.opaque && branch.value.type.kind === "jsval" ? branch.value
          : branch.type.kind === "jsval" ? branch
          : null;
      const then = pageOf(e.then), else_ = pageOf(e.else_);
      if (then && else_) return { kind: "ternary", cond: e.cond, then, else_, type: JSVAL, loc: e.loc };
    }
    // Bare unit literals (`undefined` / `null` in an 'any' slot): the
    // engine's own units — unit-typed expressions are literals (units have
    // no other producers), so dropping the operand loses nothing.
    if (isUnitType(e.type)) {
      return { kind: "jsOp", op: e.type.kind === "undefinedT" ? "undefLit" : "nullLit", args: [], type: JSVAL, loc: e.loc };
    }
    // A void value (`anyFn(log())`): the call runs for its effect, and the engine's undefined crosses.
    if (e.type.kind === "void") {
      return {
        kind: "seqExpr", stmts: [{ kind: "exprStmt", expr: e, loc: e.loc }],
        result: { kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc: e.loc }, type: JSVAL, loc: e.loc,
      };
    }
    if (e.type.kind === "dyn") {
      // A CHECKED-DYNAMIC value entering the island: the dyn tree
      // deep-copies into engine values — exactly coerceToExpected's
      // jsval-IN rule (data kinds only; a dyn carrying a boxed
      // function/handle throws the catchable TypeError at runtime).
      // Plain native (TS any is a page value): a compiled ArrayBuffer stored in a page object/array/slot would arrive as a byte view, so the
      // marshal guards it. Direct arguments of a call or `new` are exempt: a BufferSource argument crosses as the view the page API reads.
      const p = node.parent;
      const callArg = p !== undefined && (ts.isCallExpression(p) || ts.isNewExpression(p)) && (p.arguments?.nodes ?? []).includes(node as ts.Expression);
      const store = browserTarget() && nativeDyn() && !nativeAnyEnabled() && !callArg;
      return { kind: "jsMarshal", value: e, type: JSVAL, ...(store ? { bufferStore: true as const } : {}), ...(isPostedMessage(node) || isPageMemberWrite(node) ? { opaque: true as const } : {}), loc: e.loc };
    }
    const crossed = untypedForPage(lowerer, e);
    if (crossed) return { kind: "jsMarshal", value: crossed, type: JSVAL, ...(isPostedMessage(node) || isPageMemberWrite(node) ? { opaque: true as const } : {}), loc: e.loc };
    // Closures cross INTO the island as host functions — THE package
    // callback pattern (`.action((a, b) => ...)`). Unannotated params stay
    // 'any' (contextual typing against package signatures) and pass through
    // as handles; TYPED params convert at call time through the validated-
    // exit machinery (strict primitives, JSON round-trip composites,
    // `T | undefined` taking the undefined arm for an absent argument), so
    // a conversion failure throws back into the island as a TypeError.
    // Anything outside both shapes gets the specific fix, not the generic
    // boundary recitation.
    // Native dyn: the closure's uniform adapter converts each argument with the
    // checked conversions (records/arrays/unions included), so no signature gate.
    if (
      e.type.kind === "func" && !nativeDyn() &&
      !canMarshalTypedFuncIntoIsland(e.type, (id) => lowerer.shapes.get(id), (id) => lowerer.unions.get(id))
    ) {
      const diagsBefore = lowerer.diags.length;
      try {
        lowerer.unsupported(
          "SC1090",
          node,
          `functions with this signature crossing into dynamically-executed code ` +
            `(a callback passed to a package/'any' API may take 'any' parameters — ` +
            `leave them unannotated so contextual typing keeps them 'any' — or parameters ` +
            `convertible at the boundary (number, string, boolean, JSON-safe ` +
            `records/arrays/unions, 'T | undefined'), and return 'any', void, number, ` +
            `string, boolean, a JSON-safe composite, or a Promise of the primitive kinds${
              e.type.kind === "func" && e.type.params.length > MAX_ISLAND_CALLBACK_ARITY
                ? `; at most ${MAX_ISLAND_CALLBACK_ARITY} parameters`
                : ""
            })`,
        );
      } catch (err) {
        // JS sources defer the crossing like a statement fence, one level
        // deeper: the slot receives a host closure that THROWS the
        // diagnostic when INVOKED (the withPlugins aggregation shape —
        // wrappers built at module init around functions the smoke path
        // never calls). TypeScript and probe mode keep the poison.
        if (!(err instanceof PoisonError)) throw err;
        const fence = islandFuncValueFence(lowerer, diagsBefore, node);
        if (fence) return fence;
        throw err;
      }
    }
    // A STATIC promise crossing INTO the island: a real engine thenable
    // settled when the scriptc promise settles (the async-callback return
    // bridge, scr_jsval_from_promise) — the loadBuiltinPlugins cache
    // shape and the island Promise.all arm's static entries. Only
    // fulfillments in the bridge's payload domain cross; the rest keep
    // the boundary fence below with the promise type named.
    if (e.type.kind === "promise" && islandPromisePayloadTag(e.type.inner) !== null) {
      return { kind: "jsMarshal", value: e, type: JSVAL, loc: e.loc };
    }
    if (e.type.kind !== "func" && !lowerer.boundarySafe(e.type)) {
      // A RegExp crossing INTO the island (`z.string().regex(/^a+$/)` —
      // the validation-pattern argument): the engine compiles its own
      // from source+flags. A fresh engine RegExp per marshal — identity
      // and lastIndex state do not cross (SEMANTICS.md). Only literal
      // and pure-read spellings lower (the rebuild reads the operand
      // twice); computed regex values keep the boundary fence.
      if (e.type.kind === "regex") {
        const re = islandRegexpOf(e);
        if (re) return re;
      }
      // jsval-BEARING composites (an `any[]` value, a record holding one)
      // have no JSON marshal but an honest per-field/per-element island
      // construction — the same lift the implicit coercion path uses.
      if (lowerer.jsvalLiftable(e.type)) return lowerer.jsvalLiftExpr(e, e.loc);
      // Browser target: a compiled reference crosses as an opaque JS object.
      if (browserTarget() && isOpaqueCrossingType(e.type)) return { kind: "jsMarshal", value: e, type: JSVAL, opaque: true, loc: e.loc };
      // Engine model: a class value by reference, as the page function standing for it (identity kept), which unwraps back to it.
      if (browserTarget() && !nativeDyn() && e.type.kind === "classval") return { kind: "jsMarshal", value: e, type: JSVAL, loc: e.loc };
      // A nullable reference (`Entity | null`) crosses the same way, its absent arms as the page's own.
      if (browserTarget() && e.type.kind === "union") {
        const crossed = lowerer.nullableOpaqueIntoPage(e);
        if (crossed) return crossed;
      }
      // A union whose every arm crosses on its own (units, scalars, JSON-safe data,
      // compiled references): each arm crosses as it would alone, picked by the
      // value's tag. An interface-typed value is exactly this — the union of its
      // implementers (`origin.current = centre` on a page-resident ref holder).
      if (browserTarget() && e.type.kind === "union" && lowerer.unionArmsCross(e.type.unionId)) {
        return { kind: "jsMarshal", value: e, type: JSVAL, loc: e.loc };
      }
      lowerer.unsupported("SC1090", node, boundaryIntoIslandMsg(lowerer.fmt(e.type)));
    }
    return { kind: "jsMarshal", value: e, type: JSVAL, loc: e.loc };
  }

/** A static RegExp value as a fresh ENGINE RegExp — `new RegExp(source,
 * flags)` in the island, the pattern TEXT crossing (both worlds compile
 * the ES-spec grammar). Literals rebuild from their own pattern/flags;
 * pure reads (a regex-typed binding) read the source/flags intrinsics —
 * the rebuild emits the operand twice, so effectful producers return
 * null into the caller's boundary fence. */
export function islandRegexpOf(e: IrExpr): IrExpr | null {
  if (e.type.kind !== "regex") return null;
  const loc = e.loc;
  let src: IrExpr;
  let flags: IrExpr;
  if (e.kind === "regexLit") {
    src = { kind: "strLit", value: e.pattern, type: STRING, loc };
    flags = { kind: "strLit", value: e.flags, type: STRING, loc };
  } else if (isSafeToRepeat(e)) {
    src = { kind: "regexIntrinsic", method: "source", receiver: e, args: [], type: STRING, loc };
    flags = { kind: "regexIntrinsic", method: "flags", receiver: e, args: [], type: STRING, loc };
  } else {
    return null;
  }
  const ctor: IrExpr = {
    kind: "jsOp",
    op: "globalGet",
    name: "RegExp",
    args: [],
    type: JSVAL,
    loc,
  };
  return {
    kind: "jsOp",
    op: "construct",
    args: [
      ctor,
      { kind: "jsMarshal", value: src, type: JSVAL, loc },
      { kind: "jsMarshal", value: flags, type: JSVAL, loc },
    ],
    type: JSVAL,
    loc,
  };
}
/** The gate on every ISLAND_SURFACE lowering: under --dynamic the caller
 * proceeds to engine ops; without it the use site is a per-site SC2012
 * (poison-recovered, so every site in the program reports — and the
 * coverage report groups them under "runs with --dynamic"). */
export function requireDynamicApi(
  lowerer: Lowerer,
  feature: string,
  node: ts.Node,
  hint?: string,
): void {
  if (lowerer.dynamic) return;
  lowerer.pushDiag(requiresDynamicApiDiag(feature, locOf(node), hint));
  throw new PoisonError();
}
/** Dynamic element-spelled Headers iteration. Symbol.iterator uses the
 * engine's GetIterator operation. A finite union of keys()/values()/entries()
 * dispatches through fixed-name engine calls after evaluating the receiver
 * and key once, preserving the method receiver and JavaScript evaluation
 * order without trying to represent the union of method values. */
export function lowerDynamicHeadersIteratorCall(
  lowerer: Lowerer,
  call: ts.CallExpression,
  access: ts.ElementAccessExpression,
): IrExpr | null {
  if (
    !lowerer.dynamic ||
    call.questionDotToken ||
    access.questionDotToken ||
    call.arguments.nodes.length !== 0 ||
    !isStdlibFetchInterface(lowerer, access.expression, "Headers")
  ) {
    return null;
  }
  const members = fetchElementMemberNames(lowerer, access.argumentExpression);
  if (members === null) return null;
  const symbolIterator = members.length === 1 && members[0] === "[Symbol.iterator]";
  if (
    !symbolIterator &&
    !members.every((member) => member === "keys" || member === "values" || member === "entries")
  ) {
    return null;
  }
  const receiver = lowerer.lowerExpr(access.expression);
  if (receiver.type.kind !== "jsval") return null;
  const loc = locOf(call);
  if (!symbolIterator) {
    const key = lowerer.lowerExpr(access.argumentExpression);
    if (key.type.kind !== "string") return null;
    const recvLocal = lowerer.declareHiddenLocal("%headers", JSVAL);
    const keyLocal = lowerer.declareHiddenLocal("%headersKey", STRING);
    const recvRef: IrExpr = {
      kind: "varRef",
      localId: recvLocal.id,
      type: JSVAL,
      loc,
    };
    const keyRef: IrExpr = {
      kind: "varRef",
      localId: keyLocal.id,
      type: STRING,
      loc,
    };
    const invoke = (member: string): IrExpr => ({
      kind: "jsOp",
      op: "callMethod",
      name: member,
      args: [recvRef],
      type: JSVAL,
      loc,
    });
    // Same-kind literal unions erase to STRING in IR, so a lying assertion
    // can carry a runtime key outside `members`. Validate every arm instead
    // of treating the last member as an unconditional default: substituting
    // another method is silent corruption. The trust-but-verify fallback is
    // the catchable TypeError used by the compiler's other erased casts.
    let result: IrExpr = nodeThrowExpr(1, "", `${access.getText()} is not a function`, JSVAL, loc);
    for (let i = members.length - 1; i >= 0; i--) {
      const member = members[i]!;
      result = {
        kind: "ternary",
        cond: {
          kind: "strEq",
          negated: false,
          left: keyRef,
          right: { kind: "strLit", value: member, type: STRING, loc },
          type: BOOL,
          loc,
        },
        then: invoke(member),
        else_: result,
        type: JSVAL,
        loc,
      };
    }
    return {
      kind: "seqExpr",
      stmts: [
        { kind: "varDecl", localId: recvLocal.id, init: receiver, loc },
        { kind: "varDecl", localId: keyLocal.id, init: key, loc },
      ],
      result,
      type: JSVAL,
      loc,
    };
  }
  return {
    kind: "jsOp",
    op: "iterNew",
    args: [receiver],
    type: JSVAL,
    loc,
  };
}
/** `[...headers]` in the dynamic tier: Array.from runs inside the engine
 * over the real Headers iterator, then the resulting pair array exits
 * through the checker's declared array type. For Headers this is the
 * spread algorithm's exact iterable snapshot. */
export function lowerDynamicHeadersSpread(
  lowerer: Lowerer,
  node: ts.Expression,
  type: IrType & { kind: "array" },
): IrExpr | null {
  if (!lowerer.dynamic || !isStdlibFetchInterface(lowerer, withoutParenthesesTypeWrappers(node), "Headers")) {
    return null;
  }
  const receiver = lowerer.lowerExpr(node);
  if (receiver.type.kind !== "jsval") return null;
  const loc = locOf(node);
  const arrayCtor: IrExpr = {
    kind: "jsOp",
    op: "globalGet",
    name: "Array",
    args: [],
    type: JSVAL,
    loc,
  };
  const snapshot: IrExpr = {
    kind: "jsOp",
    op: "callMethod",
    name: "from",
    args: [arrayCtor, receiver],
    type: JSVAL,
    loc,
  };
  return { kind: "jsExit", value: snapshot, type, loc };
}
/** Dynamic `import()` of one of the program's OWN modules: the compiled
 * module's exports, marshaled into the engine as a namespace object.
 * The site lowers to `Promise.resolve().then(<builder>)` in the engine —
 * the builder is a synthesized compiled function (dynNsBuilderOf) that
 * runs on the engine MICROTASK, calls the target module's run-once %init
 * (Node's evaluation point for a module first reached through import():
 * after the importer's synchronous code, before the .then handlers), and
 * returns the exports object. Node differences (numbered divergences,
 * pinned in island.test.ts): the namespace is a SNAPSHOT taken when the
 * import resolves (Node's is live), a plain engine object (no Module
 * toStringTag, keys still sorted like Node's, each import minting a
 * fresh object where Node caches one), and exports with no island
 * representation (classes, generic functions, un-marshalable
 * signatures) cross as trap functions that throw a pointed TypeError
 * when USED — the namespace still builds, exactly like Node still
 * resolves it. */
function lowerOwnDynamicModuleImport(
  lowerer: Lowerer,
  call: ts.CallExpression,
  arg: ts.StringLiteralLike,
): IrExpr {
  const loc = locOf(call);
  let dep: ts.SourceFile | null = null;
  const modSym = lowerer.checker.getSymbolAtLocation(arg);
  for (const d of modSym ? lowerer.checker.declarationsOf(modSym) : []) {
    if (ts.isSourceFile(d) && !d.isDeclarationFile) {
      dep = d;
      break;
    }
  }
  if (dep !== null && (dep.fileName.endsWith(".cts") || isCjsJsFile(dep, lowerer.program))) {
    lowerer.unsupported(
      "SC1090",
      call,
      `dynamic import of the program's own CommonJS module '${arg.text}' ` +
        "(its namespace comes from module.exports through Node's CJS lexer, " +
        "which has no compiled story — require it, or import it statically)",
    );
  }
  const builder = dep !== null ? dynNsBuilderOf(lowerer, dep, loc) : null;
  if (builder === null) {
    lowerer.unsupported(
      "SC1090",
      call,
      `dynamic import of the program's own module '${arg.text}' ` +
        "(this module is not part of the compiled module graph — import it statically)",
    );
  }
  const promiseCtor: IrExpr = {
    kind: "jsOp",
    op: "globalGet",
    name: "Promise",
    args: [],
    type: JSVAL,
    loc,
  };
  const resolved: IrExpr = {
    kind: "jsOp",
    op: "callMethod",
    name: "resolve",
    args: [promiseCtor],
    type: JSVAL,
    loc,
  };
  const builderAsync = dep !== null && lowerer.asyncInitFiles.has(dep);
  const builderFn: IrType & { kind: "func" } = {
    kind: "func",
    params: [],
    ret: builderAsync ? { kind: "promise", inner: JSVAL } : JSVAL,
  };
  const marshaled: IrExpr = {
    kind: "jsMarshal",
    value: { kind: "closure", fnName: builder, captures: [], type: builderFn, loc },
    type: JSVAL,
    loc,
  };
  const chained: IrExpr = {
    kind: "jsOp",
    op: "callMethod",
    name: "then",
    args: [resolved, marshaled],
    type: JSVAL,
    loc,
  };
  return { kind: "jsBridgePromise", value: chained, type: { kind: "promise", inner: JSVAL }, loc };
}
/** The namespace-BUILDER function for one program module, synthesized on
 * first demand and shared by every import() of that module (deterministic
 * name per file tag, so the discovery and emit passes agree). Body: the
 * module's guarded %init (skipped for the entry — it is running or ran),
 * then `return { <sorted exports> }` as an engine object. Null when the
 * module never joined the compiled graph (no %init exists — an empty
 * preflight order or a cycle the extension refused). */
function dynNsBuilderOf(lowerer: Lowerer, dep: ts.SourceFile, loc: IrExpr["loc"]): string | null {
  const cached = lowerer.dynNsBuilders.get(dep);
  if (cached !== undefined) return cached;
  const initName = lowerer.initNameOf.get(dep);
  if (initName === undefined) return null;
  const rawTag = lowerer.fileTag.get(dep) ?? "";
  const name = `%dynns.${rawTag === "" ? "e." : rawTag.replace(/^%/, "")}`;
  lowerer.dynNsBuilders.set(dep, name);
  const isAsync = lowerer.asyncInitFiles.has(dep);
  const fnCtx = newFnCtx(true, null, null, JSVAL);
  fnCtx.isAsync = isAsync;
  lowerer.fnStack.push(fnCtx);
  try {
    const body: IrStmt[] = [];
    const linkCrash = esmNamedImportLinkCrash(lowerer.program, dep);
    if (linkCrash !== null) {
      // A dynamic import links its graph when the returned promise is
      // settled. Throw from the synthesized namespace builder, which runs
      // inside the Promise reaction, so no module init executes before the
      // link failure and the bridge turns it into the import rejection.
      body.push({
        kind: "throw",
        value: {
          kind: "libCall",
          fn: "error.new",
          args: [{ kind: "strLit", value: linkCrash.message, type: STRING, loc }],
          type: { kind: "object", className: linkCrash.className },
          loc,
        },
        loc,
      });
    }
    // A synchronous entry has no run-once guard, so its historical
    // self-import path must not call %init again. An ASYNC entry does
    // have the stronger evaluation-promise cache: awaiting that cached
    // promise is essential for top-level `await import("./self")`,
    // which deadlocks (and ultimately exits 13) in Node rather than
    // exposing a half-evaluated namespace.
    if (linkCrash === null && (dep !== lowerer.entry || isAsync)) {
      const call: IrExpr = {
        kind: "call",
        callee: initName,
        args: [],
        type: isAsync ? { kind: "promise", inner: VOID } : VOID,
        loc,
      };
      const cyclePromiseId = lowerer.asyncCyclePromiseOf.get(dep);
      if (isAsync && cyclePromiseId !== undefined) {
        // Starting the REQUESTED member matters for dynamically-only
        // cycles: build-time discovery may have encountered another
        // member first, but Node roots evaluation at the first module
        // actually imported at runtime. The spawn wrapper publishes
        // that outermost promise in the SCC's shared slot after eager
        // recursive spawning returns. Discard the member promise here
        // and await the shared root before exposing any namespace.
        body.push({ kind: "exprStmt", expr: call, loc });
        const promiseT: IrType = { kind: "promise", inner: VOID };
        body.push({
          kind: "exprStmt",
          expr: {
            kind: "awaitExpr",
            value: { kind: "varRef", localId: cyclePromiseId, type: promiseT, loc },
            type: VOID,
            loc,
          },
          loc,
        });
      } else {
        body.push({
          kind: "exprStmt",
          expr: isAsync ? { kind: "awaitExpr", value: call, type: VOID, loc } : call,
          loc,
        });
      }
    }
    // Node sorts module-namespace keys (code-unit order); tsc erases
    // type-only exports, so only VALUE exports appear.
    const entries: [string, ts.Symbol][] = [];
    const modSym = lowerer.checker.getSymbolAtLocation(dep);
    (modSym ? lowerer.checker.getExportsOfModule(modSym) : []).forEach((sym: ts.Symbol) => {
      const n = sym.name;
      if (!n.startsWith("__") && n !== "export=") entries.push([n, sym]);
    });
    entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const args: IrExpr[] = [];
    for (const [exportName, sym] of entries) {
      const value = exportJsvalValue(lowerer, exportName, sym, loc);
      if (value === null) continue;
      args.push(
        {
          kind: "jsMarshal",
          value: { kind: "strLit", value: exportName, type: STRING, loc },
          type: JSVAL,
          loc,
        },
        value,
      );
    }
    body.push({
      kind: "return",
      value: { kind: "jsOp", op: "objLit", args, type: JSVAL, loc },
      loc,
    });
    const ctx = lowerer.ctx;
    lowerer.liftedFns.push({
      name,
      params: [],
      returnType: JSVAL,
      locals: ctx.locals,
      captures: ctx.captures ?? [],
      body,
      ...(isAsync ? { async: true as const } : {}),
      loc,
    });
  } finally {
    lowerer.fnStack.pop();
  }
  return name;
}
/** One export's island value for the namespace object — the jsvalIn
 * marshal set (primitives and JSON-safe composites by deep copy, units as
 * the engine's own, marshalable closures as host functions, jsval-bearing
 * composites through the per-field lift), with every UN-marshalable
 * export crossing as a trap function that throws a pointed TypeError when
 * called or constructed — the namespace still builds (Node resolves it;
 * only the USE has no compiled story). Null for exports that do not exist
 * at runtime (type-only). */
function exportJsvalValue(
  lowerer: Lowerer,
  name: string,
  sym: ts.Symbol,
  loc: IrExpr["loc"],
): IrExpr | null {
  const trap = (what: string): IrExpr =>
    islandTrapFnValue(
      lowerer,
      `the '${name}' export is ${what} of the compiled program, which cannot cross into dynamically-executed code yet`,
      loc,
    );
  let resolved = sym;
  if (sym.flags & ts.SymbolFlags.Alias) {
    // `export type { x }` / `export { type x }`: erased at runtime.
    for (const d of lowerer.checker.declarationsOf(sym)) {
      if (ts.isExportSpecifier(d)) {
        const exportDecl = d.parent?.parent;
        if (d.isTypeOnly || (ts.isExportDeclaration(exportDecl) && exportDecl.isTypeOnly))
          return null;
      }
      if (ts.isImportSpecifier(d)) {
        const clause = d.parent?.parent;
        if (
          d.isTypeOnly ||
          (ts.isImportClause(clause) && clause.phaseModifier === ts.SyntaxKind.TypeKeyword)
        )
          return null;
      }
    }
    resolved = lowerer.checker.getAliasedSymbol(sym);
  }
  if (!(resolved.flags & ts.SymbolFlags.Value)) return null; // pure type surface
  const g = lowerer.globalsBySymbol.get(resolved);
  if (g) {
    const ref: IrExpr = { kind: "varRef", localId: g.id, type: g.type, loc };
    if (ref.type.kind === "jsval") return ref;
    if (isUnitType(ref.type)) {
      return {
        kind: "jsOp",
        op: ref.type.kind === "undefinedT" ? "undefLit" : "nullLit",
        args: [],
        type: JSVAL,
        loc,
      };
    }
    if (ref.type.kind === "func") {
      return canMarshalTypedFuncIntoIsland(
        ref.type,
        (id) => lowerer.shapes.get(id),
        (id) => lowerer.unions.get(id),
      )
        ? { kind: "jsMarshal", value: ref, type: JSVAL, loc }
        : trap(`a function value of type '${lowerer.fmt(ref.type)}'`);
    }
    if (lowerer.boundarySafe(ref.type)) return { kind: "jsMarshal", value: ref, type: JSVAL, loc };
    if (lowerer.jsvalLiftable(ref.type)) return lowerer.jsvalLiftExpr(ref, loc);
    return trap(`a value of type '${lowerer.fmt(ref.type)}'`);
  }
  const sig = lowerer.fnSigsBySymbol.get(resolved);
  const decl0 = lowerer.checker
    .declarationsOf(resolved)
    .find(
      (d) =>
        ts.isFunctionDeclaration(d) &&
        (ts.isSourceFile(d.parent) ||
          (d.parent !== undefined && lowerer.nsBlocks.get(d.parent) === "flattened")),
    );
  if (sig && decl0) {
    if (!sig.params.every((p) => p.mode === "required")) {
      return trap("a function with optional, default, or rest parameters");
    }
    const funcType: IrType & { kind: "func" } = {
      kind: "func",
      params: sig.params.map((p) => p.type),
      ret: sig.returnType,
    };
    if (
      !canMarshalTypedFuncIntoIsland(
        funcType,
        (id) => lowerer.shapes.get(id),
        (id) => lowerer.unions.get(id),
      )
    ) {
      return trap(`a function of type '${lowerer.fmt(funcType)}'`);
    }
    lowerer.noteEdge(sig.name);
    return {
      kind: "jsMarshal",
      value: { kind: "closure", fnName: sig.name, captures: [], type: funcType, loc },
      type: JSVAL,
      loc,
    };
  }
  if (lowerer.genericFnsBySymbol.has(resolved)) return trap("a generic function");
  const flags = resolved.flags;
  if (flags & ts.SymbolFlags.Class) return trap("a class");
  if (flags & ts.SymbolFlags.Enum) return trap("an enum object");
  if (flags & ts.SymbolFlags.ValueModule || flags & ts.SymbolFlags.NamespaceModule) {
    return trap("a namespace object");
  }
  return trap("a binding");
}
/** An engine value whose any USE throws: `new Function("<throw>")` — a
 * real engine function, so the namespace member reads back fine (Node's
 * namespace holds the value too), property probes answer like a
 * function's, and calling or `new`-ing it runs the body, which throws
 * the pointed TypeError. */
function islandTrapFnValue(lowerer: Lowerer, message: string, loc: IrExpr["loc"]): IrExpr {
  void lowerer;
  const code = `throw new TypeError(${JSON.stringify(message)})`;
  return {
    kind: "jsOp",
    op: "construct",
    args: [
      { kind: "jsOp", op: "globalGet", name: "Function", args: [], type: JSVAL, loc },
      {
        kind: "jsMarshal",
        value: { kind: "strLit", value: code, type: STRING, loc },
        type: JSVAL,
        loc,
      },
    ],
    type: JSVAL,
    loc,
  };
}
/** An object literal built NATIVELY in the island — one engine object,
 * each field marshaled individually (nested object/array literals
 * recurse, island handles pass straight through, everything else takes
 * the JSON-safe copy-marshal). The same jsOp the 'any'-contextual
 * literal path emits, callable from lowerings that KNOW the literal is
 * island-bound (fetch's init) even when the contextual type is a union
 * the generic path declines. Spelled and pure const-folded computed keys
 * are admitted; engine property names have no identifier restriction. Plain
 * spreads copy through the engine's CopyDataProperties operation in
 * source order, including nested RequestInit/header dictionaries. */
export function lowerIslandObjectLiteral(lowerer: Lowerer, expr: ts.ObjectLiteralExpression): IrExpr {
  const loc = locOf(expr);
  let args: IrExpr[] = [];
  let acc: IrExpr | null = null;
  const flushFields = (): void => {
    if (args.length === 0) return;
    const chunk: IrExpr = { kind: "jsOp", op: "objLit", args, type: JSVAL, loc };
    acc =
      acc === null
        ? chunk
        : { kind: "jsOp", op: "objSpread", args: [acc, chunk], type: JSVAL, loc };
    args = [];
  };
  for (const prop of expr.properties.nodes) {
    if (ts.isSpreadAssignment(prop)) {
      flushFields();
      const spread = ts.isObjectLiteralExpression(prop.expression)
        ? lowerIslandObjectLiteral(lowerer, prop.expression)
        : lowerer.jsvalIn(lowerer.lowerExpr(prop.expression), prop.expression);
      acc ??= { kind: "jsOp", op: "objLit", args: [], type: JSVAL, loc };
      acc = { kind: "jsOp", op: "objSpread", args: [acc, spread], type: JSVAL, loc: locOf(prop) };
      continue;
    }
    if (
      !ts.isPropertyAssignment(prop) &&
      !ts.isShorthandPropertyAssignment(prop) &&
      !ts.isMethodDeclaration(prop)
    ) {
      lowerer.unsupported(
        "SC1090",
        prop,
        "this property form in an island-built object literal (use a spelled or pure const-folded key with a value or method)",
      );
    }
    const propertyName = requestInitLiteralKey(lowerer, prop);
    if (propertyName === null) {
      lowerer.unsupported(
        "SC1090",
        prop,
        "this property key in an island-built object literal (use a spelled or pure const-folded key)",
      );
    }
    const nameLoc = locOf(prop.name);
    args.push({
      kind: "jsMarshal",
      value: { kind: "strLit", value: propertyName, type: STRING, loc: nameLoc },
      type: JSVAL,
      loc: nameLoc,
    });
    const valueNode: ts.Expression | ts.MethodDeclaration = ts.isPropertyAssignment(prop)
      ? prop.initializer
      : ts.isShorthandPropertyAssignment(prop)
        ? (prop.name as ts.Identifier)
        : prop;
    if (ts.isObjectLiteralExpression(valueNode)) {
      args.push(lowerIslandObjectLiteral(lowerer, valueNode));
    } else if (
      ts.isArrayLiteralExpression(valueNode) &&
      !valueNode.elements.nodes.some(ts.isSpreadElement)
    ) {
      const elems = valueNode.elements.nodes.map((el) => lowerer.jsvalIn(lowerer.lowerExpr(el), el));
      args.push({ kind: "jsOp", op: "arrLit", args: elems, type: JSVAL, loc: locOf(valueNode) });
    } else {
      const value = ts.isMethodDeclaration(valueNode)
        ? (lowerer.rejectThisInObjectMethod(valueNode.body ?? valueNode),
          lowerer.lowerLambda(valueNode))
        : lowerer.lowerExpr(valueNode);
      args.push(lowerer.jsvalIn(value, valueNode));
    }
  }
  flushFields();
  return acc ?? { kind: "jsOp", op: "objLit", args: [], type: JSVAL, loc };
}
