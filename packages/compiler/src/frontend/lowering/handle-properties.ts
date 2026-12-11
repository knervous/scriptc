// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/* Own properties that JavaScript adds to a runtime handle on the LLVM lane: a Date, RegExp, Map, Set, WeakMap, WeakSet,
 * ArrayBuffer, SharedArrayBuffer, FinalizationRegistry or WeakRef. esbuild's decorator helpers define a private
 * accessor's brand on a WeakSet through an alias (`var __defProp = Object.defineProperty; __defProp(set, name, desc)`),
 * and `map.label = "x"` adds one by writing.
 *
 * The runtime keeps such properties in a side table per handle (scr_dyn_handle_props.c). Once the table is installed,
 * the JavaScript object model build of the dynamic runtime asks it about every own-property operation of a handle:
 * definitions, descriptors, writes, reads, `in`, deletes, Object.keys and its relatives, for-in and the integrity
 * calls. A program whose JavaScript can add such a property installs it at the start of %main. These count:
 *   a definition (Object.defineProperty, Object.defineProperties, Reflect.defineProperty) reached as a value: it can
 *   define on any target, and esbuild's and Babel's helpers alias it;
 *   a direct definition whose target the checker leaves untyped or types as a handle class (a union with one counts);
 *   a write or delete, on a receiver the checker types as a handle class, of a name that type does not declare.
 * A write onto an untyped receiver does not count by itself, because nearly every JavaScript program has one. In a
 * program without the table, the runtime refuses such a write onto a handle loudly.
 *
 * console.log and JSON.stringify do not read the table. console.log shows such a handle without the added properties,
 * and JSON.stringify of a Map or Set refuses as it did before. */
import * as ts from "../ts7/adapter.js";
import { isJsSourceFile } from "../program.js";
import type { IrExpr, IrFunction, IrLibFn, IrStmt } from "../../ir/ir.js";
import { F64, VOID } from "../../ir/ir.js";
import { everyStmt } from "../../ir/traverse.js";
import { llvmLaneTarget } from "../browser-target.js";
import { ENTRY_NAME, type Lowerer } from "./lowerer.js";

/** The runtime handle classes the side table accepts (scr_dyn_handle_props.c's HP_TAGS, fetch aside). */
const HANDLE_CLASSES: ReadonlySet<string> = new Set([
  "Date",
  "RegExp",
  "Map",
  "Set",
  "WeakMap",
  "WeakSet",
  "ArrayBuffer",
  "SharedArrayBuffer",
  "FinalizationRegistry",
  "WeakRef",
]);

/** The definitions that add an own property to their first argument. */
const DEFINERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["Object", new Set(["defineProperty", "defineProperties"])],
  ["Reflect", new Set(["defineProperty"])],
]);

const UNTYPED = ts.TypeFlags.Any | ts.TypeFlags.Unknown;

/** Visits the file's nodes outermost first, iteratively: a deeply nested expression must not overflow the stack. */
function walkFile(sf: ts.SourceFile, visit: (node: ts.Node) => boolean): boolean {
  const stack: ts.Node[] = [sf];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (!visit(node)) return false;
    ts.forEachChild(node, (child) => {
      stack.push(child);
    });
  }
  return true;
}

/** The member a definer access names (`Object.defineProperty`, `Reflect["defineProperty"]`), or null. */
function definerName(lowerer: Lowerer, node: ts.Node): string | null {
  let owner: ts.Expression;
  let member: string;
  if (ts.isPropertyAccessExpression(node)) {
    owner = node.expression;
    member = node.name.text;
  } else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
    owner = node.expression;
    member = node.argumentExpression.text;
  } else {
    return null;
  }
  if (!ts.isIdentifier(owner)) return null;
  const members = DEFINERS.get(owner.text);
  if (!members?.has(member) || !lowerer.isStdlibGlobal(owner, owner.text)) return null;
  return member;
}

/** Whether a destructuring of Object or Reflect takes a definer out as a value (`const { defineProperty } = Object`). */
function destructuresDefiner(lowerer: Lowerer, node: ts.VariableDeclaration): boolean {
  if (!ts.isObjectBindingPattern(node.name) || !node.initializer || !ts.isIdentifier(node.initializer)) return false;
  const members = DEFINERS.get(node.initializer.text);
  if (!members || !lowerer.isStdlibGlobal(node.initializer, node.initializer.text)) return false;
  return node.name.elements.some((element) => {
    const name = element.propertyName ?? element.name;
    return (ts.isIdentifier(name) || ts.isStringLiteralLike(name)) && members.has(name.text);
  });
}

/** Whether a checker type is, or has among a union's members, a standard library handle class. */
function holdsHandle(lowerer: Lowerer, type: ts.Type): boolean {
  const members = type.isUnionType() ? ts.constituentTypes(type) : [type];
  return members.some((t) => {
    const symbol = t.getAliasSymbol() ?? t.getSymbol();
    return symbol !== undefined && HANDLE_CLASSES.has(symbol.name) && lowerer.isStdlibSymbol(symbol);
  });
}

/** The literal name a write or delete target names, or null when the key is computed. */
function literalKeyOf(access: ts.PropertyAccessExpression | ts.ElementAccessExpression): string | null {
  if (ts.isPropertyAccessExpression(access)) return access.name.text;
  const key = access.argumentExpression;
  return ts.isStringLiteralLike(key) || ts.isNumericLiteral(key) ? key.text : null;
}

