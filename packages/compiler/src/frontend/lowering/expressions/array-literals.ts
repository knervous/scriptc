// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* Array literals. */
import { indexedUnionArms, lowerIndexedUnionToArray } from "../indexed-unions.js";
import * as ts from "../../ts7/adapter.js";
import { type Lowerer, neverTaintedJsType } from "../lowerer.js";
import { notIterableSpelling } from "../iterable-spelling.js";
import {
  emptyArrayLiteralPlaceType,
  isUntypedArrayType,
  untypedArrayExprType,
} from "../empty-array-places.js";
import {
  BOOL,
  DYN,
  DYN_CLASS_PROPERTIES,
  F64,
  type IrExpr,
  type IrRecordShape,
  type IrStmt,
  type IrType,
  JSVAL,
  STRING,
  type SrcLoc,
  UNDEFINED_T,
  VOID,
  arrayOf,
  canDynCheckTo,
  isSupportedArrayElem,
  isUnitType,
  sortArms,
  typeEquals,
} from "../../../ir/ir.js";
import { isJsSourceFile, locOf } from "../../program.js";
import { underConstAssertion, unitOnlyUnion } from "../../type-mapper.js";
import { dateJsonType, isDateJsonSource } from "../builtins/dates.js";
import { npmStaticPackageOfPath } from "../../npm-static.js";
import { tryLowerExpression } from "./try-lower-expression.js";
import { maybePromiseUnionOf } from "../maybe-promise.js";
import { lowerTernary } from "./narrowing.js";
import { lowerCollectionSpread, nullishCollectionOrEmpty } from "../containers/collection-methods.js";
import { strCharsCall } from "../containers/array-construction.js";
import { generatorDrain } from "../iterator-adapters.js";
import { isMimeParamsIterable } from "../builtins/mime.js";
import { isSearchParamsIterable } from "../builtins/url.js";
import { dynUndefinedExpr, varRef } from "../../../ir/build.js";
import {
  arrayValueStore,
  lowerSafeIndexRead,
  optionalSlotValue,
  primitiveElement,
  unionReadAsArray,
} from "../array-values.js";
import { classGeneratorIterable } from "../class-iterables.js";
import { iteratorCanStep, iteratorStepChoice } from "../iterator-consumption.js";
import { withoutParentheses } from "../../outer-expressions.js";
import { InternalCompilerError } from "../../../errors.js";
import { tsUntyped, nativePageWithoutEngine, nativeAnyEnabled, browserTarget, nativeDyn, isEsLibFile, defines, wasmGcEmitterTarget } from "../../browser-target.js";
import { hasNumberArm, numberTaintFor } from "../js-number-taint.js";
import { jsTypeIsDescription, jsContextualDescription, jsScalarArray } from "../js-speculative-types.js";
import { classExtraFieldsOf } from "../lower-classes.js";
import { pageIterableSpread, lowerOptionalNumber, CJS_WRAPPER_TYPEOF } from "../lower-exprs.js";
import { nsUndefRead, pageAmbientType } from "../lower-namespaces.js";
import { assertedUnit } from "../null-slots.js";
import { keyedHelperName } from "../stable-names.js";
import { patternSourceLiteral, patternTakesMore, conditionalCollectionSpread } from "./property-access.js";

/** The arm an EMPTY `[]` literal builds as: `arms`' first array arm, or
 * null when the literal is not empty (an element selects the arm) or no
 * arm is an array.
 *
 * An empty literal carries no element of its own — tsc infers `never[]`,
 * whose f64-element mapping is the uninhabited element's representation,
 * not one of the destination's arms — and every empty array is the same
 * value whichever array family stores it, so several array arms raise no
 * ambiguity. This is the ONE statement of that rule: a union slot, a
 * contextual union, and the `??` default all ask it. A lone array slot
 * states the same thing without asking. */
export function emptyArrayLiteralArm(
  node: ts.Expression,
  arms: readonly IrType[],
): (IrType & { kind: "array" }) | null {
  let value = node;
  while (ts.isParenthesizedExpression(value)) value = value.expression;
  if (!ts.isArrayLiteralExpression(value) || value.elements.nodes.length > 0) return null;
  const arm = arms.find((candidate) => candidate.kind === "array");
  return (arm as (IrType & { kind: "array" }) | undefined) ?? null;
}

/** A fresh array literal that is an operand of an expression whose own
 * value is the checked-dynamic array (`unknown[]`, `any[]`, `unknown`): the
 * default of `list ?? []` or `list || []`, an arm of `c ? list : []`, the
 * default of a destructured member. Written directly into such a slot a
 * literal is the dynamic array (lowerExprExpecting: it has no typed aliases,
 * and the slot's type lets the program store any value in it). Reached
 * through one of these operators it lowered as a typed literal boxed live,
 * of `never`'s number elements when empty, so a later `push` of a value the
 * static type allows threw "expected number at $[0]". The operand builds as
 * the literal written into the slot does. Null for any other operand, for a
 * literal with a spread or a hole, and where the whole expression has a
 * typed value. */
export function dynamicArrayOperand(
  lowerer: Lowerer,
  operand: ts.Expression,
  whole: ts.Expression,
): IrExpr | null {
  const literal = withoutParentheses(operand);
  if (!ts.isArrayLiteralExpression(literal)) return null;
  if (
    literal.elements.nodes.some(
      (element) => ts.isSpreadElement(element) || ts.isOmittedExpression(element),
    )
  )
    return null;
  // The checker's own type of the whole expression says so: an array of
  // `unknown` or `any` elements, or `unknown`/`any` itself. A precise type
  // whose value merely happens to be held checked-dynamic (an iterator or
  // an array, a typed array behind an untyped read) keeps its typed
  // literal: the program can only store what that type allows.
  const type = lowerer.checker.getNonNullableType(lowerer.typeOf(whole));
  const untyped = (part: ts.Type): boolean => {
    if ((part.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0) return true;
    if (!lowerer.checker.isArrayType(part)) return false;
    const element = lowerer.checker.getTypeArguments(part as ts.TypeReference)[0];
    return (
      element !== undefined && (element.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) !== 0
    );
  };
  if (!(type.isUnionType() ? ts.constituentTypes(type).every(untyped) : untyped(type))) return null;
  // `any` and `any[]` have no mapping of their own; their values are held
  // checked-dynamic all the same.
  const own = lowerer.mapTypeOf(type);
  if (own !== null && own.kind !== "dyn") return null;
  return lowerer.lowerExprExpecting(literal, DYN);
}

/** JavaScript: whether `expr` is or holds an existing checked-dynamic
 * object — a binding stored as a dyn value whose checker type is an
 * object, or an array or object literal with such an element. Building
 * the enclosing literal with a static element type would copy it. */
export function jsHoldsDynObject(lowerer: Lowerer, expr: ts.Expression): boolean {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (ts.isIdentifier(expr)) {
    const stored = lowerer.peekLocal(expr)?.type ?? lowerer.globalOf(expr)?.type;
    return stored?.kind === "dyn" && (lowerer.typeOf(expr).flags & ts.TypeFlags.Object) !== 0;
  }
  if (ts.isArrayLiteralExpression(expr))
    return expr.elements.nodes.some(
      (element) => !ts.isSpreadElement(element) && jsHoldsDynObject(lowerer, element),
    );
  if (ts.isObjectLiteralExpression(expr))
    return expr.properties.nodes.some(
      (property) =>
        (ts.isPropertyAssignment(property) && jsHoldsDynObject(lowerer, property.initializer)) ||
        (ts.isShorthandPropertyAssignment(property) &&
          ts.isIdentifier(property.name) &&
          jsHoldsDynObject(lowerer, property.name)),
    );
  return false;
}

/** JavaScript: whether `expr` reads a RAW JavaScript value — a binding whose
 * STORAGE is a jsword (a dynamic-tier local) or a checked-dynamic value the
 * checker still types narrowly. Array literals and spreads answer through
 * their elements (`[...[lane]]` has a spread element, not a binding). */
export function jsValueStorageIsRaw(lowerer: Lowerer, expr: ts.Expression): boolean {
  let value: ts.Expression = expr;
  while (ts.isParenthesizedExpression(value)) value = value.expression;
  if (ts.isIdentifier(value)) {
    const stored = lowerer.peekLocal(value)?.type ?? lowerer.globalOf(value)?.type;
    return stored?.kind === "jsword" || stored?.kind === "dyn";
  }
  if (ts.isArrayLiteralExpression(value))
    return value.elements.nodes.some(
      (element) =>
        !ts.isOmittedExpression(element) &&
        jsValueStorageIsRaw(lowerer, ts.isSpreadElement(element) ? element.expression : element),
    );
  if (ts.isObjectLiteralExpression(value))
    return value.properties.nodes.some(
      (property) =>
        ts.isPropertyAssignment(property) && jsValueStorageIsRaw(lowerer, property.initializer),
    );
  const lowered = tryLowerExpression(lowerer, value);
  return lowered?.type.kind === "jsword" || lowered?.type.kind === "dyn";
}

/** An UNCHECKED JavaScript array literal holding a raw JS value. */
export function jsArrayHoldsRawValue(lowerer: Lowerer, expr: ts.Expression): boolean {
  let literal: ts.Expression = expr;
  while (ts.isParenthesizedExpression(literal)) literal = literal.expression;
  if (!ts.isArrayLiteralExpression(literal)) return false;
  return literal.elements.nodes.some(
    (element) =>
      !ts.isOmittedExpression(element) &&
      jsValueStorageIsRaw(lowerer, ts.isSpreadElement(element) ? element.expression : element),
  );
}

/** `derived` is `base` or extends it (`class Dog extends Animal`). */
function classIsOrExtends(lowerer: Lowerer, derived: string, base: string): boolean {
  for (let info = lowerer.classes.get(derived) ?? null; info; info = info.base) {
    if (info.def.name === base) return true;
  }
  return false;
}

/** A JavaScript array literal whose inferred element type spells ONE class
 * constructor while the literal names a constructor that type REJECTS
 * (`const classes = [A, B]`: tsc's best common type is the first element's
 * `typeof A`). The literal is a fresh array of every constructor it names,
 * so a file-scope binding holds the checked-dynamic array: the spelled
 * element type would check each element against A's class key and reject B
 * at module init. A subclass element keeps the spelled class's layout —
 * the class value dispatch already accepts it, and its static element type
 * gives the better diagnostics — so only a rejected element counts. */
export function jsHoldsMixedClassConstructors(lowerer: Lowerer, expr: ts.Expression): boolean {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isArrayLiteralExpression(expr)) return false;
  const own = lowerer.mapTypeOf(lowerer.typeOf(expr));
  if (own?.kind !== "array" || own.elem.kind !== "classval") return false;
  let mixed = false;
  for (const element of expr.elements.nodes) {
    if (ts.isSpreadElement(element) || ts.isOmittedExpression(element)) return false;
    const elementType = lowerer.mapTypeOf(lowerer.typeOf(element));
    if (elementType?.kind !== "classval") return false;
    if (!classIsOrExtends(lowerer, elementType.className, own.elem.className)) mixed = true;
  }
  return mixed;
}

/** The literal is the source of an array destructuring: an assignment's
 * right side or a declaration's initializer under an array pattern. */
function isPatternSource(expr: ts.ArrayLiteralExpression): boolean {
  let node: ts.Node = expr;
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  if (ts.isBinaryExpression(parent))
    return (
      parent.right === node &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isArrayLiteralExpression(parent.left)
    );
  return (
    ts.isVariableDeclaration(parent) &&
    parent.initializer === node &&
    ts.isArrayBindingPattern(parent.name)
  );
}

/** An empty TypeScript literal whose own type is `never[]`: tsc's type for
 * `[]` with no contextual array type (`return []` in an async function,
 * whose contextual type is `string[] | PromiseLike<string[]>`; `{ files: [] }`).
 * It holds no element, as the empty tuple does, so it builds as the
 * unit-only element array, and a typed array slot that receives the
 * literal itself builds the slot's empty array instead (widthCoerce).
 * never's f64 element mapping would make it a `number[]`, which no
 * `string[]` slot accepts. */
