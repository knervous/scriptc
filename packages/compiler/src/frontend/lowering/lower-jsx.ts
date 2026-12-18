/* JSX lowered (experimentalJsxLowering, a WasmGC browser build). The checker reads a .tsx or .jsx file's JSX as tsc does,
 * so each attribute's value has its contextual type (`onChange={(e) => ...}` types `e` from the component's props) and a
 * generic component its inferred type arguments; the rewrite (jsx-rewrite.ts) only adds the runtime's import:
 *   import { jsx as __scriptwJsx, jsxs as __scriptwJsxs, Fragment as __scriptwFragment } from "<source>/jsx-runtime";
 * Each element becomes the call TypeScript's automatic runtime emits, on those bindings, with the same rules the rewrite
 * follows (and shares: cleanText, decodeEntities):
 *   <div class="x" key={k} {...rest}>a {b}</div>   ->  jsxs("div", { class: "x", ...rest, children: ["a ", b] }, k)
 * - a lowercase tag (or one with a dash or a namespace) is a string; any other tag is the expression it names;
 * - an attribute with no value is `true`; a string attribute is its text with HTML entities decoded; `key` is the call's
 *   third argument, evaluated after the props, as the runtime's emit has it; spreads keep their place;
 * - children follow React's whitespace rules; one child is `children: c` through `jsx`, two or more an array through
 *   `jsxs`; a fragment is the runtime's `Fragment`.
 * The runtime is page JavaScript (React in a browser build), so the props object is built on the page: runs of attributes
 * as an object literal (jsOp objLit), each spread copied on (objSpread), the children last; every value goes across as a
 * page value (jsvalIn), as a call to any page function's arguments do. A runtime the build compiles in is refused here;
 * such a build keeps the rewrite. */
import * as ts from "../ts7/adapter.js";
import type { Lowerer } from "./lowerer.js";
import { BOOL, JSVAL, STRING, type IrExpr, type SrcLoc } from "../../ir/ir.js";
import { locOf } from "../program.js";
import { cleanText, decodeEntities, JSX_RUNTIME_NAMES } from "../jsx-rewrite.js";
import { pageClassExit, pageExitDeclared } from "./expressions/property-access.js";

type JsxRoot = ts.JsxElement | ts.JsxSelfClosingElement | ts.JsxFragment;

export function isJsxRoot(node: ts.Node): node is JsxRoot {
  return ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node);
}

/** One element or fragment as its runtime call, a page value exiting to the element's type. */
export function lowerJsx(lowerer: Lowerer, node: JsxRoot): IrExpr {
  const loc = locOf(node);
  const js = (value: IrExpr, at: ts.Node): IrExpr => lowerer.jsvalIn(value, at);
  const str = (value: string, at: ts.Node): IrExpr => js({ kind: "strLit", value, type: STRING, loc }, at);

  let type: IrExpr;
  let attributes: readonly ts.JsxAttributeLike[] = [];
  let children: readonly ts.JsxChild[] = [];
  if (ts.isJsxFragment(node)) {
    type = runtimeBinding(lowerer, node, JSX_RUNTIME_NAMES.fragment);
    children = node.children.nodes;
  } else {
    const opening = ts.isJsxElement(node) ? node.openingElement : node;
    type = tagValue(lowerer, opening, str, js);
    attributes = opening.attributes.properties.nodes;
    if (ts.isJsxElement(node)) children = node.children.nodes;
  }

  // The props: runs of attributes as one page object literal each, the spreads copied on in their place.
  let props: IrExpr | null = null;
  let run: IrExpr[] = [];
  let key: IrExpr | null = null;
  const objLit = (args: IrExpr[]): IrExpr => ({ kind: "jsOp", op: "objLit", args, type: JSVAL, loc });
  const spreadOnto = (onto: IrExpr, from: IrExpr): IrExpr => ({ kind: "jsOp", op: "objSpread", args: [onto, from], type: JSVAL, loc });
  const flush = (): void => {
    if (run.length === 0) return;
    props = props === null ? objLit(run) : spreadOnto(props, objLit(run));
    run = [];
  };
  for (const attribute of attributes) {
    if (ts.isJsxSpreadAttribute(attribute)) {
      flush();
      const from = js(lowerer.lowerExpr(attribute.expression), attribute.expression);
      props = spreadOnto(props ?? objLit([]), from);
      continue;
    }
    const name = attributeName(attribute.name);
    const value = attributeValue(lowerer, attribute, js, loc);
    if (name === "key") { key = value; continue; }
    run.push(str(name, attribute.name), value);
  }

  const kids: IrExpr[] = [];
  for (const child of children) {
    if (ts.isJsxText(child)) {
      const raw = (child as unknown as { text?: string }).text ?? child.getSourceFile().text.slice(child.pos, child.end);
      const cleaned = cleanText(raw);
      if (cleaned !== "") kids.push(str(decodeEntities(cleaned), child));
    } else if (ts.isJsxExpression(child)) {
      if (child.expression === undefined) continue;
      if (child.dotDotDotToken) lowerer.unsupported("SC1090", child, "spread JSX children (`{...items}`; pass the array as one child)");
      kids.push(js(lowerer.lowerExpr(child.expression), child.expression));
    } else {
      kids.push(lowerJsx(lowerer, child as JsxRoot));
    }
  }
  const many = kids.length > 1;
  if (kids.length === 1) run.push(str("children", node), kids[0]!);
  else if (many) run.push(str("children", node), { kind: "jsOp", op: "arrLit", args: kids, type: JSVAL, loc });
  flush();

  const callee = runtimeBinding(lowerer, node, many ? JSX_RUNTIME_NAMES.jsxs : JSX_RUNTIME_NAMES.jsx);
  const args = [type, props ?? objLit([]), ...(key === null ? [] : [key])];
  const call: IrExpr = { kind: "jsOp", op: "callFn", calleeName: many ? "jsxs" : "jsx", args: [callee, ...args], type: JSVAL, loc };
  // The element's type, as any page call's result exits to its checker type.
  const declared = pageExitDeclared(lowerer, node);
  if (declared && (declared.kind === "f64" || declared.kind === "bool" || declared.kind === "string")) return { kind: "jsExit", value: call, type: declared, loc };
  return pageClassExit(lowerer, node, call);
}

