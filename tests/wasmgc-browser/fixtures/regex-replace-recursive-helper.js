// A shader-include expander: the replacer resolves the included chunk through the same global regular expression.
const chunks = { lights: "L1\n  #include <normal>\nL2", normal: "N", empty: "" };
const includePattern = /^[ \t]*#include +<([\w\d./]+)>/gm;
export function resolveIncludes(source) { return source.replace(includePattern, includeReplacer); }
function includeReplacer(match, include) {
  const chunk = chunks[include];
  if (chunk === undefined) throw new Error("cannot resolve #include <" + include + ">");
  return resolveIncludes(chunk);
}
/** @param {any} source */
export function untyped(source) { return source.replace(includePattern, includeReplacer); }
/** @param {any} count */
export function defines(source, count) { return source.replace(/NUM_PLANES/g, count).replace(/HALF_PLANES/g, count / 2); }