function emptyNeverLiteral(lowerer: Lowerer, expr: ts.ArrayLiteralExpression): boolean {
  // On the WasmGC emitter `never[]` is the browser target's dynamic array (type-mapper.ts), as in the fork.
  if (wasmGcEmitterTarget()) return false;
  if (expr.elements.nodes.length > 0 || isJsSourceFile(ts.getSourceFileOfNode(expr))) return false;
  const own = lowerer.typeOf(expr);
  return (
    lowerer.checker.isArrayType(own) &&
    (lowerer.checker.getTypeArguments(own as ts.TypeReference)[0]!.flags & ts.TypeFlags.Never) !== 0
  );
}

/** `[a, b, c]`. The element type comes from the contextual type when tsc
 * has one (`const a: number[] = []`, arguments, nested literals) and from
 * the literal's own inferred type otherwise. A bare `[]` with no context
 * is `never[]` — unmappable, rejected with the component fence (SC2009). `expected` overrides
 * the contextual lookup where the caller knows the slot's array type and
 * tsc's API doesn't surface it (ternary arms under an array context —
 * tsc accepts the arm covariantly, but a tagged element representation
 * must be BUILT as the slot's element type). */
/** The checker type of `node` admits undefined. */
function mayHoldUndefined(lowerer: Lowerer, node: ts.Expression): boolean {
  const type = lowerer.typeOf(node);
  const parts = type.isUnionType() ? ts.constituentTypes(type) : [type];
  return parts.some((part) => (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0);
}

/** The contextual type an inferred destructuring pattern supplies to a
 * literal under it: a positional tuple whose positions are `any` (the
 * checker's placeholder for "the pattern binds this position"). */
function patternTupleContext(lowerer: Lowerer, expr: ts.ArrayLiteralExpression): boolean {
  const ctx = lowerer.checker.getContextualType(expr);
  return (
    ctx !== undefined &&
    lowerer.checker.isTupleType(ctx) &&
    lowerer.checker
      .getTypeArguments(ctx as ts.TypeReference)
      .some((type) => (type.flags & ts.TypeFlags.Any) !== 0)
  );
}

export function lowerArrayLiteral(
  lowerer: Lowerer,
  expr: ts.ArrayLiteralExpression,
  expected?: (IrType & { kind: "array" }) | (IrType & { kind: "record" }),
): IrExpr {
  // A prefix property the distributed conditional spread already evaluated
  // once (spreadOnceBindings, lowerDistributedUnionSpread): the arm builds
  // read the bound value instead of building the array again. The check
  // sits here as well as in lowerExpr and lowerObjectLiteral because an arm
  // build enters this function directly for an array-valued property.
  const spreadOnce = lowerer.spreadOnceBindings.get(expr);
  if (spreadOnce !== undefined) return spreadOnce;
  const loc = locOf(expr);
  // A JavaScript literal with holes (`[, , , x]`, esbuild's decorator helpers) is a sparse array: built as a dyn array
  // with undefined in each hole, whose holes are then deleted, so `0 in a`, Object.keys and forEach see none. The
  // length is the literal's (`[1, ,]` is 2: a trailing comma ends the list).
  if (isJsSourceFile(ts.getSourceFileOfNode(expr)) && expr.elements.nodes.some(ts.isOmittedExpression)) {
    const holes: number[] = [];
    const elems = expr.elements.nodes.map((el, index): IrExpr => {
      if (ts.isOmittedExpression(el)) {
        holes.push(index);
        return dynUndefinedExpr(loc);
      }
      if (ts.isSpreadElement(el))
        lowerer.unsupported("SC1090", el, "spread elements in an array literal with holes");
      return lowerer.coerceToExpected(lowerer.lowerExpr(el), DYN);
    });
    const tmp = lowerer.declareHiddenLocal("%sparse", DYN);
    const ref = (): IrExpr => ({ kind: "varRef", localId: tmp.id, type: DYN, loc });
    const value: IrExpr = {
      kind: "seqExpr",
      type: DYN,
      loc,
      result: ref(),
      stmts: [
        { kind: "varDecl", localId: tmp.id, init: { kind: "dynArrLit", elems, type: DYN, loc }, loc },
        ...holes.map(
          (index): IrStmt => ({
            kind: "exprStmt",
            loc,
            expr: {
              kind: "libCall",
              fn: "dyn.keyDelete",
              type: VOID,
              loc,
              args: [
                ref(),
                { kind: "strLit", value: String(index), type: STRING, loc },
                { kind: "boolLit", value: true, type: BOOL, loc },
              ],
            },
          }),
        ),
      ],
    };
    return expected ? lowerer.coerceInto(expr, value, expected) : value;
  }
  const ctxType = lowerer.checker.getContextualType(expr);
  // `as const satisfies readonly T[]` checks against an array but keeps
  // the literal's inferred tuple type. Build that shape; an actual array
  // destination can use the ordinary tuple-to-array coercion afterward.
  const tsType = underConstAssertion(expr)
    ? lowerer.typeOf(expr)
    : (ctxType ?? lowerer.typeOf(expr));
  let mapped = expected ?? lowerer.mapTypeOf(tsType);
  // An UNCHECKED JavaScript array literal holding a raw JS value builds
  // checked-dynamic REGARDLESS of the destination: an expected type here is
  // the checker's inference for an unannotated binding (`var lane = u.lane
  // & -1; lane = u.cb; var arr = [lane]` keeps `lane` a number), and
  // honoring it converts the element on the way in — throwing where Node
  // stores it. This is the ONE element rule not gated on `expected`; the
  // rules below keep their gates for TypeScript and checked JavaScript.
  // A literal already building AT a checked-dynamic element destination
  // (the spread builder's `arrayOf(DYN)` call below) coerces every element
  // at that boundary; re-applying the rule to it would re-enter this
  // function forever for a spread of a raw value.
  const buildingDynElements = expected?.kind === "array" && expected.elem.kind === "dyn";
  if (
    !buildingDynElements &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    !lowerer.checkedJsFile(ts.getSourceFileOfNode(expr)) &&
    mapped?.kind !== "dyn" &&
    jsArrayHoldsRawValue(lowerer, expr)
  )
    mapped = DYN;
  if (expected === undefined && ctxType === undefined && emptyNeverLiteral(lowerer, expr))
    mapped = arrayOf(unitOnlyUnion(lowerer.unions));
  // The empty array of a property (`content: []`) is built as the array
  // type decided for that property (empty-array-places.ts), whatever
  // untyped context the literal sits in (a callback result the checker
  // inferred from this very literal).
  if (expected === undefined && expr.elements.nodes.length === 0) {
    const place = emptyArrayLiteralPlaceType(lowerer, expr);
    if (place?.kind === "array") mapped = place;
  }
  // `[...o.files]` over an untyped empty array (`{ files: [] }`): the
  // checker types the copy `never[]` too, and it holds what the array
  // holds, so it has the array's element type (empty-array-places.ts).
  if (
    expected === undefined &&
    ctxType === undefined &&
    mapped?.kind === "array" &&
    expr.elements.nodes.length > 0 &&
    !isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    isUntypedArrayType(lowerer.checker, tsType)
  ) {
    const copied = untypedArrayExprType(lowerer, expr);
    if (copied?.kind === "array") mapped = copied;
  }
  // Inferred JavaScript arrays can contain unrelated constructors with
  // structurally equal checker types. Their native class ABIs still differ.
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    mapped?.kind === "array" &&
    mapped.elem.kind === "classval"
  )
    mapped = DYN;
  // An inferred destructuring pattern supplies a contextual [any, ...]
  // tuple. Its positions do not erase the literal's inferred element
  // types; explicit destinations already arrive through expected.
  if (
    expected === undefined &&
    ctxType &&
    lowerer.checker.isTupleType(ctxType) &&
    lowerer.checker
      .getTypeArguments(ctxType as ts.TypeReference)
      .some((type) => (type.flags & ts.TypeFlags.Any) !== 0)
  ) {
    const inferred = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (
      inferred?.kind === "array" ||
      (inferred?.kind === "record" && lowerer.shapes.get(inferred.shapeId)?.tuple)
    )
      mapped = inferred;
  }
  // A destructuring pattern's implied type ends in a rest element
  // (`[h, ...t] = [1, 2, 3]` supplies `[number, ...number[]]`), which maps
  // to an array. The literal keeps its own fixed tuple layout, read by
  // position like any tuple source.
  if (
    expected === undefined &&
    ctxType &&
    isPatternSource(expr) &&
    lowerer.checker.isTupleType(ctxType) &&
    (
      (ctxType as ts.TupleTypeReference).getTarget() as ts.TupleType | undefined
    )?.elementFlags?.some((flag) => (flag & ts.ElementFlags.Rest) !== 0)
  ) {
    const own = lowerer.mapTypeOf(lowerer.typeOf(expr));
    if (own?.kind === "record" && lowerer.shapes.get(own.shapeId)?.tuple) mapped = own;
  }
  // A JS literal whose OWN inferred type is never-tainted
  // (neverTaintedJsType — the evolving `const gb = []`, the mixed
  // command tuple `['pwd', []]`) carries no element information: route
  // it to the checked-dynamic tree fallback below rather than letting never's f64
  // representation build a static number array (a later dyn push would
  // throw "expected number at $, got string"; the tuple's union arm
  // would re-tag as number[] and fence). A REAL slot still wins:
  // `expected`, a contextual array/tuple, or a contextual union's
  // single array arm all provide element information first.
  // (The contextual lookup can answer the binding's own tainted
  // inference back — `const cmd = ['pwd', []]` — so the slot test is a
  // taint test on whichever type mapped, not a presence test.)
  const neverTaintedOwnJs =
    expected === undefined && neverTaintedJsType(lowerer, expr, lowerer.typeOf(expr));
  if (expected === undefined && neverTaintedJsType(lowerer, expr, tsType)) mapped = null;
  // A union-typed slot (`const x: string[] | number = [..]`) contextually
  // types the literal as the union; build the literal as its OWN type and
  // let the slot's coercion wrap it into the union. An unknown-typed slot
  // (`JSON.stringify([1, 2])`) likewise: build the literal's own type. An
  // UNMAPPABLE context falls back the same way — a destructuring pattern
  // without annotations contextually types its initializer `[any]`, while
  // the literal's own inferred type is the real tuple.
  if (!mapped || mapped.kind === "union" || mapped.kind === "dyn") {
    const ctxUnion = mapped?.kind === "union" ? mapped : null;
    const ctxUnmapped = mapped === null;
    mapped = lowerer.mapTypeOf(lowerer.typeOf(expr));
    // The never-tainted own type carries no element information here
    // either (the JS story above) — only a contextual union's single
    // array arm below may still supply a static home.
    if (neverTaintedOwnJs) mapped = null;
    if (ctxUnmapped && emptyNeverLiteral(lowerer, expr))
      mapped = arrayOf(unitOnlyUnion(lowerer.unions));
    // An EMPTY literal in a union slot (`const t: string[] | undefined =
    // []`, the `[]` default argument against `string[] | undefined`) has
    // no useful own type: it builds as the union's first array arm (the
    // emptyArrayLiteralArm rule) and the slot's coercion wraps it.
    if (ctxUnion) {
      const def = lowerer.unions.get(ctxUnion.unionId);
      const arm = emptyArrayLiteralArm(expr, def?.arms ?? []);
      if (arm) mapped = arm;
    }
    // A NON-EMPTY literal whose own type has no static home (the JS dyn
    // fallback — a null/dyn mapping, or an inference that degraded to a
    // unit-only-element array over non-unit elements) under a union
    // with exactly ONE array-family arm — an array, or an
    // arity-matching tuple (the option-table `default: [{ value: [] }]`
    // shape): build AS that arm, exactly the empty-literal rule above;
    // the slot's coercion wraps it.
    if (ctxUnion && expr.elements.nodes.length > 0) {
      // A unit-only-element array (`(null | undefined)[]`) cannot hold
      // non-unit elements — neither as the literal's own mapping nor as
      // a competing union arm.
      const nonUnitElems = expr.elements.nodes.some(
        (el) =>
          !ts.isOmittedExpression(el) &&
          el.kind !== ts.SyntaxKind.NullKeyword &&
          !(ts.isIdentifier(el) && el.text === "undefined"),
      );
      const ownUnhelpful =
        mapped === null ||
        mapped.kind === "dyn" ||
        // The checker echoing the context union back as the literal's
        // own type decides nothing either — nor does an island ('any')
        // residue under a STATIC union slot.
        mapped.kind === "union" ||
        mapped.kind === "jsval" ||
        (mapped.kind === "array" && nonUnitElems && lowerer.unitOnlyElem(mapped.elem));
      if (ownUnhelpful) {
        const def = lowerer.unions.get(ctxUnion.unionId);
        const arms = (def?.arms ?? []).filter(
          (a) =>
            (a.kind === "array" && !(nonUnitElems && lowerer.unitOnlyElem(a.elem))) ||
            (a.kind === "record" &&
              !!lowerer.shapes.get(a.shapeId)?.tuple &&
              lowerer.shapes.get(a.shapeId)!.fields.length === expr.elements.nodes.length),
        );
        if (arms.length === 1) mapped = arms[0]!;
      }
    }
    // A NON-EMPTY literal whose own type is an array, under a union with
    // exactly one array arm and no tuple arm (`[1, { n: true }]` in a
    // `Json[]` arm of a recursive `Json`): the checker types each element
    // from the arm, so its object literals lower as the arm's elements,
    // and the literal's own element type (`number | { n: boolean }`)
    // cannot hold them. Build it as the arm; its value only flows into the
    // union slot.
    if (ctxUnion && expr.elements.nodes.length > 0 && mapped?.kind === "array") {
      const def = lowerer.unions.get(ctxUnion.unionId);
      const arrayArms = def?.arms.filter((a) => a.kind === "array") ?? [];
      const tupleArms =
        def?.arms.filter((a) => a.kind === "record" && !!lowerer.shapes.get(a.shapeId)?.tuple) ??
        [];
      if (arrayArms.length === 1 && tupleArms.length === 0) mapped = arrayArms[0]!;
    }
  }
  // A Date's toJSON() element keeps its null in a literal with no declared
  // destination: the lib types say string.
  if (
    !expected &&
    mapped?.kind === "array" &&
    mapped.elem.kind === "string" &&
    expr.elements.nodes.some((element) => isDateJsonSource(lowerer, element))
  )
    mapped = { kind: "array", elem: dateJsonType(lowerer) };
  // An array literal inside an npm-static implicit-any instance can
  // inherit the checker's poisoned any[] context even after the
  // active binding gives every element one concrete lowering. Recover a
  // static array only when every spelled element lowers to the same
  // supported type. An explicit checked-dynamic destination still owns
  // the later slot coercion; heterogeneous literals, holes, and spreads
  // keep the checked-dynamic fallback below.
  if (
    lowerer.implicitParamTypes !== null &&
    npmStaticPackageOfPath(ts.getSourceFileOfNode(expr).fileName) !== null &&
    (mapped === null ||
      mapped.kind === "dyn" ||
      (mapped.kind === "array" && mapped.elem.kind === "dyn")) &&
    expr.elements.nodes.length > 0 &&
    expr.elements.nodes.every(
      (element) => !ts.isSpreadElement(element) && !ts.isOmittedExpression(element),
    )
  ) {
    const elements = expr.elements.nodes.map((element) => tryLowerExpression(lowerer, element));
    const first = elements[0];
    if (
      first !== undefined &&
      first !== null &&
      isSupportedArrayElem(first.type) &&
      elements.every((element) => element !== null && typeEquals(element.type, first.type))
    ) {
      mapped = arrayOf(first.type);
    }
  }
  if (!expected && isJsSourceFile(ts.getSourceFileOfNode(expr)) && mapped?.kind === "array") {
    const elem = mapped.elem;
    const arms = elem.kind === "union" ? lowerer.unions.get(elem.unionId)?.arms : [elem];
    if (arms?.length && arms.every((arm) => arm.kind === "classval")) mapped = DYN;
    // Inferred JavaScript literals mixing promises and plain values
    // (`[Promise.resolve(1), 2]`) keep the checked-dynamic array: their
    // consumers (Readable.from, Promise.all over iterators) inspect each
    // element at run time.
    if (maybePromiseUnionOf(lowerer, elem)) mapped = DYN;
  }
  // `[Plain, Item, Box] as unknown as Target[]`: constructors that no typed list holds, a generic class among them.
  if (
    !expected &&
    tsUntyped() &&
    mapped === null &&
    expr.elements.nodes.length > 0 &&
    expr.elements.nodes.every(
      (element) => lowerer.checker.getConstructSignatures(lowerer.typeOf(element)).length > 0,
    )
  )
    mapped = DYN;
  // JavaScript infers a field or binding that starts null as null, and later writes do not widen it: an array literal
  // of such reads (Babylon Lite's `[rt._colorTexture, rt._depthTexture]`, both fields initialized null and filled
  // with textures) holds whatever they hold now. Unless every element is spelled null or undefined, its elements
  // are dyn.
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    mapped?.kind === "array" &&
    lowerer.unitOnlyElem(mapped.elem)
  ) {
    const spelledUnit = (element: ts.Expression): boolean => {
      let e = element;
      while (ts.isParenthesizedExpression(e)) e = e.expression;
      return (
        e.kind === ts.SyntaxKind.NullKeyword ||
        ts.isVoidExpression(e) ||
        (ts.isIdentifier(e) && e.text === "undefined")
      );
    };
    if (
      expr.elements.nodes.some(
        (element) => !ts.isOmittedExpression(element) && !spelledUnit(element),
      )
    )
      mapped = arrayOf(DYN);
  }
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    expr.elements.nodes.some(
      (element) =>
        ts.isSpreadElement(element) &&
        tryLowerExpression(lowerer, element.expression)?.type.kind === "dyn",
    )
  )
    mapped = DYN;
  // An element that is an existing checked-dynamic object (a file-scope
  // object literal binding, or a literal holding one) keeps its identity
  // only in a checked-dynamic array: a static element type would copy it.
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    mapped?.kind !== "dyn" &&
    expr.elements.nodes.some(
      (element) => !ts.isSpreadElement(element) && jsHoldsDynObject(lowerer, element),
    )
  )
    mapped = DYN;
  // An element the checker types as only `undefined` or `null` while the
  // binding it reads holds another value (NarrowingStability
  // restoredNothingRead: `let c = void 0; c = 4; [c]`): the checker's element
  // type cannot hold the value, so the literal is checked-dynamic.
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    mapped?.kind !== "dyn" &&
    expr.elements.nodes.some(
      (element) =>
        !ts.isSpreadElement(element) &&
        !ts.isOmittedExpression(element) &&
        lowerer.narrowing.restoredNothingRead(element) !== null,
    )
  )
    mapped = DYN;
  // An EMPTY literal under a CONST ASSERTION whose type queries panicked
  // (tsgo's readonly-[] TupleType conversion — the facade answers `any`,
  // which maps to nothing statically and to an island value under
  // --dynamic): the value is provably the empty tuple; ride the
  // unit-element array, mapType's own `[] as const` rule.
  if (
    (mapped === null || mapped.kind === "jsval") &&
    expr.elements.nodes.length === 0 &&
    (tsType.flags & ts.TypeFlags.Any) !== 0 &&
    underConstAssertion(expr)
  ) {
    mapped = arrayOf(unitOnlyUnion(lowerer.unions));
  }
  // Heterogeneous JavaScript object arrays must retain each literal's
  // real keys. A structural union can otherwise drop descriptor fields.
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    mapped?.kind === "array" &&
    mapped.elem.kind === "union" &&
    expr.elements.nodes.some(ts.isObjectLiteralExpression)
  )
    mapped = DYN;
  // JavaScript on the native page lane keeps its variables untyped, so a typed list of lists or objects would be filled
  // with checked copies of them (`[list, other]`, `[["k", list]]`): the literal holds the values themselves.
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    nativePageWithoutEngine() &&
    nativeAnyEnabled() &&
    ((patternSourceLiteral(expr) && (mapped?.kind === "jsval" || patternTakesMore(expr))) ||
      expr.elements.nodes.some(lowerer.untypedMayMiss) ||
      (mapped?.kind === "array"
        ? lowerer.boxesByReference(mapped.elem)
        : mapped?.kind === "record" &&
          (lowerer.shapes.get(mapped.shapeId)?.tuple ?? false) &&
          lowerer.shapes
            .get(mapped.shapeId)!
            .fields.some((field) => lowerer.boxesByReference(field.type))))
  )
    mapped = DYN;

  // A TUPLE-typed slot (`const t: [string, number] = ["a", 1]`): the
  // literal constructs the tuple's record shape — one positional field
  // per element, source order (which IS index order, so evaluation order
  // is JS-exact). tsc has already checked the arity; the recount below
  // backstops `as` smuggling. Fixed tuple spreads have known positions.
  if (mapped?.kind === "record") {
    const shape = lowerer.shapes.get(mapped.shapeId);
    if (shape?.tuple) {
      const spread = expr.elements.nodes.find(ts.isSpreadElement);
      if (spread) {
        // A destructuring pattern supplies this positional context, and one
        // of the positions can spread a VARIABLE-length array (`[...m, 0,
        // 0, 1]` into nine targets): the value's length is the spread's, so
        // no fixed shape holds it. The literal builds the array it is, and
        // the pattern reads it by index — absent positions answer undefined
        // and extra ones drop, exactly as Node's destructuring of it does.
        if (
          patternTupleContext(lowerer, expr) &&
          expr.elements.nodes.some(
            (el) =>
              ts.isSpreadElement(el) && !lowerer.checker.isTupleType(lowerer.typeOf(el.expression)),
          )
        ) {
          // The element type comes from the positions themselves, not from
          // the pattern's contextual tuple (whose `any` positions map to the
          // checked-dynamic tree): a dynamic element would turn a missing
          // position into the checked read's TypeError instead of the
          // undefined Node binds. A spread contributes its array's element
          // type (a fixed tuple spread its positions); mixed positions keep
          // a union, and an unreadable set stays dynamic.
          const candidates: IrType[] = [];
          const note = (t: IrType | null, arm = false): void => {
            if (t === null) return;
            if (t.kind === "union") {
              for (const inner of lowerer.unions.get(t.unionId)?.arms ?? []) note(inner, true);
              return;
            }
            // A position that is itself the unit value adds no element type;
            // a unit ARM of the source's element type is a real value.
            if (isUnitType(t) && !arm) return;
            if (!candidates.some((c) => typeEquals(c, t))) candidates.push(t);
          };
          for (const el of expr.elements.nodes) {
            if (ts.isOmittedExpression(el)) continue;
            const mappedEl = lowerer.mapTypeOf(
              lowerer.typeOf(ts.isSpreadElement(el) ? el.expression : el),
            );
            if (mappedEl === null) continue;
            if (!ts.isSpreadElement(el)) {
              note(mappedEl);
              continue;
            }
            if (mappedEl.kind === "array") {
              note(mappedEl.elem);
              continue;
            }
            const spreadShape =
              mappedEl.kind === "record" ? lowerer.shapes.get(mappedEl.shapeId) : undefined;
            if (spreadShape?.tuple) for (const field of spreadShape.fields) note(field.type);
          }
          const elem: IrType =
            candidates.length === 0
              ? DYN
              : candidates.length === 1
                ? candidates[0]!
                : { kind: "union", unionId: lowerer.unions.intern(candidates) };
          return lowerArrayLiteral(lowerer, expr, arrayOf(elem) as IrType & { kind: "array" });
        }
        return lowerTupleSpreadLiteral(lowerer, expr, mapped, shape);
      }
      if (expr.elements.nodes.length !== shape.fields.length) {
        // tsc padded an UNDER-LENGTH literal against an optional-element
        // tuple context (`options || []` with `options?: [string?,
        // number?]` — the instantiated type spells every position, the
        // literal spells fewer): no fixed shape holds it, but the
        // engine's real arrays do — under --dynamic the literal builds
        // island-native with its ACTUAL elements, length exact. Static
        // builds keep the type fence (badType's dynamic probe tells the
        // --dynamic story).
        if (
          lowerer.dynamic &&
          expr.elements.nodes.length < shape.fields.length &&
          expr.elements.nodes.every((el) => !ts.isOmittedExpression(el))
        ) {
          return {
            kind: "jsOp",
            op: "arrLit",
            args: expr.elements.nodes.map((el) => lowerer.jsvalIn(lowerer.lowerExpr(el), el)),
            type: JSVAL,
            loc,
          };
        }
        lowerer.badType(expr, tsType);
      }
      const byName = new Map(shape.fields.map((f) => [f.name, f.type]));
      const fields = expr.elements.nodes.map((el, i) => {
        const fieldType = byName.get(String(i));
        if (!fieldType) lowerer.badType(el, lowerer.typeOf(el));
        // A HOLE (`[x = 23] = [,]`, `f([,])` through a tuple parameter):
        // the positional field reads as the undefined every read of a hole
        // answers, and the property does not exist, so `in`, Object.keys
        // and the own-key probes skip it — the field's absent state. A
        // position typed without undefined keeps the element's own
        // refusal, since a hole is not a value the field can hold.
        if (ts.isOmittedExpression(el)) {
          const absent = lowerer.absentFieldValue(fieldType, locOf(el));
          if (absent !== null) return { name: String(i), value: absent };
          return {
            name: String(i),
            value: lowerer.coerceInto(
              el,
              { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: locOf(el) },
              fieldType,
            ),
          };
        }
        return { name: String(i), value: lowerer.lowerExprExpecting(el, fieldType) };
      });
      return { kind: "recordLit", fields, type: mapped, loc };
    }
  }
  // SCRIPTC_JS_SPECULATIVE_TYPES=1: whoever holds a JavaScript array may store any value in it, so an inferred
  // scalar element type is a description: the literal builds a generic array.
  if (
    !expected &&
    (jsTypeIsDescription(expr) || jsContextualDescription(lowerer.checker, expr)) &&
    mapped &&
    !expr.elements.nodes.some((el) => ts.isOmittedExpression(el)) &&
    jsScalarArray(mapped, (id) => lowerer.unions.get(id)?.arms)
  )
    mapped = DYN;
  // ... and so is a callable element type: its parameter types come from JSDoc (a typed signature would check every
  // function stored in the array against it).
  if (
    !expected &&
    jsTypeIsDescription(expr) &&
    mapped?.kind === "array" &&
    !expr.elements.nodes.some((el) => ts.isOmittedExpression(el)) &&
    (mapped.elem.kind === "func" ||
      (mapped.elem.kind === "union" &&
        (lowerer.unions.get(mapped.elem.unionId)?.arms ?? []).some((arm) => arm.kind === "func")))
  )
    mapped = DYN;
  // Every mode: an element untyped arithmetic produced may be a BigInt the checker calls a number (js-number-taint.ts).
  if (
    !expected &&
    isJsSourceFile(ts.getSourceFileOfNode(expr)) &&
    mapped?.kind === "array" &&
    hasNumberArm(mapped.elem, (id) => lowerer.unions.get(id)?.arms) &&
    !expr.elements.nodes.some((el) => ts.isOmittedExpression(el)) &&
    numberTaintFor(lowerer.checker).elementsMaybe(expr)
  )
    mapped = DYN;
  if (!mapped || mapped.kind !== "array") {
    // The JS declaration fallback, literal-side: an element type with no
    // static home (a string | string[] mixed command tuple, an evolving
    // []) builds as a dyn ARRAY — one dyn value whose elements each
    // convert through the usual boundary (dynFrom's JSON-safe domain);
    // an element that cannot convert fences per element. length/index
    // reads and dynamic consumers ride the keyed-dyn paths. TS literals
    // take the same build when the slot ITSELF is checked-dynamic — an
    // `unknown[]` annotation or a collapsed `(string | object)[]` maps
    // to DYN wholesale now (mapType's dyn-element array rule), so the
    // literal IS the dyn array.
    if (
      isJsSourceFile(ts.getSourceFileOfNode(expr)) ||
      mapped?.kind === "dyn" ||
      lowerer.checkerAnyArray(expr)
    ) {
      if (expr.elements.nodes.some(ts.isSpreadElement)) {
        // Native collection drains return vectors of retained dyn
        // elements. Reuse the ordinary spread builder, then expose the
        // resulting array through the established unknown[] representation.
        const vector = lowerArrayLiteral(lowerer, expr, arrayOf(DYN) as IrType & { kind: "array" });
        return lowerer.coerceInto(expr, vector, DYN);
      }
      const elems = expr.elements.nodes.map((el): IrExpr => {
        if (ts.isSpreadElement(el)) {
          lowerer.unsupported(
            "SC1090",
            el,
            "spread elements in a dynamic (unknown[]) array literal",
          );
        }
        const v = lowerer.coerceToExpected(lowerer.lowerExpr(el), DYN);
        if (v.type.kind !== "dyn") {
          lowerer.unsupported(
            "SC1101",
            el,
            `holding '${lowerer.fmt(v.type)}' values in a dynamic (unknown[]) array literal`,
          );
        }
        return v;
      });
      return { kind: "dynArrLit", elems, type: DYN, loc };
    }
    // Browser target: an array of page-owned values (host interface
    // handles: GPUCommandBuffer[], an Iterable<GPUCommandBuffer> slot such
    // as GPUQueue.submit's WebIDL sequence) is the page's own engine
    // array. Each element is marshaled in source order; the array crosses
    // as the host handle the declared sequence position consumes.
    if (
      browserTarget() &&
      mapped?.kind === "jsval" &&
      !(tsType.flags & ts.TypeFlags.Any) &&
      expr.elements.nodes.every((el) => !ts.isSpreadElement(el) && !ts.isOmittedExpression(el))
    ) {
      return {
        kind: "jsOp",
        op: "arrLit",
        args: expr.elements.nodes.map((el) => lowerer.jsvalIn(lowerer.lowerExpr(el), el)),
        type: JSVAL,
        loc,
      };
    }
    lowerer.badType(expr, tsType);
  }
  let type = mapped as IrType & { kind: "array" };
  // An inferred array of records takes the layout of an element literal
  // whose fields widened for missing-element reads; the other elements
  // build that layout directly. An explicit destination keeps its own.
  if (!expected && type.elem.kind === "record") {
    let variant: IrType | null = null;
    for (const candidate of expr.elements.nodes) {
      let x: ts.Expression = candidate;
      while (ts.isParenthesizedExpression(x)) x = x.expression;
      if (!ts.isObjectLiteralExpression(x)) continue;
      const probe = tryLowerExpression(lowerer, x);
      if (!probe || !lowerer.isRuntimeOptionalRecordVariant(probe.type, type.elem)) continue;
      if (variant !== null && !typeEquals(variant, probe.type)) {
        variant = null;
        break;
      }
      variant = probe.type;
    }
    if (variant !== null) type = arrayOf(variant) as IrType & { kind: "array" };
  }
  // Keep the array payload type fixed. Optional reads are stored through
  // arrayValueStore, which records UNDEFINED in the state byte while the
  // payload remains number/string/etc.; widening the array element here
  // would force boxed union storage and change aliases.
  const spreads: number[] = [];
  const holes = new Set<number>();
  const runtimeOptionalElements = new Set<number>();
  let needsStateBuild = false;
  for (let i = 0; i < expr.elements.nodes.length; i++) {
    const candidate = expr.elements.nodes[i]!;
    if (ts.isSpreadElement(candidate) || ts.isOmittedExpression(candidate)) continue;
    const probe = tryLowerExpression(lowerer, candidate);
    if (probe && lowerer.runtimeOptionalWidening(probe.type, type.elem) !== null) {
      runtimeOptionalElements.add(i);
      needsStateBuild = true;
    }
  }
  // A spread before an element shifts that element's array index away
  // from its literal position by an amount only known at run time.
  const firstSpread = expr.elements.nodes.findIndex((n) => ts.isSpreadElement(n));
  const elems: IrExpr[] = expr.elements.nodes.map((el, i): IrExpr => {
    if (ts.isSpreadElement(el)) {
      // `[...xs, b]`: xs must be an array of the literal's own element
      // type — its elements copy in at construction (a fresh array,
      // JS-exact). Iterables that aren't arrays (strings, Sets, Maps)
      // and mismatched element types stay fenced. A TERNARY or ARRAY
      // LITERAL source gets the literal's own type as its expected type
      // (the conditional-spread idiom — tsc surfaces no contextual type
      // through spreads, and the arm literals must BUILD as this element
      // type). The array literal case covers a source of empty array
      // literals (`[...[[], []]]` into a `string[][]` literal): tsc infers
      // `never[][]`, which scriptc represents as `number[][]`, while the
      // slot types each empty array as the literal's element type.
      let srcNode: ts.Expression = el.expression;
      while (ts.isParenthesizedExpression(srcNode)) srcNode = srcNode.expression;
      lowerer.fenceStaticHeadersIteration(el.expression);
      // `[...(live ?? [])]` over an optional Map/Set: the collection's
      // entries when present, an empty array otherwise.
      const orEmpty = nullishCollectionOrEmpty(lowerer, el.expression);
      if (orEmpty) {
        const entries = lowerCollectionSpread(lowerer, orEmpty.collection, el.expression)!;
        const loc = locOf(el);
        const empty: IrExpr = { kind: "arrayLit", elems: [], type: entries.type, loc };
        let picked: IrExpr = {
          kind: "seqExpr",
          stmts: [orEmpty.decl],
          result: {
            kind: "ternary",
            cond: orEmpty.present,
            then: entries,
            else_: empty,
            type: entries.type,
            loc,
          },
          type: entries.type,
          loc,
        };
        if (!typeEquals(picked.type, type)) picked = lowerer.widthCoerce(picked, type) ?? picked;
        if (!typeEquals(picked.type, type)) {
          lowerer.unsupported(
            "SC1090",
            el,
            `spreading '${lowerer.fmt(picked.type)}' into a '${lowerer.fmt(type)}' literal (only a same-element-type array spreads)`,
          );
        }
        spreads.push(i);
        return picked;
      }
      // A conditional with an untyped arm (`...(d ? [d.a, d.c] : rows[0])`, `rows` held untyped) spreads as the untyped
      // value it is, through the checked iterator protocol below: its arm may be any iterable, a typed array held through
      // an untyped binding included, which a check against the literal's own array type would refuse.
      const untypedArm =
        ts.isConditionalExpression(srcNode) &&
        nativeDyn() &&
        browserTarget() &&
        [srcNode.whenTrue, srcNode.whenFalse].some(
          (arm) => tryLowerExpression(lowerer, arm)?.type.kind === "dyn",
        );
      let src =
        lowerer.lowerDynamicHeadersSpread(el.expression, type) ??
        (ts.isConditionalExpression(srcNode)
          ? ((untypedArm ? null : conditionalCollectionSpread(lowerer, srcNode, type)) ??
            lowerTernary(lowerer, srcNode, untypedArm ? DYN : type))
          : ts.isArrayLiteralExpression(srcNode)
            ? lowerer.lowerArrayLiteral(srcNode, type)
            : lowerer.lowerExpr(el.expression));
      src = lowerCollectionSpread(lowerer, src, el.expression) ?? src;
      // `[...new SymbolIterator]`: a CLASS ITERABLE drains through its
      // own protocol into a fresh element array (classIteratorDrainCall
      // — an infinite iterator loops forever, exactly Node), and the
      // spread machinery copies like any array source.
      if (src.type.kind === "object") {
        const drained = lowerer.classIteratorDrainCall(src, locOf(el), type.elem);
        if (drained) src = drained;
        // In JavaScript an iterable class whose inferred iterator shape has
        // no static protocol spreads through the runtime's iterator walk.
        else if (
          isJsSourceFile(ts.getSourceFileOfNode(el)) &&
          lowerer.classes.get(src.type.className) &&
          lowerer.findMethodOn(lowerer.classes.get(src.type.className)!, "sym:iterator")
        )
          src = lowerer.coerceInto(el.expression, src, DYN);
      }
      // A class iterable of any declared shape spreads through the checked iterator protocol.
      if (
        (src.type.kind === "object" && lowerer.isIterableObject(src.type)) ||
        (src.type.kind === "generator" && nativeDyn() && browserTarget())
      )
        src = lowerer.coerceInto(el.expression, src, DYN);
      // `[...s]` on a STRING spreads its code-point characters (the
      // string iterator's walk — astral chars whole) through the same
      // interned helper as Array.from(s); the result rides the array
      // machinery below like any string[] source.
      if (src.type.kind === "string") {
        src = strCharsCall(src, locOf(el));
      }
      // `[...typedArray]`: represented typed arrays are dense numeric
      // iterables, so drain their elements into the fresh number[] that
      // the surrounding array literal will copy. In particular this is
      // the Uint8Array-to-Array bridge (`[...u8]`), with element values
      // read rather than backing bytes for the wider typed-array kinds.
      if (src.type.kind === "bytes") {
        src = {
          kind: "bytesIntrinsic",
          method: "toArray",
          receiver: src,
          args: [],
          type: arrayOf(F64),
          loc: locOf(el),
        };
      }
      // A union of typed arrays and number arrays (indexed-unions.ts):
      // each arm's elements as a number[].
      const indexedArms = indexedUnionArms(lowerer, src.type);
      if (indexedArms) src = lowerIndexedUnionToArray(lowerer, src, indexedArms, locOf(el));
      // `[...obj]` over a class whose [Symbol.iterator] is a generator
      // method spreads the generator that method returns.
      src = classGeneratorIterable(lowerer, src) ?? src;
      // `[...it]` over a generator (or an iterator adapted into one):
      // drain it once, in order, into a fresh element array.
      if (src.type.kind === "generator") {
        const drained = generatorDrain(
          lowerer,
          src,
          type.elem,
          locOf(el),
          type.optionalElements === true,
        );
        if (drained) src = drained;
      }
      // A PAGE iterable (`[...json.nodes]` over an `any` value) drains through the
      // page's own iterator protocol; scalar elements validate as they land.
      src = pageIterableSpread(lowerer, src, el.expression, type) ?? src;
      // `[...sp]` and `[...sp.entries()]` over a URLSearchParams: its
      // checked-dynamic view iterates the live pair list, and the drained
      // [name, value] pairs convert to the literal's tuple elements.
      const searchParamsSource =
        isSearchParamsIterable(lowerer, el.expression) ||
        isMimeParamsIterable(lowerer, el.expression);
      if (src.type.kind === "searchParams") src = lowerer.coerceInto(el.expression, src, DYN);
      // A native checked iterable can supply scalar elements even when
      // the checker inferred a typed array from its producer. Drain once
      // and validate the elements before the ordinary spread copy.
      if (
        src.type.kind === "dyn" &&
        (type.elem.kind === "dyn" ||
          type.elem.kind === "f64" ||
          type.elem.kind === "string" ||
          type.elem.kind === "bool" ||
          searchParamsSource ||
          (nativeDyn() && browserTarget()) ||
          canDynCheckTo(
            type.elem,
            (id) => lowerer.shapes.get(id),
            (id) => lowerer.unions.get(id),
          ))
      ) {
        src = lowerer.coerceInto(
          el.expression,
          checkedIteratorPack(lowerer, src, notIterableSpelling(el.expression), locOf(el)),
          type,
        );
      }
      // A same-family array whose ELEMENT lifts (string[] into a
      // (string | symbol)[] literal — per-element wrap/width copy):
      // the interned width helper reshapes before the spread copies.
      // A fixed TUPLE (`[...FILES]` with FILES typed `[string, string,
      // string]`) spreads its positions in order: the width helper copies
      // the tuple's fields into an array of the literal's element type.
      if (
        (src.type.kind === "array" ||
          (src.type.kind === "record" && lowerer.shapes.get(src.type.shapeId)?.tuple === true)) &&
        !typeEquals(src.type, type)
      ) {
        const w = lowerer.widthCoerce(src, type);
        if (w) src = w;
      }
      // experimentalTsUntyped: elements of another type are checked one by one, as untyped values.
      if (tsUntyped() && !typeEquals(src.type, type) && src.type.kind === "array") {
        src = lowerer.coerceInto(
          el.expression,
          checkedIteratorPack(
            lowerer,
            lowerer.coerceInto(el.expression, src, DYN),
            notIterableSpelling(el.expression),
            locOf(el),
          ),
          type,
        );
      }
      // `[...maybe]` over a source the checker typed WIDER than the
      // iterable it holds at run time: `hex[1]` under indexed-access
      // strictness (`string | undefined`), an optional array local. Node
      // spreads whatever iterator the value has and throws the
      // not-iterable TypeError for null/undefined, so drain through the
      // checked iterator walk (the same walk the dyn source above uses)
      // and validate each element into the literal's slot.
      if (
        !typeEquals(src.type, type) &&
        widenedIterableType(lowerer, src.type) &&
        canDynCheckTo(
          type,
          (id) => lowerer.shapes.get(id),
          (id) => lowerer.unions.get(id),
        )
      ) {
        const dynSrc = lowerer.coerceInto(el.expression, src, DYN);
        src = lowerer.coerceInto(
          el.expression,
          checkedIteratorPack(lowerer, dynSrc, notIterableSpelling(el.expression), locOf(el)),
          type,
        );
      }
      // A union of tuples and arrays whose every arm converts to the
      // literal's array type: the array the value converts to spreads
      // (unionReadAsArray).
      if (!typeEquals(src.type, type)) {
        const array = unionReadAsArray(lowerer, el.expression, src, type, locOf(el.expression));
        if (array) src = array;
      }
      if (!typeEquals(src.type, type)) {
        lowerer.unsupported(
          "SC1090",
          el,
          `spreading '${lowerer.fmt(src.type)}' into a '${lowerer.fmt(type)}' literal (only a same-element-type array spreads)`,
        );
      }
      spreads.push(i);
      return src;
    }
    // A HOLE (`[,]` — an elision) remains absent. Ordinary reads still
    // answer undefined, while presence-sensitive methods and concat keep
    // the hole. The state-building path below advances length without
    // writing a value into this slot.
    if (ts.isOmittedExpression(el)) {
      needsStateBuild = true;
      holes.add(i);
      return { kind: "unitLit", unit: "undefined", type: UNDEFINED_T, loc: locOf(el) };
    }
    // `[null!]` among typed elements: the list has a state for a present undefined, and none for a null.
    if (
      tsUntyped() &&
      type.elem.kind !== "union" &&
      type.elem.kind !== "dyn" &&
      type.elem.kind !== "jsval" &&
      assertedUnit(el)
    ) {
      const missing = lowerer.withUndefinedArmOf(type.elem),
        value = missing && lowerer.wrappedUndefined(missing, locOf(el));
      if (value) {
        needsStateBuild = true;
        return value;
      }
    }
    // An ARRAY-LITERAL element under a UNION element slot whose own type
    // has no lift into the slot builds against the union's single array
    // arm instead (`['pwd', []]` as (string | string[])[] — tsc pushes no
    // contextual type through the unannotated chain, so the empty nested
    // literal types never[], whose f64-element representation re-tags
    // into nothing). One array arm is unambiguous — the union-slot rule's
    // stance; several keep the fence.
    if (type.elem.kind === "union" || type.elem.kind === "array") {
      let x: ts.Expression = el;
      while (ts.isParenthesizedExpression(x)) x = x.expression;
      if (ts.isArrayLiteralExpression(x)) {
        const ownT = lowerer.mapTypeOf(lowerer.checker.getContextualType(x) ?? lowerer.typeOf(x));
        if (ownT === null || lowerer.widthLiftPlan(ownT, type.elem) === null) {
          // An ARRAY-typed slot takes the literal directly; a union slot
          // routes through its single array arm and wraps.
          if (type.elem.kind === "array") {
            return lowerer.lowerArrayLiteral(x, type.elem);
          }
          const def = lowerer.unions.get(type.elem.unionId);
          const arrayArms = def?.arms.filter((a) => a.kind === "array") ?? [];
          if (arrayArms.length === 1) {
            const built = lowerer.lowerArrayLiteral(x, arrayArms[0] as IrType & { kind: "array" });
            return lowerer.coerceInto(el, built, type.elem);
          }
        }
      }
    }
    // Elements flow into the element slot like an assignment: union
    // elements wrap plain arm values (`[1, "a"]` as (number | string)[]),
    // holes reject inside lowerExpr.
    let lowered: IrExpr;
    const directOptionalCandidate =
      runtimeOptionalElements.has(i) ||
      // An element that can be undefined in a `(T | undefined)[]`
      // (primitiveElement) is stored as a present undefined.
      (primitiveElement(type.elem) && mayHoldUndefined(lowerer, el)) ||
      ts.isElementAccessExpression(el) ||
      (ts.isCallExpression(el) &&
        ts.isPropertyAccessExpression(el.expression) &&
        (el.expression.name.text === "pop" || el.expression.name.text === "shift"));
    if (directOptionalCandidate) {
      const raw = optionalSlotValue(lowerer, lowerer.lowerExpr(el), type);
      if (!typeEquals(raw.type, type.elem)) {
        needsStateBuild = true;
        return raw;
      }
      lowered = raw;
    } else {
      lowered = lowerer.lowerExprExpecting(el, type.elem);
      // A checked-dynamic element of a `(T | undefined)[]` can hold
      // undefined, which a check against T rejects although the element
      // type admits it: convert against the optional element type and let
      // the store keep the present undefined.
      if (
        type.optionalElements === true &&
        primitiveElement(type.elem) &&
        lowered.kind === "dynCheck" &&
        lowered.value.type.kind === "dyn"
      ) {
        const optional: IrType = {
          kind: "union",
          unionId: lowerer.unions.intern([type.elem, UNDEFINED_T]),
        };
        needsStateBuild = true;
        const checked = lowerer.coerceInto(el, lowered.value, optional);
        if (checked.kind !== "dynCheck") return checked;
        // The check runs where the literal stores its element, so a
        // failure names that position ($[0]) rather than the root. An
        // element after a spread keeps the root: the spread moves its
        // array index by an amount only known at run time.
        return firstSpread < 0 || i < firstSpread ? { ...checked, pathIndex: i } : checked;
      }
    }
    if (!typeEquals(lowered.type, type.elem)) lowerer.badType(el, lowerer.typeOf(el));
    return lowered;
  });
  if (!needsStateBuild) {
    // `[...text]`: the code points call already builds a fresh array of the
    // literal's type, so it is the literal's value, as `Array.from(text)` is.
    const only = elems[0];
    if (
      elems.length === 1 &&
      spreads.length === 1 &&
      only?.kind === "libCall" &&
      only.fn === "str.codePoints" &&
      typeEquals(only.type, type)
    )
      return { ...only, loc };
    return { kind: "arrayLit", elems, ...(spreads.length > 0 ? { spreads } : {}), type, loc };
  }
  const out = lowerer.declareHiddenLocal("%arrayLit", type);
  const outRef = varRef(out.id, type, loc);
  // Dense capacity for the elements the statements below store.
  const capacity = Math.min(elems.length - spreads.length, 1024);
  const body: IrStmt[] = [
    {
      kind: "varDecl",
      localId: out.id,
      init: {
        kind: "arrayLit",
        elems: [],
        ...(capacity > 0 ? { capacity } : {}),
        type,
        loc,
      },
      loc,
    },
  ];
  const spreadSet = new Set(spreads);
  const currentLength = (): IrExpr => ({
    kind: "arrIntrinsic",
    method: "length",
    receiver: outRef,
    args: [],
    type: F64,
    loc,
  });
  const nextLength = (): IrExpr => ({
    kind: "bin",
    op: "+",
    left: currentLength(),
    right: { kind: "numLit", value: 1, type: F64, loc },
    type: F64,
    loc,
  });
  for (let i = 0; i < elems.length; i++) {
    const el = elems[i]!;
    if (spreadSet.has(i)) {
      body.push({
        kind: "exprStmt",
        expr: {
          kind: "arrIntrinsic",
          method: "pushSpread",
          receiver: outRef,
          args: [el],
          type: F64,
          loc,
        },
        loc,
      });
      continue;
    }
    if (holes.has(i)) {
      body.push({ kind: "arraySetLength", arr: outRef, length: nextLength(), loc });
      continue;
    }
    let value = el;
    // An undefined element is stored directly (arrayValueStore).
    if (!typeEquals(value.type, type.elem) && value.type.kind !== "undefinedT") {
      const temp = lowerer.declareHiddenLocal("%arrayValue", value.type);
      body.push({ kind: "varDecl", localId: temp.id, init: value, loc });
      value = varRef(temp.id, temp.type, loc);
    }
    body.push(arrayValueStore(lowerer, outRef, currentLength(), value, type.elem, loc));
  }
  return {
    kind: "seqExpr",
    stmts: body,
    result: outRef,
    type,
    loc,
  };
}

