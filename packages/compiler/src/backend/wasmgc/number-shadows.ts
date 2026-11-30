/* Number shadows for dynamic class fields (number paths, on by default: SCRIPTC_NO_JS_NUMBER_PATHS=1 turns them off; browser native dyn).
 *
 * A JavaScript class field declared without a type (`_x;`, assigned in the constructor) is a dyn slot: every write
 * of a number stores a box. When some write in the program stores a value the compiler holds as an f64
 * (`this._x = x` in an instance whose parameter is a number), the field gets two hidden companions in the class
 * struct, right after it:
 *
 *   %num:<field>  f64  the number
 *   %st:<field>   i32  0: the dyn slot holds the value (struct.new_default leaves every field there);
 *                      1: the number is the value and the dyn slot is stale;
 *                      2: the number is the value and the dyn slot holds its box (cached by the first dyn read).
 *
 * A write of an f64 sets the number and state 1 (nothing allocates); any other write stores the value in the dyn
 * slot and sets state 0. A dyn read in state 1 boxes the number once and caches the box; a number read takes the
 * number while the state is not 0. The state is set per write and tested per read, so nothing assumes that a value
 * stays a number. The companions are internal (`%` names): reflection, the class dispatchers and page facades
 * read and write the field through the emitter's field helpers, which consult the state. */
import { jsNumberPathsEnabled } from "../../ir/js-number-paths.js";
import type { IrClassDef, IrExpr, IrModule } from "../../ir/ir.js";

export interface NumberShadow { num: string; st: string }

export const shadowNumName = (field: string): string => `%num:${field}`;
export const shadowStateName = (field: string): string => `%st:${field}`;

/** Whether number shadows are on for this compile (number paths, ir/js-number-paths.ts). */
export function numberShadowsEnabled(): boolean {
  return jsNumberPathsEnabled();
}

/** A dyn value that is always a number the compiler computes as an f64, as that f64 expression: `dynFrom(<f64>)`, and
 * a sequence or a conditional whose results all are (`Math.abs(v)` on an untyped v lowers to a sequence). Null
 * otherwise, and for `dynFrom(dynCheck<number>(<dyn>))`, which the backend emits as the dyn value unchecked. */
export function numberValueOf(e: IrExpr): IrExpr | null {
  // `dynFrom(dynCheck<number>(x))` of a dyn x is x itself to the backend (the check is not run): any value.
  if (e.kind === "dynFrom" && e.value.kind === "dynCheck" && e.value.value.type.kind === "dyn") return null;
  if (e.kind === "dynFrom" && e.value.type.kind === "f64") return e.value;
  if (e.kind === "seqExpr") { const r = numberValueOf(e.result); return r ? { ...e, result: r, type: r.type } : null; }
  if (e.kind === "ternary") {
    const t = numberValueOf(e.then), f = t && numberValueOf(e.else_);
    return t && f ? { ...e, then: t, else_: f, type: t.type } : null;
  }
  return null;
}

function walk(root: unknown, visit: (v: any) => void): void {
  if (root === null || typeof root !== "object") return;
  if (Array.isArray(root)) { for (const v of root) walk(v, visit); return; }
  visit(root);
  for (const k in root) { const v = (root as Record<string, unknown>)[k]; if (v !== null && typeof v === "object") walk(v, visit); }
}

/** The shadowed fields (keyed `<class>.<field>` for every class of the hierarchy that has the field) and the module
 * with the companions added to each class's fields. The caller's class records are not changed. */
export function planNumberShadows(mod: IrModule): { mod: IrModule; shadows: Map<string, NumberShadow> } {
  const shadows = new Map<string, NumberShadow>();
  const classes = mod.classes ?? [];
  if (classes.length === 0) return { mod, shadows };
  const byName = new Map(classes.map(c => [c.name, c]));
  const eligible = (c: IrClassDef | undefined): boolean => {
    for (let k = c; k; k = k.base ? byName.get(k.base) : undefined) if (k.runtime || k.name === "%Error") return false;
    return c !== undefined;
  };
  /** The class of the hierarchy that declares `field` (the topmost that has it). */
  const root = (cls: string, field: string): string | null => {
    let top: string | null = null;
    for (let k = byName.get(cls); k; k = k.base ? byName.get(k.base) : undefined) if (k.fields.some(f => f.name === field)) top = k.name;
    return top;
  };
  const roots = new Set<string>();
  for (const f of mod.functions) walk(f.body, (v) => {
    if (v.kind !== "fieldSet" || typeof v.field !== "string" || v.field.startsWith("%") || v.field.startsWith("#")) return;
    if (!v.value || numberValueOf(v.value) === null) return;
    const r = root(v.className, v.field);
    if (r === null || !eligible(byName.get(r))) return;
    if (byName.get(r)!.fields.find(x => x.name === v.field)?.type.kind !== "dyn") return;
    roots.add(`${r}.${v.field}`);
  });
  if (roots.size === 0) return { mod, shadows };
  const out = classes.map((c) => {
    const fields: IrClassDef["fields"] = [];
    let changed = false;
    for (const f of c.fields) {
      fields.push(f);
      const r = f.type.kind === "dyn" ? root(c.name, f.name) : null;
      if (r === null || !roots.has(`${r}.${f.name}`)) continue;
      fields.push({ name: shadowNumName(f.name), type: { kind: "f64" } }, { name: shadowStateName(f.name), type: { kind: "bool" } });
      shadows.set(`${c.name}.${f.name}`, { num: shadowNumName(f.name), st: shadowStateName(f.name) });
      changed = true;
    }
    return changed ? { ...c, fields } : c;
  });
  return { mod: { ...mod, classes: out }, shadows };
}
