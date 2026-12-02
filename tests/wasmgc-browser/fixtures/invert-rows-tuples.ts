// A UI renderer's native.ts invertRows: rows as an array of 3-tuples, destructured through a tuple-of-tuples assertion,
// and `rows.flat().every(Number.isFinite)` over the result. Same output as Node.
interface M { m11: number; m12: number; m14: number; m21: number; m22: number; m24: number; m41: number; m42: number; m44: number }
function homography(matrix: M): [number, number, number][] {
  return [[matrix.m11, matrix.m21, matrix.m41], [matrix.m12, matrix.m22, matrix.m42], [matrix.m14, matrix.m24, matrix.m44]];
}
function invertRows(m: [number, number, number][]): [number, number, number][] {
  const [[a, b, c], [d, e, f], [g, h, i]] = m as [[number, number, number], [number, number, number], [number, number, number]];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const determinant = a * A + b * B + c * C;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) throw new Error(`singular ${determinant} ${[a, b, c, d, e, f, g, h, i].join(",")}`);
  const rows: [number, number, number][] = [
    [A / determinant, -(b * i - c * h) / determinant, (b * f - c * e) / determinant],
    [B / determinant, (a * i - c * g) / determinant, -(a * f - c * d) / determinant],
    [C / determinant, -(a * h - b * g) / determinant, (a * e - b * d) / determinant],
  ];
  if (!rows.flat().every(Number.isFinite)) throw new Error("not finite");
  return rows;
}
const scale: M = { m11: 2, m12: 0, m14: 0, m21: 0, m22: 4, m24: 0, m41: 10, m42: 20, m44: 1 };
console.log(invertRows(homography(scale)).map((r) => r.map((v) => v.toFixed(3)).join(" ")).join(" | "));
console.log(homography(scale).flat().join(","), [[1, 2], [3]].flat().length);
