// A union of a fixed-length tuple and an array of the same element type (a UI renderer's affine.ts:
// `type Affine = [number x 6]`, `type Projective = number[]`, `project(matrix: Affine | Projective, point)`): length,
// indexing, join, Array.from, narrowing back to the tuple by length, tuples and arrays flowing in, and an optional one.
// Same output as Node.
type Affine = [number, number, number, number, number, number];
type Projective = number[];
interface Point { x: number; y: number }
function point([a, b, c, d, e, f]: Affine, { x, y }: Point): Point {
  return { x: a * x + c * y + e, y: b * x + d * y + f };
}
function project(matrix: Affine | Projective, { x, y }: Point): Point {
  if (matrix.length === 6) return point(matrix as Affine, { x, y });
  const m = matrix;
  const w = m[3]! * x + m[7]! * y + m[15]!;
  if (!(w > 1e-6)) throw new Error("Tilted layer point lies behind the viewer");
  return { x: (m[0]! * x + m[4]! * y + m[12]!) / w, y: (m[1]! * x + m[5]! * y + m[13]!) / w };
}
function cssMatrix(matrix: Affine | Projective): string { return matrix.length === 6 ? `matrix(${matrix.join(",")})` : `matrix3d(${matrix.join(",")})`; }
const affine: Affine = [2, 0, 0, 2, 10, 20];
const projective: Projective = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 0, 2];
const p1 = project(affine, { x: 1, y: 1 }), p2 = project(projective, { x: 2, y: 4 });
console.log(p1.x, p1.y, p2.x, p2.y);
console.log(cssMatrix(affine));
console.log(cssMatrix(projective));
const pick = (tilted: boolean): Affine | Projective => (tilted ? projective : affine);
console.log(Array.from(pick(false)).length, Array.from(pick(true)).reduce((s, v) => s + v, 0));
const maybe: Affine | Projective | undefined = Math.random() > 2 ? affine : undefined;
console.log(maybe?.length ?? "none");
