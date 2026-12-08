import * as ts from "../ts7/adapter.js";
import { tsUntyped } from "../browser-target.js";
import type { Lowerer } from "./lowerer.js";

/* Generic classes that hand their type parameters to a generic base (`class D<T> extends B<T>`).
 *
 * An instantiation's base is normally its family, so one interval test answers `instanceof D`. Here each `D%X` needs the
 * layout of its own `B%X`: `D%X` extends `B%X`, the family `D` extends the family `B` and holds the statics, and the class
 * membership tables give `D` the intervals of every `D%X` (`genericOf`, backend/llvm/classes.ts). */

const answers = new WeakMap<ts.ClassLikeDeclaration, boolean>();

/** Whether each instantiation of the class has a base of its own. */
export function hasOwnBases(lowerer: Lowerer, decl: ts.ClassLikeDeclaration): boolean {
  if (!tsUntyped() || !decl.typeParameters) return false;
  let known = answers.get(decl);
  if (known === undefined) {
    const params = new Set(decl.typeParameters.map((tp) => lowerer.checker.getSymbolAtLocation(tp.name)));
    known = false;
    for (const clause of decl.heritageClauses ?? []) {
      if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
      for (const t of clause.types) ts.walkPreorder(t, (n) => {
        const symbol = ts.isIdentifier(n) ? lowerer.checker.getSymbolAtLocation(n) : undefined;
        if (symbol && params.has(symbol)) known = true;
        return known ? "stop" : undefined;
      });
    }
    answers.set(decl, known);
  }
  return known;
}
