// The readonly spellings of a tuple-or-array matrix union (a UI renderer's affine.ts: `type Projective = readonly number[]`,
// `type Affine = readonly [number x 6]`, `project(matrix: Affine | Projective, point)`), a method answering it, and a
// callback capturing it (runtime.ts: `const matrix = this.matrix(layer); corners.some(([x, y]) => project(matrix, ...))`).
// Same output as Node.
type Projective = readonly number[];
type Affine = readonly [number, number, number, number, number, number];
interface Point { x: number; y: number }
const identity = (): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const multiply = (a: Projective, b: Projective): Projective => a.map((v, i) => v * b[i]! + (i === 12 ? b[12]! : 0));
function point([a, b, c, d, e, f]: Affine, { x, y }: Point): Point { return { x: a * x + c * y + e, y: b * x + d * y + f }; }
function canonical(tilted: boolean, shift: number): Affine | Projective {
  if (!tilted) return [1, 0, 0, 1, shift, 0];
  const m = identity(); m[12] = shift;
  const factors: Projective[] = [identity(), m];
  return factors.reduce((p, f) => multiply(p, f));
}
function project(matrix: Affine | Projective, { x, y }: Point): Point {
  if (matrix.length === 6) return point(matrix as Affine, { x, y });
  const m = matrix;
  const w = m[3]! * x + m[7]! * y + m[15]!;
  return { x: (m[0]! * x + m[4]! * y + m[12]!) / w, y: (m[1]! * x + m[5]! * y + m[13]!) / w };
}
class Runtime {
  private matrix(tilted: boolean) { return canonical(tilted, 5); }
  outside(tilted: boolean, width: number): boolean {
    const matrix = this.matrix(tilted);
    const corners = [[0, 0], [10, 0], [0, 10], [10, 10]];
    return corners.some(([x, y]) => { const p = project(matrix, { x: x!, y: y! }); return p.x < 0 || p.x > width; });
  }
}
const rt = new Runtime();
console.log(rt.outside(false, 12), rt.outside(true, 20), rt.outside(true, 12));
