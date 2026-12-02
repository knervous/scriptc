// localeCompare on a string the code types, with an argument it does not: a record field read from an untyped value.
/**
 * @param {{ name: string }} a - a typed define
 * @param b - an untyped one
 */
function byName(a, b) {
  return a.name.localeCompare(b.name);
}
export function sortedDefines(options) {
  const defines = [];
  for (const [name, value] of Object.entries(options.defines ?? {})) defines.push({ name, value });
  defines.sort(byName);
  return `${defines.map((d) => `${d.name}=${d.value}`).join(" ")} ${byName({ name: "a" }, { name: 1 })} ${byName({ name: "b" }, {})}`;
}