/** Build a fixed tuple from positional elements and fixed tuple spreads.
 * Capture each value in source order: deferring the reads until recordLit
 * would observe a later element's mutations of the spread source. */
function lowerTupleSpreadLiteral(
  lowerer: Lowerer,
  expr: ts.ArrayLiteralExpression,
  type: IrType & { kind: "record" },
  shape: IrRecordShape,
): IrExpr {
  const loc = locOf(expr);
  const byName = new Map(shape.fields.map((field) => [field.name, field.type]));
  const stmts: IrStmt[] = [];
  const fields: { name: string; value: IrExpr }[] = [];
  const append = (node: ts.Expression, value: IrExpr): void => {
    const name = String(fields.length);
    const expected = byName.get(name);
    if (!expected) lowerer.badType(expr, lowerer.typeOf(expr));
    const coerced = lowerer.coerceInto(node, value, expected);
    const temp = lowerer.declareHiddenLocal("%tupleElement", expected);
    const at = locOf(node);
    stmts.push({ kind: "varDecl", localId: temp.id, init: coerced, loc: at });
    fields.push({ name, value: varRef(temp.id, expected, at) });
  };
  for (const element of expr.elements.nodes) {
    if (!ts.isSpreadElement(element)) {
      const expected = byName.get(String(fields.length));
      if (!expected) lowerer.badType(element, lowerer.typeOf(element));
      if (ts.isOmittedExpression(element)) {
        // A HOLE beside a spread is still a hole: the field's absent state,
        // as in a literal without a spread, so `in`, Object.keys and the
        // own-key probes skip the index. The absent state is a constant
        // and only legal as a direct field write, so it takes no temp. A
        // position typed without undefined keeps the element's refusal.
        const absent = lowerer.absentFieldValue(expected, locOf(element));
        if (absent !== null) {
          fields.push({ name: String(fields.length), value: absent });
          continue;
        }
        append(element, {
          kind: "unitLit",
          unit: "undefined",
          type: UNDEFINED_T,
          loc: locOf(element),
        });
        continue;
      }
      append(element, lowerer.lowerExprExpecting(element, expected));
      continue;
    }
    const source = lowerer.lowerExpr(element.expression);
    const sourceShape =
      source.type.kind === "record" ? lowerer.shapes.get(source.type.shapeId) : undefined;
    if (!sourceShape?.tuple) {
      // Empty tuples use a zero-length array representation. Preserve a
      // producing call's effects even though there are no positions to copy.
      const sourceTs = lowerer.typeOf(element.expression);
      if (
        source.type.kind === "array" &&
        lowerer.checker.isTupleType(sourceTs) &&
        lowerer.checker.getTypeArguments(sourceTs as ts.TypeReference).length === 0
      ) {
        stmts.push({ kind: "exprStmt", expr: source, loc: locOf(element) });
        continue;
      }
      lowerer.unsupported(
        "SC1090",
        element,
        "spreading a variable-length value into a fixed tuple literal",
      );
    }
    const temp = lowerer.declareHiddenLocal("%tupleSpread", source.type);
    const at = locOf(element);
    stmts.push({ kind: "varDecl", localId: temp.id, init: source, loc: at });
    const receiver = varRef(temp.id, source.type, at);
    const positions = [...sourceShape.fields].sort((a, b) => Number(a.name) - Number(b.name));
    for (const field of positions) {
      append(element.expression, {
        kind: "recordGet",
        obj: receiver,
        shapeId: sourceShape.id,
        field: field.name,
        type: field.type,
        loc: at,
      });
    }
  }
  if (fields.length !== shape.fields.length) lowerer.badType(expr, lowerer.typeOf(expr));
  return { kind: "seqExpr", stmts, result: { kind: "recordLit", fields, type, loc }, type, loc };
}


