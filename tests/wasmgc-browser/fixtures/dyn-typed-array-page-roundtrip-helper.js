// A program's typed arrays handed from untyped code to page functions and back (dyn-typed-array-page-roundtrip.ts):
// the page writes the elements, keeps the array, and gives it back; memory grows in between.
var F32 = Float32Array;
export function pageWrite(a) { globalThis.auditWrite(a); return a[1]; }
export function pageKeep(a) { globalThis.auditKeep(a); a[2] = 4.5; return globalThis.auditRead(); }
export function pageBack(a) { const b = globalThis.auditIdentity(a); b[0] = -7; return [b === a, a[0], b.length, b instanceof Float32Array].join(" "); }
export function pageList(a, b) { const l = globalThis.auditPageList(a, b, a); return [l[0] === a, l[1] === b, l[2] === l[0], l.length].join(" "); }
export function grow(a, n) {
  globalThis.auditKeep(a);
  const blocks = [];
  for (let i = 0; i < n; i++) { const x = new F32(1 << 18); x[i] = i; blocks.push(x); }
  globalThis.auditWrite(a);
  a[3] = 0.25;
  const kept = globalThis.auditKept();
  return [kept === a, kept[1], kept[3], a[1], blocks.length, blocks[n - 1][n - 1]].join(" ");
}
