function make() {
  return function (n) { let t = 0; for (let i = 0; i < skipped; i += 1) t += n; return t; };
}
export const loop = make();
var skipped = 0;
export function step(prev) {
  var saved = skipped;
  skipped = 0;
  skipped += 2;
  skipped = saved;
  return skipped;
}
export function reset(v) { skipped = v; }