/** The index of an element access on an array or typed array. A possibly-missing number key (an
 * array or for-of element) reads like the array path's. A PAGE value (`any`: a number off parsed
 * JSON, `offsets[bv.buffer ?? 0]`) exits as the number it is declared to be -- validated, so a
 * string or object key throws the catchable TypeError instead of indexing with garbage. */
export function lowerElementIndex(lowerer: Lowerer, node: ts.Expression): IrExpr {
  const index = lowerOptionalNumber(lowerer, lowerer.lowerExpr(node), locOf(node), node);
  return index.type.kind === "jsval" ? lowerer.coerceToExpected(index, F64) : index;
}

/** A spread source whose static type is wider than the iterable it holds
 * at run time: a union of ONE iterable arm with unit arms (`string |
 * undefined` from an indexed read under indexed-access strictness, an
 * optional array local). The literal cannot copy elements off it
 * statically; the runtime value still spreads like Node's. */
export function widenedIterableType(lowerer: Lowerer, t: IrType): boolean {
  const iterable = (x: IrType): boolean =>
    x.kind === "array" || x.kind === "string" || x.kind === "generator" || x.kind === "bytes";
  if (t.kind !== "union") return false;
  const arms = lowerer.unions.get(t.unionId)?.arms ?? [];
  return (
    arms.filter((arm) => iterable(arm)).length === 1 &&
    arms.every((arm) => iterable(arm) || isUnitType(arm))
  );
}

