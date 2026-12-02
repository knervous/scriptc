// Tuple rows read from an array the program built (so the element read keeps a hole arm) and spread through a
// conditional into a number[] (a UI renderer's composition: `values.set([...(inverse ? [inverse.a, inverse.c, inverse.e] :
// rows![0]), w, ...(rows ? rows[2] : [0, 0, 1]), 0])`). Same output as Node.
type Row = [number, number, number];
function homography(scale: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < 3; i++) rows.push([i === 0 ? scale : 0, i === 1 ? scale : 0, i === 2 ? 1 : 0]);
  return rows;
}
function pack(inverse: { a: number; c: number; e: number } | null, rows: Row[] | undefined): number[] {
  const values = new Float32Array(8);
  values.set([...(inverse ? [inverse.a, inverse.c, inverse.e] : rows![0]!), 9]);
  values.set([...(rows ? rows[2]! : [0, 0, 1]), 0], 4);
  return Array.from(values);
}
console.log(pack(null, homography(2)).join(","));
console.log(pack({ a: 1, c: 2, e: 3 }, undefined).join(","));
