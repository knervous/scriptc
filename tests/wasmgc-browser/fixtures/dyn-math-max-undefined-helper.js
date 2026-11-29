// Math.max and Math.min over untyped element reads, where a read past the end is undefined.
export function largest(p, q) {
  const w = p[3], z = q[2];
  return Math.max(w, z);
}
export function smallest(p, q) {
  const x = q[0], y = p[1];
  return Math.min(x, y);
}