/** Drain a checked-dynamic iterable: `next` is read once when the iterator
 * opens, as JS keeps it in the iterator record, so a `next` the iterator
 * assigns while it runs is not called. Runtime iterators step natively, and
 * other iterators call the `next` read (class methods keep their emitted
 * dispatch). `spell` is the TypeError message for a source that is not
 * iterable (notIterableSpelling). */
export function checkedIteratorPack(
  lowerer: Lowerer,
  source: IrExpr,
  spell: string,
  loc: SrcLoc,
): IrExpr {
  const name = "%iterator.pack.checked";
  if (lowerer.liftedFnNamed(name) === undefined) {
    const ref = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: DYN, loc });
    const flag = (id: string): IrExpr => ({ kind: "varRef", localId: id, type: BOOL, loc });
    const property = (key: string): IrExpr => ({
      kind: "dynKeyGet",
      value: ref("step"),
      key: { kind: "strLit", value: key, type: STRING, loc },
      type: DYN,
      loc,
    });
    const finished: IrStmt = { kind: "return", value: ref("result"), loc };
    lowerer.liftedFns.push({
      name,
      params: [
        { localId: "source", name: "source", type: DYN },
        { localId: "spell", name: "spell", type: STRING },
      ],
      returnType: DYN,
      locals: [
        ...["source", "iterator", "next", "step", "value", "result"].map((id) => ({
          id,
          name: id,
          type: DYN,
          mutable: id !== "source",
        })),
        { id: "fast", name: "fast", type: BOOL, mutable: false },
        { id: "spell", name: "spell", type: STRING, mutable: false },
      ],
      body: [
        {
          kind: "varDecl",
          localId: "iterator",
          init: {
            kind: "libCall",
            fn: "dyn.iterator",
            args: [ref("source"), { kind: "varRef", localId: "spell", type: STRING, loc }],
            type: DYN,
            loc,
          },
          loc,
        },
        {
          kind: "varDecl",
          localId: "next",
          init: {
            kind: "dynKeyGet",
            value: ref("iterator"),
            key: { kind: "strLit", value: "next", type: STRING, loc },
            type: DYN,
            loc,
          },
          loc,
        },
        {
          kind: "varDecl",
          localId: "fast",
          init: iteratorCanStep(ref("iterator"), ref("next"), loc),
          loc,
        },
        {
          kind: "varDecl",
          localId: "result",
          init: { kind: "dynArrLit", elems: [], type: DYN, loc },
          loc,
        },
        {
          kind: "while",
          cond: { kind: "boolLit", value: true, type: BOOL, loc },
          body: [
            // Declared before the branches, which each assign it: a local
            // declared in a branch is released when the branch ends.
            { kind: "varDecl", localId: "value", init: dynUndefinedExpr(loc), loc },
            ...iteratorStepChoice({
              kind: "if",
              cond: flag("fast"),
              then: [
                {
                  kind: "assign",
                  localId: "value",
                  value: {
                    kind: "libCall",
                    fn: "dyn.iteratorStep",
                    args: [ref("iterator")],
                    type: DYN,
                    loc,
                  },
                  loc,
                },
                {
                  kind: "if",
                  cond: {
                    kind: "libCall",
                    fn: "dyn.iteratorStepDone",
                    args: [ref("iterator")],
                    type: BOOL,
                    loc,
                  },
                  then: [finished],
                  else_: null,
                  loc,
                },
              ],
              else_: [
                {
                  kind: "varDecl",
                  localId: "step",
                  init: {
                    kind: "libCall",
                    fn: "dyn.iteratorResult",
                    args: [
                      {
                        kind: "dynCall",
                        callee: ref("next"),
                        receiver: ref("iterator"),
                        calleeName: "iterator.next",
                        args: [],
                        type: DYN,
                        loc,
                      },
                    ],
                    type: DYN,
                    loc,
                  },
                  loc,
                },
                {
                  kind: "if",
                  cond: {
                    kind: "dynTest",
                    test: "truthy",
                    value: property("done"),
                    type: BOOL,
                    loc,
                  },
                  then: [finished],
                  else_: null,
                  loc,
                },
                { kind: "assign", localId: "value", value: property("value"), loc },
              ],
              loc,
            }),
            {
              kind: "exprStmt",
              expr: {
                kind: "libCall",
                fn: "dyn.packPush",
                args: [ref("result"), ref("value")],
                type: VOID,
                loc,
              },
              loc,
            },
          ],
          loc,
        },
        { kind: "return", value: ref("result"), loc },
      ],
      loc,
    });
  }
  return {
    kind: "call",
    callee: name,
    args: [source, { kind: "strLit", value: spell, type: STRING, loc }],
    type: DYN,
    loc,
  };
}