/** The binding the rewrite imported the runtime's function under, as a page value. */
function runtimeBinding(lowerer: Lowerer, node: ts.Node, name: string): IrExpr {
  for (const stmt of node.getSourceFile().statements.nodes) {
    if (!ts.isImportDeclaration(stmt)) continue;
    const bindings = stmt.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const spec = bindings.elements.nodes.find((e) => e.name.text === name);
    if (spec === undefined) continue;
    const value = lowerer.lowerExpr(spec.name);
    if (value.type.kind !== "jsval") {
      lowerer.unsupported("SC1090", node, "JSX lowered against a JSX runtime the build compiles in (experimentalJsxLowering takes a page runtime, as React is in a browser build)");
    }
    return value;
  }
  return lowerer.unsupported("SC1090", node, `JSX without the runtime's ${name} import`);
}

/** A tag: an intrinsic element's name as a string, any other tag the value of the expression it names. */
function tagValue(lowerer: Lowerer, opening: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  str: (value: string, at: ts.Node) => IrExpr, js: (value: IrExpr, at: ts.Node) => IrExpr): IrExpr {
  const name = opening.tagName;
  if (ts.isJsxNamespacedName(name)) return str(`${name.namespace.text}:${name.name.text}`, name);
  if (ts.isIdentifier(name) && (/^[a-z]/.test(name.text) || name.text.includes("-"))) return str(name.text, name);
  // A generic component: the instance for the type arguments the checker resolved for this element (written on the
  // tag, `<Select<Option> ...>`, or inferred from the attributes), as an instantiation expression pins one.
  if (ts.isIdentifier(name)) {
    const generic = lowerer.genericFnOf(name);
    const resolved = generic ? lowerer.checker.getResolvedSignature(opening) : undefined;
    if (generic && resolved) return js(lowerer.lowerGenericFnValue(name, generic, resolved), name);
  }
  return js(lowerer.lowerExpr(name as ts.Expression), name);
}

function attributeName(name: ts.JsxAttributeName): string {
  return ts.isJsxNamespacedName(name) ? `${name.namespace.text}:${name.name.text}` : name.text;
}

/** An attribute's value as a page value: `true` with none, a string's decoded text, an expression's value, an element. */
function attributeValue(lowerer: Lowerer, attribute: ts.JsxAttribute, js: (value: IrExpr, at: ts.Node) => IrExpr, loc: SrcLoc): IrExpr {
  const init = attribute.initializer;
  if (init === undefined) return js({ kind: "boolLit", value: true, type: BOOL, loc }, attribute);
  if (ts.isStringLiteral(init)) return js({ kind: "strLit", value: decodeEntities(init.text), type: STRING, loc }, init);
  if (ts.isJsxExpression(init)) {
    if (init.expression === undefined) return js({ kind: "jsOp", op: "undefLit", args: [], type: JSVAL, loc }, init);
    return js(lowerer.lowerExpr(init.expression), init.expression);
  }
  return lowerJsx(lowerer, init as JsxRoot);
}
