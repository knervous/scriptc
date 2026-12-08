/* A specialization of an untyped function that no caller takes (lower-calls.ts, untypedInstanceInstead) is dead code, and
 * the operations the compiler refused in it are no refusals of the program: a release build would count them. It leaves
 * the module here, with the specializations and closures only it uses. */
import type { IrModule } from "../../ir/ir.js";

/** Removes the functions of `candidates` that nothing else in the module names. A copy still named stays: one in a call
 * cycle that was lowered before its replacement was known. */
export function dropReplacedCopies(module: IrModule, candidates: ReadonlySet<string>): void {
  if (candidates.size === 0) return;
  const kept = new Set<string>(), queue: string[] = [];
  const scan = (node: unknown): void => {
    if (typeof node === "string") { if (candidates.has(node) && !kept.has(node)) { kept.add(node); queue.push(node); } return; }
    if (node === null || typeof node !== "object") return;
    for (const value of node instanceof Map ? [...node].flat() : node instanceof Set || Array.isArray(node) ? node : Object.values(node)) scan(value);
  };
  const { functions, ...rest } = module, dead = new Map(functions.filter((f) => candidates.has(f.name)).map((f) => [f.name, f]));
  scan(rest);
  for (const fn of functions) if (!dead.has(fn.name)) scan(fn);
  for (let name = queue.pop(); name !== undefined; name = queue.pop()) scan(dead.get(name));
  module.functions = functions.filter((f) => !dead.has(f.name) || kept.has(f.name));
}
