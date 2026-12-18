export function memo(fn, deps) {
  return deps.length >= 0 ? fn : null;
}
