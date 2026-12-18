import * as ts from "../ts7/adapter.js";
import { nativeDyn, wasmGcLaneTarget } from "../browser-target.js";

/** A JavaScript class's own property that its constructor defines on `this` as a fixed data property (`writable` and
 * `configurable` false, `Object.defineProperty(this, "id", { value: n })`) stays in the instance's property bag, which
 * keeps its attributes, its key order and every write, delete and redefinition as before. Its value can never change
 * once defined, so a hidden slot of the class (`%defined:<name>`) holds a copy, written right after the definition, and
 * the name's property reads take the slot. Opt-in (SCRIPTC_WASMGC_DEFINED_FIELDS=1), native dyn on the WasmGC lane.
 *
 * A configurable one that is not writable (`{ configurable: true, enumerable: true, value }`) can still be redefined
 * or deleted, never written: its slot copy is read while no object's property of that name has been redefined or
 * deleted (`dyn.definedChanged`, a one-way flag per name the object runtime sets), and the bag answers after.
 * Opt-in (SCRIPTC_WASMGC_DEFINED_CONFIGURABLE=1, which turns the fixed ones on too). */
export const DEFINED_FIELD_PREFIX = "%defined:";

const env = (name: string): boolean => typeof process !== "undefined" && process.env?.[name] === "1";
export const definedConfigurableOn = (): boolean => env("SCRIPTC_WASMGC_DEFINED_CONFIGURABLE") && wasmGcLaneTarget() && nativeDyn();
export const definedFieldsOn = (): boolean => (env("SCRIPTC_WASMGC_DEFINED_FIELDS") || env("SCRIPTC_WASMGC_DEFINED_CONFIGURABLE")) && wasmGcLaneTarget() && nativeDyn();

const literalName = (name: ts.PropertyName): string | null => ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;

const usableName = (name: string): boolean => name !== "__proto__" && name !== "constructor" && name !== "prototype" &&
  !name.startsWith("#") && !name.startsWith("%") && String(Number(name)) !== name;

/** A descriptor literal of the form the class descriptor lowering takes (data and accessor keys only). */
const descriptorLiteral = (node: ts.Expression): node is ts.ObjectLiteralExpression => ts.isObjectLiteralExpression(node) &&
  node.properties.nodes.every((p) => (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isMethodDeclaration(p)) &&
    ["value", "writable", "enumerable", "configurable", "get", "set"].includes(literalName(p.name) ?? ""));

/** A data descriptor whose property cannot be written: `value` and `enumerable` as given, `writable` absent or the
 * literal `false`, `configurable` absent or the literal `false` (a fixed property) or the literal `true` (a
 * configurable one); null for any other. */
const dataDescriptorKind = (node: ts.Expression): "fixed" | "configurable" | null => {
  if (!descriptorLiteral(node)) return null;
  let kind: "fixed" | "configurable" = "fixed";
  for (const p of node.properties.nodes) {
    if (!ts.isPropertyAssignment(p)) return null;
    const name = literalName(p.name);
    if (name === "value" || name === "enumerable") continue;
    if (name === "writable" && p.initializer.kind === ts.SyntaxKind.FalseKeyword) continue;
    if (name === "configurable" && p.initializer.kind === ts.SyntaxKind.FalseKeyword) continue;
    if (name === "configurable" && p.initializer.kind === ts.SyntaxKind.TrueKeyword) { kind = "configurable"; continue; }
    return null;
  }
  return kind;
};
/** The kind a definition takes a slot copy for, under the opt-ins: fixed, configurable (not writable), or none. */
const slotKind = (node: ts.Expression): "fixed" | "configurable" | null => {
  const kind = dataDescriptorKind(node);
  return kind === "configurable" && !definedConfigurableOn() ? null : kind;
};

/** Every name a definition call on `this` defines (for the class descriptor lowering's all-or-nothing checks), those
 * it defines as data properties that cannot be written and that get a slot copy (fixed ones, and configurable ones
 * under their opt-in), and which of those are configurable. Empty for anything else. A name an object literal of
 * descriptors gives twice gets no copy (JavaScript keeps its last descriptor). */
export function definitionNames(e: ts.Expression): { all: string[]; copied: string[]; configurable: string[] } {
  const none = { all: [], copied: [], configurable: [] };
  if (!ts.isCallExpression(e) || !ts.isPropertyAccessExpression(e.expression) || !ts.isIdentifier(e.expression.expression) ||
    e.expression.expression.text !== "Object") return none;
  const member = e.expression.name.text, args = e.arguments;
  if (args.nodes.some((a) => ts.isSpreadElement(a)) || args.nodes[0]?.kind !== ts.SyntaxKind.ThisKeyword) return none;
  const kinds = new Map<string, "fixed" | "configurable" | null>(), twice = new Set<string>();
  if (member === "defineProperty" && args.nodes.length === 3) {
    const key = args.nodes[1]!;
    if (!ts.isStringLiteral(key) || !descriptorLiteral(args.nodes[2]!)) return none;
    kinds.set(key.text, usableName(key.text) ? slotKind(args.nodes[2]!) : null);
  } else if (member === "defineProperties" && args.nodes.length === 2 && ts.isObjectLiteralExpression(args.nodes[1]!)) {
    for (const p of args.nodes[1].properties.nodes) {
      const name = ts.isPropertyAssignment(p) ? literalName(p.name) : null;
      if (!ts.isPropertyAssignment(p) || name === null || name === "__proto__" || !descriptorLiteral(p.initializer)) return none;
      if (kinds.has(name)) twice.add(name);
      kinds.set(name, usableName(name) ? slotKind(p.initializer) : null);
    }
  } else return none;
  const copied = [...kinds].filter(([name, kind]) => kind !== null && !twice.has(name)).map(([name]) => name);
  return { all: [...kinds.keys()], copied, configurable: copied.filter((name) => kinds.get(name) === "configurable") };
}

/** The hidden slots a JavaScript class's constructor body gives its layout: one per copied definition among its
 * top-level statements (the analysis at lowering, rootDefinedProperty, decides which of them are used). */
export function definedFieldSlots(ctor: ts.ConstructorDeclaration | null | undefined): string[] {
  if (!ctor?.body || !definedFieldsOn()) return [];
  const out: string[] = [];
  for (const st of ctor.body.statements.nodes) {
    if (!ts.isExpressionStatement(st)) continue;
    for (const name of definitionNames(st.expression).copied) if (!out.includes(DEFINED_FIELD_PREFIX + name)) out.push(DEFINED_FIELD_PREFIX + name);
  }
  return out;
}
