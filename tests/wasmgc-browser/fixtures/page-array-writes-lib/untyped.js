let kept;
/** An image filter as untyped packages write them: elements, set and fill on the array it is given. */
export function grey(d, by) {
  for (let i = 0; i < 2; i++) d[i] = by + i;
  d.set([7, 8], 2);
  d.fill(3, 4, 5);
  return d.length;
}
export function keep(d) { kept = d; }
export function touch(i, v) { kept[i] = v; }
