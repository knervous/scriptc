// Spreading fixed-length tuples where a number[] is built (a UI renderer's instrument and emitters): into an array literal
// (`[...linear(colour), 1]`, `[...header.bounds, ...rows[0].slice(0, 3), 0]`), onto an array (`normals.push(...n)`),
// into Math.max, into a rest parameter, and a tuple-or-literal default (`...(layer?.[0] ?? [1, 0, 0, 0])`).
// Same output as Node.
type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];
const linear = (hex: string): Vec3 => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3;
const sum = (...values: number[]): number => values.reduce((a, b) => a + b, 0);
const colour = [...linear("#ff8000"), 1];
console.log(colour.map((c) => c.toFixed(3)).join(","));
const bounds: Vec4 = [0, 0, 4, 2];
const rows: number[][] = [[1, 2, 3, 9], [4, 5, 6, 9]];
console.log([...bounds, ...rows[0]!.slice(0, 3), 0].join(","));
const positions: number[] = [], normals: number[] = [];
const p: Vec3 = [1, 2, 3], n: Vec3 = [0, 1, 0];
positions.push(...p);
normals.push(...n, ...p);
console.log(positions.length, normals.join(","));
const emitterColour: Vec3 = [0.2, 0.9, 0.4];
console.log(Math.max(...emitterColour), Math.min(...emitterColour), sum(...p));
const layer: Vec4[] | undefined = undefined as Vec4[] | undefined;
const layers: Vec4[] = [[2, 0, 0, 0]];
console.log([7, ...(layer?.[0] ?? [1, 0, 0, 0])].join(","), [...(layers[0] ?? [1, 0, 0, 0])].join(","));
// Arrays asserted to tuples: a validated number[] (`numbers(camera.vanish, "camera.vanish", 2) as [number, number]`) and
// rows (`invertRows(m) as unknown as [number[], number[], number[]]`).
function numbers(value: number[], name: string, length: number): number[] {
  if (value.length !== length) throw new Error(`${name} must have ${length} numbers`);
  return value.map((v) => v * 1);
}
const vanish = numbers([0.5, 0.25], "camera.vanish", 2) as [number, number];
const [vx, vy] = vanish;
console.log(vx + vy, vanish.length);
const invert = (m: number[][]): number[][] => m.map((row) => row.map((v) => -v));
const [r0, r1, r2] = invert([[1, 2], [3, 4], [5, 6]]) as unknown as [number[], number[], number[]];
console.log(r0!.join(","), r1!.join(","), r2!.join(","));
