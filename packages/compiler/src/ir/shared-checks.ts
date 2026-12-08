import { adoptsAtTypedSlot, type IrExpr, type IrModule } from "./ir.js";

/* One object on both sides of a check from untyped to typed.
 *
 * JavaScript has one object where untyped code hands a list or a plain object to typed code. The check builds the typed
 * value, which would be a copy: a write on one side never reaches the other. With `shared` the untyped value becomes the
 * typed one's capsule (scr_dyn_adopt_whole), so both sides hold one object. */

/** Marks every check that can share its source. */
export function shareChecks(mod: IrModule): void {
  mod.sharedChecks = true;
  const records = new Map(mod.records?.map((r) => [r.id, r])), unions = new Map(mod.unions?.map((u) => [u.id, u]));
  const walk = (v: unknown): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) walk(x); return; }
    const at = v as IrExpr;
    if (at.kind === "dynCheck" && !at.refOnly && !at.adopt && !at.exact && !at.partialView &&
        adoptsAtTypedSlot(at.type, (id) => records.get(id), (id) => unions.get(id))) at.shared = true;
    for (const k in at) if (k !== "loc" && k !== "type") walk((at as unknown as Record<string, unknown>)[k]);
  };
  for (const f of mod.functions) walk(f.body);
}
