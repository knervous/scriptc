// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
import type { Node } from "./ast-types.js";
import { getSourceFileOfNode } from "./node-functions.js";
import { SyntaxKind } from "./enums.js";

/** A JavaScript file: a JSDoc comment there can give a parenthesized value a type, which the tree need not show. */
const JAVASCRIPT = /\.[cm]?jsx?$/;

interface Parts {
  readonly arguments?: { readonly nodes: readonly Node[] };
  readonly condition?: Node;
  readonly expression?: Node;
  readonly initializer?: Node;
  readonly left?: Node;
  readonly operatorToken?: Node;
  readonly type?: Node;
}

/**
 * Whether `node`'s position alone says it has no contextual type, so that the checker need not be asked: a member access's
 * object and name, a callee, a statement's own expression, an operand of `+` or `===`, a declared name, an import or export.
 *
 * This is the part of the checker's getContextualType that reads only the tree (its switch on the parent's kind). It answers
 * true only where the checker returns nothing without resolving a type on the way, so not asking changes nothing it answers
 * later either: a callee beside a spread argument is asked, because finding the argument's index types the spread. A parent
 * kind that is not listed is asked.
 */
export function hasNoContextualType(node: Node): boolean {
  for (let at = node; ; ) {
    const parent = at.parent as (Node & Parts) | undefined;
    if (parent === undefined) return false;
    switch (parent.kind) {
      case SyntaxKind.PropertyAccessExpression:
      case SyntaxKind.ElementAccessExpression:
      case SyntaxKind.PrefixUnaryExpression:
      case SyntaxKind.PostfixUnaryExpression:
      case SyntaxKind.TypeOfExpression:
      case SyntaxKind.VoidExpression:
      case SyntaxKind.DeleteExpression:
      case SyntaxKind.ExpressionStatement:
      case SyntaxKind.IfStatement:
      case SyntaxKind.DoStatement:
      case SyntaxKind.WhileStatement:
      case SyntaxKind.ForStatement:
      case SyntaxKind.ForInStatement:
      case SyntaxKind.ForOfStatement:
      case SyntaxKind.SwitchStatement:
      case SyntaxKind.CaseClause:
      case SyntaxKind.ThrowStatement:
      case SyntaxKind.FunctionDeclaration:
      case SyntaxKind.FunctionExpression:
      case SyntaxKind.MethodDeclaration:
      case SyntaxKind.GetAccessor:
      case SyntaxKind.SetAccessor:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.ImportDeclaration:
      case SyntaxKind.ImportClause:
      case SyntaxKind.ImportSpecifier:
      case SyntaxKind.NamespaceImport:
      case SyntaxKind.ExportDeclaration:
      case SyntaxKind.ExportSpecifier:
        return true;
      case SyntaxKind.VariableDeclaration:
      case SyntaxKind.Parameter:
      case SyntaxKind.PropertyDeclaration:
      case SyntaxKind.BindingElement:
        return parent.initializer !== at;
      case SyntaxKind.CallExpression:
      case SyntaxKind.NewExpression:
        return (
          parent.expression === at &&
          !parent.arguments?.nodes.some((argument) => argument.kind === SyntaxKind.SpreadElement)
        );
      case SyntaxKind.BinaryExpression:
        if (parent.type !== undefined) return false;
        switch (parent.operatorToken!.kind) {
          case SyntaxKind.PlusToken:
          case SyntaxKind.MinusToken:
          case SyntaxKind.AsteriskToken:
          case SyntaxKind.AsteriskAsteriskToken:
          case SyntaxKind.SlashToken:
          case SyntaxKind.PercentToken:
          case SyntaxKind.LessThanToken:
          case SyntaxKind.LessThanEqualsToken:
          case SyntaxKind.GreaterThanToken:
          case SyntaxKind.GreaterThanEqualsToken:
          case SyntaxKind.EqualsEqualsToken:
          case SyntaxKind.EqualsEqualsEqualsToken:
          case SyntaxKind.ExclamationEqualsToken:
          case SyntaxKind.ExclamationEqualsEqualsToken:
          case SyntaxKind.AmpersandToken:
          case SyntaxKind.BarToken:
          case SyntaxKind.CaretToken:
          case SyntaxKind.LessThanLessThanToken:
          case SyntaxKind.GreaterThanGreaterThanToken:
          case SyntaxKind.GreaterThanGreaterThanGreaterThanToken:
          case SyntaxKind.InstanceOfKeyword:
          case SyntaxKind.InKeyword:
            return true;
          case SyntaxKind.AmpersandAmpersandToken:
          case SyntaxKind.CommaToken:
            if (parent.left === at) return true;
            break;
          default:
            return false;
        }
        break;
      case SyntaxKind.ConditionalExpression:
        if (parent.condition === at) return true;
        break;
      case SyntaxKind.NonNullExpression:
        break;
      case SyntaxKind.ParenthesizedExpression:
        if (JAVASCRIPT.test(getSourceFileOfNode(parent).fileName)) return false;
        break;
      default:
        return false;
    }
    // The parent hands its own contextual type down.
    at = parent;
  }
}