/** The arms of a numeric array-like union (`ArrayLike<number>`: number[] and
 * typed arrays only), or null for any other union. */
/** A union-typed binding stored with nullish arms that the checker has
 * narrowed away at this use (`if (world) world[12]`, `if (!w) return; w[i] = v`):
 * the value retagged into the narrowed union, so element reads and writes
 * dispatch on the present arms. Anything else comes back unchanged. */
export function narrowedUnionReceiver(lowerer: Lowerer, node: ts.Expression, value: IrExpr, narrowedType: IrType & { kind: "union" }): IrExpr {
  if (value.type.kind !== "union" || value.type.unionId === narrowedType.unionId) return value;
  const stored = lowerer.unions.get(value.type.unionId)?.arms ?? [];
  const narrowed = lowerer.unions.get(narrowedType.unionId)?.arms ?? [];
  // A number-container sub-union (`ArrayLike<number>` after an `in` test
  // removed the record arm of `Vec3 | ArrayLike<number>`): the checker's
  // flow type is the sub-union, the stored value the wider union. Narrow it
  // through the sub-union bridge (the removed arms trap, the checker having
  // proved them away) so the per-arm read dispatches over the stored tag.
  if (narrowed.length >= 2 && narrowed.every((arm) => arm.kind === "bytes" || arm.kind === "array" && arm.elem.kind === "f64") &&
      !stored.every((arm) => narrowed.some((n) => typeEquals(n, arm))) &&
      narrowed.every((arm) => stored.some((s) => typeEquals(s, arm)))) {
    return lowerer.coerceInto(node, value, narrowedType);
  }
  if (!stored.some(isUnitType) || narrowed.some(isUnitType)) return value;
  if (!narrowed.every((arm) => stored.some((s) => typeEquals(s, arm)))) return value;
  return lowerer.coerceInto(node, value, narrowedType);
}

