/* Checks that cannot succeed.
 *
 * A value goes to a place of another type through the untyped form: made untyped, then checked as that type. When the
 * value's own type is known and is a class that is no class of the target, the check throws whatever the value is, where
 * JavaScript goes on (`const all: Box<string> = Box.empty`, a `Box<any>`: two classes here, one there).
 *
 * SCRIPTC_FAILING_CHECKS=1 prints each place to stderr on a native build. It changes no code. */
import { readFileSync } from "node:fs";
import type { IrModule, IrType, SrcLoc } from "./ir.js";

type Node = Record<string, unknown> & { kind: string };
export interface FailingCheck { loc: SrcLoc; fn: string; from: string; to: string }

export function findFailingChecks(mod: IrModule): FailingCheck[] {
  const classes = new Map((mod.classes ?? []).map((c) => [c.name, c])), unions = new Map((mod.unions ?? []).map((u) => [u.id, u.arms]));
  const armsOf = (t: IrType): readonly IrType[] => t.kind === "union" ? unions.get(t.unionId) ?? [] : [t];
  const under = (name: string | undefined, base: string): boolean => {
    for (let at = name; at !== undefined; at = classes.get(at)?.base ?? undefined) if (at === base) return true;
    return false;
  };
  // A generic class with bases of its own: `D%X` is under its `B%X`, and is a `D` all the same.
  const instances = new Map<string, string[]>();
  for (const c of classes.values()) if (c.genericOf) instances.set(c.genericOf, [...instances.get(c.genericOf) ?? [], c.name]);
  const isA = (name: string, base: string): boolean => under(name, base) || (instances.get(base) ?? []).some((instance) => under(name, instance));
  /** Whether an instance declared as `from` can pass the check for `to`. */
  const can = (from: IrType, to: IrType): boolean => {
    if (from.kind !== "object" || !classes.has(from.className)) return true;
    if (to.kind === "object") return !classes.has(to.className) || isA(from.className, to.className) || [to.className, ...instances.get(to.className) ?? []].some((name) => isA(name, from.className));
    return to.kind === "dyn" || to.kind === "jsval";
  };
  const name = (t: IrType): string => t.kind === "object" ? t.className : t.kind === "union" ? armsOf(t).map(name).join(" | ") : t.kind;
  const out: FailingCheck[] = [];
  const walk = (v: unknown, fn: string): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) { for (const x of v) walk(x, fn); return; }
    const at = v as Node;
    if (at.kind === "dynCheck" && (at["value"] as Node).kind === "dynFrom") {
      const from = ((at["value"] as Node)["value"] as { type: IrType }).type, to = at["type"] as IrType;
      if (!armsOf(from).some((f) => armsOf(to).some((t) => can(f, t)))) out.push({ loc: at["loc"] as SrcLoc, fn, from: name(from), to: name(to) });
    }
    for (const k in at) if (k !== "loc" && k !== "type") walk(at[k], fn);
  };
  for (const f of mod.functions) walk(f.body, f.name);
  return out;
}

export function reportFailingChecks(mod: IrModule): void {
  if (process.env["SCRIPTC_FAILING_CHECKS"] !== "1") return;
  const found = findFailingChecks(mod), line = ({ file, start }: SrcLoc): number => {
    try { return readFileSync(file, "utf8").slice(0, start).split("\n").length; } catch { return 0; }
  };
  for (const f of found) process.stderr.write(`failing check ${f.loc.file}:${line(f.loc)} ${f.fn}: ${f.from} as ${f.to}\n`.slice(0, 400));
  process.stderr.write(`failing checks: ${found.length}\n`);
}
