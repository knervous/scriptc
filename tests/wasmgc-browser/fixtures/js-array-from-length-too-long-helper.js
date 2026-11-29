// Array.from({ length }) past the array length limit in untyped JS: a RangeError before any element is made.
export function report() {
  const out = [];
  for (const length of [2 ** 32, 2 ** 32 + 5, Number.MAX_SAFE_INTEGER]) {
    try { const a = Array.from({ length }); out.push(`ok ${a.length}`); } catch (e) { out.push(`${e.name}: ${e.message} ${e instanceof RangeError}`); }
  }
  return out.join("\n");
}
