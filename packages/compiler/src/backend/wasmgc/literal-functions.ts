/* The function literals without captures that need an object of their own each time they are evaluated.
 *
 * `const f = () => { count++; }` in a function that runs twice makes two functions: two components that each add such a handler to a Set have
 * added two, and removing one leaves the other. A function without captures is otherwise one closure for the whole program, made on first use,
 * which costs nothing to evaluate again. It stays that where nobody can tell:
 *   - a declared function, a method or a helper: one function by JavaScript's rules too;
 *   - a literal evaluated once, in a module's own code outside loops;
 *   - a literal handed straight to a function that only calls it (`list.map((x) => x.id)`: the list helpers).
 *
 * The front end lifts a literal, and a function declared inside another, to a function named `%fn.<n>`, and evaluates it by one closure expression
 * (a nested declaration's is bound to its name once per call); a copy of the enclosing function has one of its own. An untyped class's methods are
 * lifted under the same names and read by helpers: one function each. Left alone too is a function whose body uses itself as a value, by its own
 * name: without captures it has no other way to find its object than the shared one.
 *
 * Pure function of the IR: only type imports besides the traversal. */
import type { IrExpr, IrModule, IrStmt } from "../../ir/ir.js";
import { everyStmtList } from "../../ir/traverse.js";

const LOOPS: ReadonlySet<IrStmt["kind"]> = new Set(["while", "doWhile", "for", "forOf"]);
const isLiteral = (e: IrExpr): e is IrExpr & { kind: "closure" } => e.kind === "closure" && e.adapts !== true && e.captures.length === 0 && e.fnName.startsWith("%fn.");
/** Helpers over an untyped class's members, which answer its methods. */
const readsMembers = (name: string): boolean => name.startsWith("%dyn.class.") || name.startsWith("%prototype.");

/** The names of the literals `mod` evaluates more than once where the program could tell one evaluation from another. */
export function literalsMadeAnew(mod: IrModule): Set<string> {
  const functions = new Map(mod.functions.map((f) => [f.name, f]));
  /** By literal: the functions that evaluate it, whether it may be evaluated again, whether something may keep it. */
  const literals = new Map<string, { by: Set<string>; again: boolean; kept: boolean }>(), shared = new Set<string>();
  /** Whether `callee` does nothing with its parameter but call it. */
  const onlyCalls = new Map<string, boolean>();
  const calledOnly = (callee: string, at: number): boolean => {
    const key = `${at} ${callee}`, known = onlyCalls.get(key);
    if (known !== undefined) return known;
    const f = functions.get(callee), id = f?.params[at]?.localId;
    let only = false;
    if (f !== undefined && id !== undefined) {
      let reads = 0, calls = 0;
      only = everyStmtList(f.body, {
        stmt: (s) => !(s.kind === "assign" && s.localId === id),
        expr: (e) => {
          if (e.kind === "varRef" && e.localId === id) reads++;
          else if (e.kind === "callValue" && e.callee.kind === "varRef" && e.callee.localId === id) calls++;
          return !(e.kind === "closure" && e.captures.includes(id));
        },
      }) && reads === calls;
    }
    onlyCalls.set(key, only);
    return only;
  };
  for (const f of mod.functions) {
    const moduleCode = f.name.startsWith("%init"), looped = new Set<IrExpr>(), handed = new Set<IrExpr>();
    let itself = 0;
    everyStmtList(f.body, {
      stmt: (s) => {
        if (moduleCode && LOOPS.has(s.kind)) everyStmtList([s], { stmt: () => true, expr: (e) => { if (isLiteral(e)) looped.add(e); return true; } });
        return true;
      },
      expr: (e) => {
        // (a call is seen before its arguments)
        if (e.kind === "call") e.args.forEach((a, at) => { if (isLiteral(a) && calledOnly(e.callee, at)) handed.add(a); });
        else if (e.kind === "selfRef") itself++;
        else if (e.kind === "callValue" && e.callee.kind === "selfRef") itself--;
        else if (isLiteral(e)) {
          let known = literals.get(e.fnName);
          if (known === undefined) literals.set(e.fnName, known = { by: new Set(), again: false, kept: false });
          if (known.by.has(f.name) || readsMembers(f.name)) shared.add(e.fnName);
          known.by.add(f.name);
          if (!moduleCode || looped.has(e)) known.again = true;
          if (!handed.has(e)) known.kept = true;
        }
        return true;
      },
    });
    if (itself !== 0) shared.add(f.name);
  }
  const out = new Set<string>();
  for (const [name, { again, kept }] of literals) {
    const f = functions.get(name);
    if (again && kept && !shared.has(name) && f !== undefined && !f.captures?.length) out.add(name);
  }
  return out;
}