/** Calls `visit` for every assignment target inside a destructuring assignment's pattern (`[h.text] = …`). */
function destructuredTargets(
  pattern: ts.Expression,
  visit: (target: ts.PropertyAccessExpression | ts.ElementAccessExpression) => void,
): void {
  let node: ts.Expression = pattern;
  while (ts.isParenthesizedExpression(node)) node = node.expression;
  if (ts.isArrayLiteralExpression(node)) {
    for (const element of node.elements) {
      if (ts.isOmittedExpression(element)) continue;
      destructuredTargets(ts.isSpreadElement(element) ? element.expression : element, visit);
    }
    return;
  }
  if (ts.isObjectLiteralExpression(node)) {
    for (const property of node.properties) {
      if (ts.isPropertyAssignment(property)) destructuredTargets(property.initializer, visit);
      else if (ts.isSpreadAssignment(property)) destructuredTargets(property.expression, visit);
    }
    return;
  }
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) visit(node);
}

/** Whether the program's JavaScript can add an own property to a runtime handle (the head comment's three cases). */
export function programAddsHandleProperties(lowerer: Lowerer): boolean {
  const files = [lowerer.entry, ...lowerer.moduleOrder].filter(
    (sf, i, all) => all.indexOf(sf) === i && !sf.isDeclarationFile && isJsSourceFile(sf),
  );
  if (files.length === 0) return false;
  // First the syntactic cases, which need no type query: bundled packages almost always alias a definer, so most programs
  // stop here.
  const aliased = (node: ts.Node): boolean => {
    if (ts.isVariableDeclaration(node) && destructuresDefiner(lowerer, node)) return false;
    if (definerName(lowerer, node) === null) return true;
    let use: ts.Node = node;
    while (use.parent && ts.isParenthesizedExpression(use.parent)) use = use.parent;
    const parent = use.parent;
    // A direct call is the typed case below. Anything else (an alias, an argument, a `.call`) takes the definer as a value.
    return parent !== undefined && ts.isCallExpression(parent) && parent.expression === use;
  };
  for (const sf of files) if (!walkFile(sf, aliased)) return true;
  const checker = lowerer.checker;
  const typeAt = (node: ts.Node): ts.Type | null => {
    try {
      return checker.getTypeAtLocation(node);
    } catch {
      return null;
    }
  };
  const handleTarget = (receiver: ts.Expression, name: string | null): boolean => {
    const type = typeAt(receiver);
    if (!type || !holdsHandle(lowerer, type)) return false;
    return name === null || !checker.getPropertyOfType(type, name);
  };
  const typed = (node: ts.Node): boolean => {
    if (ts.isCallExpression(node) && definerName(lowerer, node.expression) !== null) {
      const target = node.arguments[0];
      if (!target || ts.isSpreadElement(target)) return target === undefined;
      const type = typeAt(target);
      return !(type && ((type.flags & UNTYPED) !== 0 || holdsHandle(lowerer, type)));
    }
    if (ts.isBinaryExpression(node) && ts.isAssignmentOperator(node.operatorToken.kind)) {
      let found = false;
      const written = (access: ts.PropertyAccessExpression | ts.ElementAccessExpression): void => {
        if (!found && handleTarget(access.expression, literalKeyOf(access))) found = true;
      };
      if (ts.isPropertyAccessExpression(node.left) || ts.isElementAccessExpression(node.left)) written(node.left);
      else destructuredTargets(node.left, written);
      return !found;
    }
    if (ts.isDeleteExpression(node) &&
      (ts.isPropertyAccessExpression(node.expression) || ts.isElementAccessExpression(node.expression))) {
      return !handleTarget(node.expression.expression, literalKeyOf(node.expression));
    }
    return true;
  };
  for (const sf of files) if (!walkFile(sf, typed)) return true;
  return false;
}

/** Installs the handle property table at the start of %main in a program whose JavaScript can add such a property, and
 * moves its Object.defineProperties calls onto the entry that defines on a handle's table. The LLVM lane only: its
 * runtime handles have no property storage of their own. */
export function applyHandleProperties(lowerer: Lowerer, functions: IrFunction[]): void {
  // A class over a built-in collection (page-class-base.ts) keeps its instances' program prototypes in the same tables.
  // A library graph (async_free) installs no table: the table adopts child thenables through the dyn-async unit, which a
  // library must not link (SC4005 refused every library whose JavaScript defines properties on an untyped value). A
  // definition on a handle there keeps its refusal where it runs, as before the table.
  if (!llvmLaneTarget() || lowerer.asyncFreeGraph || !(lowerer.pageClassBuiltinBase || programAddsHandleProperties(lowerer))) return;
  const main = functions.find((fn) => fn.name === ENTRY_NAME);
  if (!main) return;
  // Object.defineProperties reads every descriptor before it defines any, a rule only the table's own entry keeps.
  const renames = new Map<IrLibFn, IrLibFn>([["dyn.defineProps", "handle.propsDefineProps"]]);
  const calls = new Set<IrExpr & { kind: "libCall" }>();
  const visitor = {
    expr: (e: IrExpr): boolean => {
      if (e.kind === "libCall" && renames.has(e.fn)) calls.add(e);
      return true;
    },
    stmt: (): boolean => true,
  };
  for (const fn of functions) for (const s of fn.body) everyStmt(s, visitor);
  // A node the IR shares at several places is renamed once.
  for (const call of calls) (call as { fn: IrLibFn }).fn = renames.get(call.fn)!;
  const loc = main.loc;
  const install: IrStmt = {
    kind: "exprStmt",
    expr: { kind: "libCall", fn: "handle.propsInstall", args: [{ kind: "numLit", value: 0, type: F64, loc }], type: VOID, loc },
    loc,
  };
  main.body.unshift(install);
}
