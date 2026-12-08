/* Partial TypeScript builds (experimentalTsFences): declarations the program names and lowering refused.
 *
 * A refused function or method instance has no body, and the calls lowered before the refusal was known still name it.
 * Each such name gets a body that throws, so the rest of the program builds; its refusal is already in the deferred
 * list. Refused classes are handled in sanitize-class-types.ts. */
import { NULL_T, UNDEFINED_T, typeKey, type IrFunction, type IrModule, type IrType } from "../../ir/ir.js";
import { everyStmtList } from "../../ir/traverse.js";
import type { IrValidationError } from "../../ir/validate.js";
import { iceDiag, type ScrDiagnostic } from "../../diagnostics/diagnostic.js";

export function stubRefusedFunctions(module: IrModule): number {
  const names = new Set(module.functions.map((fn) => fn.name));
  const stubs: IrFunction[] = [];
  for (const fn of module.functions) {
    everyStmtList(fn.body, {
      expr: (expr) => {
        if (expr.kind !== "call" || names.has(expr.callee)) return true;
        names.add(expr.callee);
        const params = expr.args.map((arg, i) => ({ localId: `p.${i}`, name: `p${i}`, type: arg.type }));
        stubs.push({
          name: expr.callee, params, returnType: expr.type,
          locals: params.map((p) => ({ id: p.localId, name: p.name, type: p.type, mutable: false })),
          body: [{ kind: "runtimeFence", code: "SC1090", message: `'${expr.callee}' was refused in this partial build [SC1090]`, loc: expr.loc }],
          loc: expr.loc,
        });
        return true;
      },
      stmt: () => true,
    });
  }
  module.functions.push(...stubs);
  return stubs.length;
}

/** What the IR check refused, in a partial build: a function it names gets a body that throws, and a union left without
 * arms (the types of its parts were refused) gets unit arms. Returns what goes to the deferred list. The caller checks the
 * module again: an error that stays still fails the build. */
export function fenceInvalidFunctions(module: IrModule, errors: readonly IrValidationError[]): ScrDiagnostic[] {
  const functions = new Map(module.functions.map((fn) => [fn.name, fn])), fenced = new Map<IrFunction, IrValidationError>();
  for (const e of errors) {
    const fn = functions.get(/^in (.+?): /.exec(e.message)?.[1] ?? "");
    if (fn && !fenced.has(fn)) fenced.set(fn, e);
  }
  for (const [fn, e] of fenced) {
    const taken = new Set(fn.params.map((p) => p.localId));
    fn.locals = fn.locals.filter((l) => taken.has(l.id));
    fn.body = [{ kind: "runtimeFence", code: "SC9001", message: `'${fn.name}' did not pass the compiler's own check in this partial build [SC9001]`, loc: e.loc }];
  }
  for (const u of (module.unions ?? []).filter((u) => u.arms.length < 2)) {
    for (const unit of [UNDEFINED_T, NULL_T]) if (u.arms.length < 2 && !u.arms.some((a) => a.kind === unit.kind)) u.arms.push(unit as IrType);
    u.arms.sort((a, b) => (typeKey(a) < typeKey(b) ? -1 : 1));
  }
  return [...fenced.values()].map((e) => iceDiag(e.message, e.loc));
}
