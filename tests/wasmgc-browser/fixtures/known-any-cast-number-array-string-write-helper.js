// An array literal of numbers held through a JSDoc `any` cast, then given a string element by untyped code.
export function relabel() {
  const slots = /** @type {any} */ ([1, 2, 3]);
  slots[1] = "two";
  return JSON.stringify(slots);
}
