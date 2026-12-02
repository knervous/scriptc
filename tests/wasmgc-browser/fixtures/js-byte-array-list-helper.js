// An array of byte arrays in a `let` (untyped storage): its length, its elements by index, iteration, and writes
// through an element all reach the same Uint8Arrays.
export function run(out) {
  let d = [new Uint8Array(3), new Uint8Array(3)];
  out(`${d.length} ${d[0].length} ${d[0] instanceof Uint8Array}`);
  for (let e = 0; e < 3; e++) { d[0][e] = e + 1; d[1][e] = 9; }
  for (let t of d) t[1] = 5;
  const first = d[0];
  first[2] = 200;
  out(d.map((a) => Array.from(a).join(",")).join(" | "));
}
