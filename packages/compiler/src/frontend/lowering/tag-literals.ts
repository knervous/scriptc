import * as ts from "../ts7/adapter.js";
import { isConstAssertionTypeNode } from "../type-mapper.js";
import type { UnionLiteral } from "../union-discriminants.js";

/** The literal values the program writes into a field of records with given field names: in `as const` objects and in the
 * members of declared object types. A record whose layout is one member's of a tagged union may be another member's value
 * (`{ type: "damage", amount: 1 } as const` beside `{ type: "heal"; amount }`, when the damage member has optional fields
 * too): the wrap then reads its tag. The walk runs when the first such wrap asks. */
export class TagLiterals {
  private table: Map<string, Map<string, Set<UnionLiteral>>> | null = null;
  constructor(private readonly files: () => Iterable<ts.SourceFile>) {}

  valuesOf(fields: readonly { readonly name: string }[], field: string): ReadonlySet<UnionLiteral> | undefined {
    if (!this.table) {
      this.table = new Map();
      for (const file of this.files()) this.visit(file, false);
    }
    return this.table.get(keyOf(fields.map((entry) => entry.name)))?.get(field);
  }

  private visit(node: ts.Node, constant: boolean): void {
    if (ts.isAsExpression(node) && isConstAssertionTypeNode(node.type)) constant = true;
    else if (ts.isFunctionLike(node)) constant = false;
    if (ts.isObjectLiteralExpression(node)) this.noteObject(node, constant);
    else if (ts.isTypeLiteralNode(node) || (ts.isInterfaceDeclaration(node) && !node.heritageClauses)) this.noteType(node.members.nodes);
    ts.forEachChild(node, (child) => { this.visit(child, constant); });
  }

  private noteObject(node: ts.ObjectLiteralExpression, constant: boolean): void {
    const names: string[] = [], literals: [string, UnionLiteral][] = [];
    for (const property of node.properties.nodes) {
      const name = property.name && nameOf(property.name);
      if (name === undefined || ts.isSpreadAssignment(property)) return;
      names.push(name);
      if (!ts.isPropertyAssignment(property)) continue;
      let value = property.initializer, fixed = constant;
      while (ts.isParenthesizedExpression(value) || ts.isAsExpression(value)) {
        if (ts.isAsExpression(value)) { if (!isConstAssertionTypeNode(value.type)) break; fixed = true; }
        value = value.expression;
      }
      const literal = fixed ? literalOf(value) : undefined;
      if (literal !== undefined) literals.push([name, literal]);
    }
    this.add(names, literals);
  }

  private noteType(members: Iterable<ts.TypeElement>): void {
    const names: string[] = [], literals: [string, UnionLiteral][] = [];
    for (const member of members) {
      const name = member.name && nameOf(member.name);
      if (name === undefined) return;
      names.push(name);
      const type = ts.isPropertySignature(member) ? member.type : undefined;
      for (const part of type === undefined ? [] : ts.isUnionTypeNode(type) ? type.types.nodes : [type]) {
        const literal = ts.isLiteralTypeNode(part) ? literalOf(part.literal) : undefined;
        if (literal !== undefined) literals.push([name, literal]);
      }
    }
    this.add(names, literals);
  }

  private add(names: readonly string[], literals: readonly [string, UnionLiteral][]): void {
    if (literals.length === 0) return;
    const key = keyOf(names);
    let fields = this.table!.get(key);
    if (!fields) this.table!.set(key, fields = new Map());
    for (const [name, literal] of literals) {
      const values = fields.get(name);
      if (values) values.add(literal);
      else fields.set(name, new Set([literal]));
    }
  }
}

const keyOf = (names: readonly string[]): string => JSON.stringify([...names].sort());

function nameOf(name: ts.Node): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) ? name.text : undefined;
}

function literalOf(node: ts.Node): UnionLiteral | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  return node.kind === ts.SyntaxKind.TrueKeyword ? true : node.kind === ts.SyntaxKind.FalseKeyword ? false : undefined;
}
