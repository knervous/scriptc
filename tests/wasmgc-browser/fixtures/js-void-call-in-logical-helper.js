// @ts-nocheck
// Vue's reactivity (isDirty): `refreshComputed(dep.computed) || dep.version !== version`, where refreshComputed
// returns nothing: its value is undefined, which `||` takes as false.
let refreshed = 0;
function refreshComputed(computed) {
  if (computed.dirty) { computed.version++; computed.dirty = false; refreshed++; }
}
export function run() {
  const dep = { version: 1, computed: { dirty: true, version: 1 } };
  const dirty = (version) => !!(dep.computed && (refreshComputed(dep.computed) || dep.computed.version !== version));
  const a = dirty(1), b = dirty(2);
  const v = refreshComputed(dep.computed);
  let tested = 0;
  if (dep.computed && (refreshComputed(dep.computed) || dep.computed.version !== 3)) tested++;
  dep.computed.dirty = true;
  if (refreshComputed(dep.computed)) tested += 10;
  return `${a} ${b} ${refreshed} ${v === undefined} ${tested} ${refreshed}`;
}
// A minified namespace: `!` in front of a call that returns nothing.
var P;
!function (t) { t.a = 1; }(P || (P = {}));
console.log("not", P.a, !refreshComputed({}));