export function arrayLikeArms(lowerer: Lowerer, unionId: string): readonly IrType[] | null {
  const arms = lowerer.unions.get(unionId)?.arms;
  if (!arms || arms.length < 2) return null;
  return arms.every((arm) => (arm.kind === "array" && arm.elem.kind === "f64") || arm.kind === "bytes") ? arms : null;
}

/** `%arraylike.length.N(u)` / `%arraylike.get.N(u, i)`: the read on whichever
 * representation the value holds. A typed array reads as a typed array does
 * (an invalid index traps, divergence 4); a number[] reads like `a[i]`
 * (past the end: undefined, the undefined number). */
export function arrayLikeHelper(lowerer: Lowerer, unionId: string, op: "length" | "get" | "byteLength" | "byteOffset" | "buffer", loc: SrcLoc): string {
  const key = `arraylike:${op}:${unionId}`;
  const cached = lowerer.arrHofHelpers.get(key);
  if (cached) return cached;
  const name = keyedHelperName(lowerer, `%arraylike.${op}`, key);
  lowerer.arrHofHelpers.set(key, name);
  const unionT: IrType = { kind: "union", unionId };
  const u: IrExpr = { kind: "varRef", localId: "u.0", type: unionT, loc };
  const i: IrExpr = { kind: "varRef", localId: "i.0", type: F64, loc };
  const body: IrStmt[] = [];
  (arrayLikeArms(lowerer, unionId) ?? []).forEach((arm, tag) => {
    const narrowed: IrExpr = { kind: "unionNarrow", unionId, tag, value: u, type: arm, loc };
    let read: IrExpr;
    if (op === "byteLength" || op === "byteOffset" || op === "buffer") {
      read = { kind: "bytesIntrinsic", method: op as never, receiver: narrowed, args: [], type: op === "buffer" ? DYN : F64, loc };
    } else if (op === "length") {
      read = arm.kind === "bytes"
        ? { kind: "bytesIntrinsic", method: "length", receiver: narrowed, args: [], type: F64, loc }
        : { kind: "arrIntrinsic", method: "length", receiver: narrowed, args: [], type: F64, loc };
    } else if (arm.kind === "bytes") {
      read = { kind: "bytesIntrinsic", method: "get", receiver: narrowed, args: [i], type: F64, loc };
    } else {
      const safe = lowerSafeIndexRead(lowerer, narrowed, i, loc);
      if (!safe) throw new InternalCompilerError("lowerer bug: number[] arm has no indexed read");
      read = safe.type.kind === "union"
        ? { kind: "unionNarrow", unionId: safe.type.unionId, tag: lowerer.armTag(safe.type.unionId, F64), value: safe, type: F64, loc }
        : safe;
    }
    body.push({ kind: "if", cond: { kind: "unionIsTag", unionId, tag, negated: false, value: u, type: BOOL, loc },
      then: [{ kind: "return", value: read, loc }], else_: null, loc });
  });
  body.push({ kind: "throw", loc, value: { kind: "libCall", fn: "error.new", args: [{ kind: "strLit", value: "internal: unknown array-like representation", type: STRING, loc }], type: { kind: "object", className: "%TypeError" }, loc } });
  const params = op === "get"
    ? [{ localId: "u.0", name: "u", type: unionT }, { localId: "i.0", name: "i", type: F64 }]
    : [{ localId: "u.0", name: "u", type: unionT }];
  lowerer.liftedFns.push({ name, params, returnType: op === "buffer" ? DYN : F64, locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })), body, loc });
  return name;
}

/** Engine dyn (dyn is the page's own value): a compiled typed array's buffer
 * has no page form, so `x.buffer` lowers only as a typed-array view
 * constructor's buffer argument (`new Uint8Array(x.buffer, off, len)`). */
export function fenceEngineDynBuffer(lowerer: Lowerer, expr: ts.Expression): void {
  if (!browserTarget() || nativeDyn()) return;
  let node: ts.Node = expr;
  while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
  const parent = node.parent;
  if (ts.isNewExpression(parent) && parent.arguments?.nodes[0] === node) return;
  lowerer.unsupported("SC1090", expr, "a typed array's buffer as a value under engine dyn (it has no page form): view it directly — new Uint8Array(x.buffer, x.byteOffset, x.byteLength)");
}

const ARRAY_LIKE_MEMBERS = new Set([
  // Object.prototype
  "constructor", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString", "toString", "valueOf",
  "__proto__", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
  // Array.prototype and %TypedArray%.prototype (the names either one carries)
  "length", "at", "concat", "copyWithin", "entries", "every", "fill", "filter", "find", "findIndex", "findLast",
  "findLastIndex", "flat", "flatMap", "forEach", "includes", "indexOf", "join", "keys", "lastIndexOf", "map", "pop",
  "push", "reduce", "reduceRight", "reverse", "shift", "slice", "some", "sort", "splice", "toReversed", "toSorted",
  "toSpliced", "unshift", "values", "with", "buffer", "byteLength", "byteOffset", "set", "subarray", "BYTES_PER_ELEMENT",
]);

/** `key in arrayLike` for an array or typed array: true for 'length' and
 * the prototype members, false for other names, and for a canonical array
 * index the index itself (present iff below the value's length). */
export function arrayLikeHasKey(key: string): boolean | { index: number } {
  if (/^(0|[1-9][0-9]*)$/.test(key)) {
    const index = Number(key);
    return index < 4294967295 ? { index } : false;
  }
  return ARRAY_LIKE_MEMBERS.has(key);
}

/** `t[i] = v` with a runtime index on a tuple whose elements share one type:
 * the tuple, the index and the value evaluate once, in that order, then the
 * store selects the slot. An index outside the fixed slots throws the
 * catchable RangeError (a tuple's storage cannot grow; JS would extend the
 * array). Null for mixed-element tuples. */
export function homogeneousTupleIndexWrite(lowerer: Lowerer, expr: ts.BinaryExpression, target: ts.ElementAccessExpression, receiverIr: IrType & { kind: "record" }): IrStmt | null {
  const shapeId = receiverIr.shapeId;
  const shape = lowerer.shapes.get(shapeId);
  if (!shape?.tuple || shape.indexValue || shape.fields.length === 0) return null;
  if (!shape.fields.every((f) => Number(f.name) < shape.fields.length)) return null;
  const elemT = shape.fields[0]!.type;
  if (!shape.fields.every((f) => typeEquals(f.type, elemT))) return null;
  const obj = lowerer.lowerExpr(target.expression);
  if (obj.type.kind !== "record" || obj.type.shapeId !== shapeId) return null;
  const index = lowerer.coerceToExpected(lowerer.lowerExpr(target.argumentExpression), F64);
  if (index.type.kind !== "f64") return null;
  const loc = locOf(expr);
  const value = lowerer.lowerExprExpecting(expr.right, elemT);
  const tuple = lowerer.declareHiddenLocal("%tuple", obj.type);
  const at = lowerer.declareHiddenLocal("%index", F64);
  const val = lowerer.declareHiddenLocal("%value", elemT);
  const tupleRef: IrExpr = { kind: "varRef", localId: tuple.id, type: obj.type, loc };
  const atRef: IrExpr = { kind: "varRef", localId: at.id, type: F64, loc };
  const valRef: IrExpr = { kind: "varRef", localId: val.id, type: elemT, loc };
  let dispatch: IrStmt[] = [{
    kind: "throw",
    value: {
      kind: "libCall",
      fn: "error.new",
      args: [{ kind: "strLit", value: "tuple index out of range", type: STRING, loc }],
      type: { kind: "object", className: "%RangeError" },
      loc,
    },
    loc,
  }];
  for (let i = shape.fields.length - 1; i >= 0; i--) {
    dispatch = [{
      kind: "if",
      cond: { kind: "bin", op: "===", left: atRef, right: { kind: "numLit", value: i, type: F64, loc }, type: BOOL, loc },
      then: [{ kind: "recordSet", obj: tupleRef, shapeId, field: String(i), value: valRef, loc }],
      else_: dispatch,
      loc,
    }];
  }
  return { kind: "block", body: [
    { kind: "varDecl", localId: tuple.id, init: obj, loc },
    { kind: "varDecl", localId: at.id, init: index, loc },
    { kind: "varDecl", localId: val.id, init: value, loc },
    ...dispatch,
  ], loc };
}

/** `key in x` for an instance of the program class `className`, decided
 * from its declaration: true for a declared field, method or accessor of the
 * class or an ancestor, false for a name no subclass declares either, null
 * when presence is per-value (a subclass-only member, an interface's
 * optional-field slot, a JS class, a dynamic property bag, a builtin-rooted
 * class). */
/** A field whose topmost declaration is a bare `declare` (`declare absent?:
 * number` on a class whose bases have no such field): TS emits nothing, so
 * the property exists only once something assigns it. The native layout has
 * the slot from construction, so layout membership is not presence. */
export function freshDeclareField(lowerer: Lowerer, className: string, key: string): boolean {
  let top: ts.PropertyDeclaration | undefined;
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    const member = info.decl?.members.nodes.find((m): m is ts.PropertyDeclaration =>
      ts.isPropertyDeclaration(m) && ts.isIdentifier(m.name) && m.name.text === key);
    if (member) top = member;
  }
  return !!top && !top.initializer && !!ts.getModifiers(top)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);
}

/** A TS class (no JS, builtin or interface-extra slot named `key`) whose instances carry a dynamic property
 * bag: "declared" when the class chain declares `key`, "bag" when the name can only live in the bag. */
function classPropertyBagState(lowerer: Lowerer, className: string, key: string): "declared" | "bag" | null {
  let bag = false;
  let declared = false;
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    if (!info.decl || isJsSourceFile(info.decl.getSourceFile()) || info.builtinError || info.builtinEmitter || info.builtinStream !== undefined) return null;
    if (info.fields.has(DYN_CLASS_PROPERTIES)) bag = true;
    if (classExtraFieldsOf(lowerer, info.def.name, info.decl ?? undefined).some((extra) => extra.name === key)) return null;
    if (info.fields.has(key) || info.methods.has(key) || info.methods.has(`get:${key}`) || info.methods.has(`set:${key}`)) declared = true;
  }
  return bag ? (declared ? "declared" : "bag") : null;
}

