/** `%class.methodHeld:<root>/<method>()`: whether no prototype object of the class family rooted at `<root>` has changed its
 * member `<method>` since it was made (held-members.ts). The WasmGC emitter reads from these names which members the object
 * runtime keeps a flag for. */
export const METHOD_HELD_PREFIX = "%class.methodHeld:";

/** The method a `%class.methodHeld:` helper answers for, or null for another function. */
export function heldMethodName(fn: { name: string }): string | null {
  return fn.name.startsWith(METHOD_HELD_PREFIX) ? fn.name.slice(fn.name.indexOf("/", METHOD_HELD_PREFIX.length) + 1) : null;
}
