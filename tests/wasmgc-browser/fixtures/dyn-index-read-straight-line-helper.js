// Number-keyed reads of untyped values in straight-line code (no loop): each read is its own constant index.
export function first4(e) {
  const a = e[0], b = e[1], c = e[2], d = e[3];
  return `${a} ${b} ${c} ${d}`;
}
export function odd(e) {
  return `${e[-0]} ${e[NaN]} ${e[1.5]} ${e[-1]} ${e[2 ** 32]} ${e[e.length]}`;
}
export function blend(p, q) {
  const w = p[3], x = q[0], y = p[1], z = q[2];
  const head = p[0] - z / 4, spread = w * 2 - z + x * y;
  return [head, y * 3 - x, (x + w) % 7, spread];
}
