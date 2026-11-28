// A `let` without an initializer that a hoisted function declared above it captures: a read before the declaration
// runs is the ReferenceError, and the declaration leaves the binding undefined until the function assigns it.
import { run } from "./tdz-uninitialized-let-capture-helper.js";
function outer(): string {
  function set(v: number): void { value = v; }
  function get(): number | undefined { return value; }
  const before = (() => { try { return String(get()); } catch (e) { return (e as Error).name; } })();
  let value: number | undefined;
  const after = String(get());
  set(4);
  return `${before} ${after} ${get()}`;
}
console.log(outer());
console.log(run());
