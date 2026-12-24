// @ts-nocheck
/** A matrix whose elements are read as `number | undefined` (an index may be past the end).
 * @param {number[]} e */
export function row(e, x, y) {
  const a = e[0], b = e[1], c = e[2], d = e[3];
  return [a * x + b * y + c, a * d - b * c, (a + b) * (c + d) / (a - d), a / b - c / d];
}
/** @param {number[]} out @param {number[]} e */
export function store(out, e) {
  const a = e[0], b = e[1], c = e[2];
  out[0] = a * b + c;
  out[1] = a + b + c;
  out[2] = -a * b;
  return out;
}