/** A declared field of a program class that untyped code may delete (`delete o.n` on a value that can be the instance;
 * Lowerer.mayBeDeletedProperty): under native dyn its class tracks its fields' presence (class-dynamic-dispatch.ts),
 * so `key in instance` asks the instance. */
export function deletableClassField(lowerer: Lowerer, className: string, key: string): boolean {
  if (!nativeDyn()) return false;
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    if (info.def.runtime || !info.decl) return false;
    if (info.fields.has(key)) return lowerer.mayBeDeletedProperty(key);
  }
  return false;
}

function classArmHasKey(lowerer: Lowerer, className: string, key: string): boolean | null {
  for (let info = lowerer.classes.get(className) ?? null; info; info = info.base ?? null) {
    if (!info.decl || isJsSourceFile(info.decl.getSourceFile()) || info.builtinError || info.builtinEmitter || info.builtinStream !== undefined) return null;
    if (info.fields.has(DYN_CLASS_PROPERTIES)) return null;
    if (classExtraFieldsOf(lowerer, info.def.name, info.decl ?? undefined).some((extra) => extra.name === key)) return null;
    if (info.methods.has(key) || info.methods.has(`get:${key}`) || info.methods.has(`set:${key}`)) return true;
  }
  const info = lowerer.classes.get(className);
  if (!info) return null;
  // A field untyped code may delete (deletableClassField) is present per value, as a fresh `declare` field is.
  if (info.fields.has(key)) return freshDeclareField(lowerer, className, key) || deletableClassField(lowerer, className, key) ? null : true;
  // The arm also stands for every subclass: a name one of them declares is
  // present on some values only.
  const declaredBelow = (at: typeof info): boolean => at.subclasses.some((sub) =>
    sub.fields.has(key) || sub.methods.has(key) || sub.methods.has(`get:${key}`) || sub.methods.has(`set:${key}`) ||
    sub.fields.has(DYN_CLASS_PROPERTIES) || (sub.decl !== null && isJsSourceFile(sub.decl.getSourceFile())) || declaredBelow(sub));
  return declaredBelow(info) ? null : false;
}

/** A keyed record write whose receiver lowered to another type: a cast
 * (`fn as unknown as Record<string, T>`) asserted a record the value is not,
 * so there is no record to write into. */
export function keyedWriteCastFence(lowerer: Lowerer, node: ts.Node, actual: IrType, asserted: IrType): never {
  return lowerer.unsupported(
    "SC1090",
    node,
    `keyed writes through a cast to a record type the value is not ('${lowerer.fmt(actual)}' asserted as '${lowerer.fmt(asserted)}')`,
  );
}

/** Browser target: the name of an identifier whose declarations are all ambient and outside ECMAScript's own library (a global the host supplies or
 * does not), else null. A program-initialized or shadowing binding has a non-ambient declaration and is not one. */
export function hostSuppliedGlobalName(lowerer: Lowerer, node: ts.Expression): string | null {
  if (!browserTarget()) return null;
  let expr = node;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isIdentifier(expr)) return null;
  const sym = lowerer.resolveValueSymbol(expr);
  const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
  if (decls.length === 0) return null;
  for (const d of decls) {
    const file = d.getSourceFile();
    if (isEsLibFile(file.fileName)) return null;
    const ambient = file.isDeclarationFile || (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Ambient) !== 0;
    if (!ambient) return null;
    if (ts.isVariableDeclaration(d) && d.initializer !== undefined) return null;
    if (ts.isFunctionDeclaration(d) && d.body !== undefined) return null;
  }
  return expr.text;
}

/** The CommonJS wrapper binding an identifier names (CJS_WRAPPER_TYPEOF), when no binding of the program's shadows it:
 * none of its declarations is a binding of the program's (@types/node's ambient ones, or what the checker makes of a
 * CommonJS file's `exports.x = ...` and `module.exports = ...`). */
export function cjsWrapperName(lowerer: Lowerer, node: ts.Expression): string | null {
  let expr = node;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isIdentifier(expr) || !Object.hasOwn(CJS_WRAPPER_TYPEOF, expr.text)) return null;
  const sym = lowerer.resolveValueSymbol(expr) ?? lowerer.checker.getSymbolAtLocation(expr);
  const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
  const own = decls.some((d) => (ts.isVariableDeclaration(d) || ts.isParameter(d) || ts.isBindingElement(d) || ts.isFunctionDeclaration(d) ||
    ts.isClassDeclaration(d) || ts.isImportClause(d) || ts.isImportSpecifier(d) || ts.isNamespaceImport(d) || ts.isImportEqualsDeclaration(d)) &&
    !d.getSourceFile().isDeclarationFile && (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Ambient) === 0);
  return own ? null : expr.text;
}

/** An identifier naming a user-file ambient variable (`declare const X`)
 * with no value anywhere: reading it throws "X is not defined". Page-global
 * ambients of island type on the browser target are read from the page and
 * do not count. */
export function undefinedAmbientGlobal(lowerer: Lowerer, node: ts.Expression): boolean {
  let expr = node;
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  if (!ts.isIdentifier(expr) || defines().has(expr.text)) return false;
  const sym = lowerer.resolveValueSymbol(expr);
  const decls = sym ? lowerer.checker.declarationsOf(sym) : [];
  const decl = decls[0];
  if (decl === undefined || decls.length !== 1 || !ts.isVariableDeclaration(decl) || decl.initializer !== undefined ||
    !(ts.getCombinedModifierFlags(decl) & ts.ModifierFlags.Ambient) || lowerer.isStdlibFile(decl.getSourceFile()) || lowerer.isNpmFile(decl.getSourceFile())) return false;
  const declared = lowerer.mapTypeOf(lowerer.typeOf(expr));
  return pageAmbientType(declared) === null;
}

/** ToNumber of a boolean (1 / 0), or of a `boolean | number` union (each arm
 * its own way, the value evaluated once). Null for any other operand. */
function boolishToNumber(lowerer: Lowerer, raw: IrExpr, loc: SrcLoc): IrExpr | null {
  const fromBool = (b: IrExpr): IrExpr => ({ kind: "ternary", cond: b, then: { kind: "numLit", value: 1, type: F64, loc },
    else_: { kind: "numLit", value: 0, type: F64, loc }, type: F64, loc });
  if (raw.type.kind === "bool") return fromBool(raw);
  if (raw.type.kind !== "union") return null;
  const unionId = raw.type.unionId;
  const arms = lowerer.unions.get(unionId)?.arms ?? [];
  if (arms.length !== 2 || !arms.some((a) => a.kind === "bool") || !arms.some((a) => a.kind === "f64")) return null;
  const held = lowerer.declareHiddenLocal("%boolish", raw.type);
  const ref = varRef(held.id, raw.type, loc);
  const boolTag = lowerer.armTag(unionId, BOOL), numTag = lowerer.armTag(unionId, F64);
  return { kind: "seqExpr", stmts: [{ kind: "varDecl", localId: held.id, init: raw, loc }], result: {
    kind: "ternary", cond: { kind: "unionIsTag", unionId, tag: boolTag, negated: false, value: ref, type: BOOL, loc },
    then: fromBool({ kind: "unionNarrow", unionId, tag: boolTag, value: ref, type: BOOL, loc }),
    else_: { kind: "unionNarrow", unionId, tag: numTag, value: ref, type: F64, loc }, type: F64, loc }, type: F64, loc };
}

/** The subclasses of `className` that declare `key` (field, method or
 * accessor) while the class itself and its ancestors do not: a value of the
 * class arm has the key exactly when it is an instance of one of them. Null
 * when presence is per-value some other way (an interface's optional-field
 * slot, a JS class, a property bag). */
function classArmKeySubclasses(lowerer: Lowerer, className: string, key: string): string[] | null {
  const info = lowerer.classes.get(className);
  if (!info || info.fields.has(key)) return null;
  for (let at: typeof info | null = info; at; at = at.base ?? null) {
    if (!at.decl || isJsSourceFile(at.decl.getSourceFile()) || at.fields.has(DYN_CLASS_PROPERTIES)) return null;
    if (classExtraFieldsOf(lowerer, at.def.name, at.decl ?? undefined).some((extra) => extra.name === key)) return null;
  }
  const out: string[] = [];
  const declares = (sub: typeof info): boolean =>
    sub.methods.has(key) || sub.methods.has(`get:${key}`) || sub.methods.has(`set:${key}`) ||
    (sub.fields.has(key) && !classExtraFieldsOf(lowerer, sub.def.name, sub.decl ?? undefined).some((extra) => extra.name === key));
  const walk = (at: typeof info): boolean => {
    for (const sub of at.subclasses) {
      if (!sub.decl || isJsSourceFile(sub.decl.getSourceFile()) || sub.fields.has(DYN_CLASS_PROPERTIES)) return false;
      if (declares(sub)) {
        out.push(sub.def.name);
        continue;
      }
      if (!walk(sub)) return false;
    }
    return true;
  };
  return walk(info) && out.length > 0 ? out : null;
}

/** `await` of a promise-or-absent union (`Promise<T> | undefined` values, calls of `(...) => Promise<void> | void`
 * callbacks): the await handles both arms. The promise arm parks like any await; a unit arm takes exactly one microtask
 * hop (JS: await of a non-thenable) and yields itself. The result is void when the inner is void and the only unit is
 * undefined; otherwise the union of the inner type and the unit arms, which is how the checker types the await. Null
 * when `value` is no such union (or, with `refuse` false, one whose awaited shape is unsupported). A `.then` handler's
 * result settles the same way (the spec's thenable adoption). */
export function awaitPromiseOrUnit(lowerer: Lowerer, value: IrExpr, node: ts.Node, loc: SrcLoc, refuse = true): IrExpr | null {
  if (value.type.kind === "union") {
    const def = lowerer.unions.get(value.type.unionId);
    const promiseTag = def ? def.arms.findIndex((a) => a.kind === "promise") : -1;
    if (
      def &&
      promiseTag >= 0 &&
      def.arms.every((a, i) => i === promiseTag || isUnitType(a))
    ) {
      const promiseArm = def.arms[promiseTag]!;
      const inner = promiseArm.kind === "promise" ? promiseArm.inner : VOID;
      const units = def.arms.filter(isUnitType);
      // `Promise<unknown> | undefined`: the awaited value is `unknown`, whichever arm it came from.
      if (inner.kind === "dyn" && lowerer.dynConvertible(value.type)) {
        return { kind: "libCall", fn: "async.awaitDyn", args: [{ kind: "dynFrom", value, type: DYN, loc }], type: DYN, loc };
      }
      if (inner.kind === "union" || inner.kind === "dyn" || inner.kind === "jsval") {
        // A union inner would need an arm-wise re-tag into the result
        // union; jsval inners have their own boundary story.
        if (!refuse) return null;
        lowerer.unsupported(
          "SC1090",
          node,
          `awaiting '${lowerer.fmt(value.type)}' (the promise's inner type has no combined result union — await the promise arm after narrowing instead)`,
        );
      }
      let type: IrType;
      if (inner.kind === "void" && units.every((u) => u.kind === "undefinedT")) {
        type = VOID;
      } else if (inner.kind === "void") {
        // `Promise<void> | null`: the result would mix undefined and
        // null units with no non-unit arm — degenerate; keep it out.
        if (!refuse) return null;
        lowerer.unsupported(
          "SC1090",
          node,
          `awaiting '${lowerer.fmt(value.type)}' (narrow the null away first)`,
        );
      } else {
        const arms = [inner, ...units];
        sortArms(arms);
        type = { kind: "union", unionId: lowerer.unions.intern(arms) };
      }
      return { kind: "awaitUnionExpr", value, promiseTag, type, loc };
    }
  }
  return null;
}

