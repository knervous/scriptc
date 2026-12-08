// Constructor parameters from a package's type declarations, for the classes whose catalog entry lists none: the config's
// `declarations` names the package (`node_modules/@types/three`). A catalog made from a running engine often knows the
// fields and the methods of a class but not what its constructor takes.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Fills the empty constructors of `entries`, and answers the names it filled and the aliases their types use. */
export function declareConstructors({ ts, root, entries }) {
  const classes = new Map(), types = new Map(), constants = new Map();
  for (const file of readdirSync(root, { recursive: true }).map(String).filter((f) => f.endsWith(".d.ts") && !f.includes("node_modules")).sort()) {
    for (const s of ts.createSourceFile(file, readFileSync(join(root, file), "utf8"), ts.ScriptTarget.ESNext, true).statements) {
      if (ts.isClassDeclaration(s) && s.name && !classes.has(s.name.text)) classes.set(s.name.text, s);
      if (ts.isTypeAliasDeclaration(s) && !s.typeParameters && !types.has(s.name.text)) types.set(s.name.text, s.type);
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (d.type && ts.isIdentifier(d.name)) constants.set(d.name.text, d.type);
    }
  }
  const byName = new Map(entries.filter((e) => e.kind === "class").map((e) => [e.name, e]));
  const listed = (e) => Object.hasOwn(e, "constructor") && e.constructor.length > 0;
  /** The constructor `name` has or inherits, and the class that declares it. */
  function constructorOf(name) {
    for (let c = classes.get(name), depth = 0; c && depth < 20; depth++) {
      const made = c.members.find(ts.isConstructorDeclaration);
      if (made) return { made, owner: c };
      const base = c.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression.getText();
      c = base && classes.get(base);
    }
    return undefined;
  }
  /** A field's type in the catalog: the engine may hold less than three.js's type parameter allows. */
  function fieldType(name, field) {
    for (let e = byName.get(name), depth = 0; e && depth < 20; e = byName.get(e.extends), depth++) {
      const f = e.fields?.find((f) => f.name === field);
      if (f) return f.type;
    }
    return undefined;
  }
  const aliases = {};
  /** `typeof A | typeof B` of number constants is a number, and of text constants a text. */
  function alias(name) {
    const t = types.get(name);
    if (!t || name in aliases) return;
    const arms = (ts.isUnionTypeNode(t) ? [...t.types] : [t]).map((a) => (ts.isTypeQueryNode(a) ? constants.get(a.exprName.getText()) : a));
    if (arms.every((a) => a && ts.isLiteralTypeNode(a) && ts.isNumericLiteral(a.literal))) aliases[name] = "number";
    else if (arms.every((a) => a && ts.isLiteralTypeNode(a) && ts.isStringLiteral(a.literal))) aliases[name] = "string";
  }
  const filled = [];
  for (const e of byName.values()) {
    if (listed(e) || e.status?.kind === "unsupported") continue;
    const found = constructorOf(e.name);
    if (!found || found.made.parameters.length === 0 || found.made.parameters.some((p) => !p.type || p.dotDotDotToken || !ts.isIdentifier(p.name))) continue;
    const generic = new Map((found.owner.typeParameters ?? []).map((t) => [t.name.text, t.constraint]));
    const text = (node, parameter) => {
      if (ts.isUnionTypeNode(node)) return node.types.map((t) => text(t, parameter)).join(" | ");
      if (!ts.isTypeReferenceNode(node)) return node.getText();
      const name = node.typeName.getText();
      if (generic.has(name)) return fieldType(e.name, parameter) ?? generic.get(name)?.getText() ?? "unknown";
      alias(name);
      return /^(Array|ArrayLike|ReadonlyArray)$/.test(name) ? node.getText() : name;
    };
    e.constructor = found.made.parameters.map((p) => ({ name: p.name.text, type: text(p.type, p.name.text), optional: p.questionToken !== undefined }));
    filled.push(e.name);
  }
  return { filled, aliases };
}
