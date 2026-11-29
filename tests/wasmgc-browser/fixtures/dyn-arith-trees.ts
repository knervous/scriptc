// Untyped arithmetic trees whose operators make numbers (`a * b + c * d`): each node is the number operation when its
// operands are numbers and the generic operator otherwise, with every operand read and every conversion in source order.
import { log, inputs, dot2, poly, scale, mixed, order } from "./dyn-arith-trees-helper.js";
const show = (v: number): string => v === 0 && 1 / v < 0 ? "-0" : String(v);
const rows = inputs() as unknown[][];
for (let j = 0; j < rows.length; j++) {
  const row = rows[j]!, a = row[0], b = row[1], c = row[2], d = row[3];
  log.length = 0;
  const r1 = dot2(a, b, c, d), r2 = poly([a, b, c, d]), r3 = order(a, b, c, d);
  console.log(show(r1), show(r2), show(r3), log.join(","));
}
const m = [1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1], holes = [1, , 3], short = [2, 2];
console.log(scale(m), scale([...m]), scale(holes), scale(short), scale(["2", 2, 2, 0, 1, 1, 1]), mixed(m, 2, 3), mixed([1, 2], 1, 1));
let sum = 0;
for (let i = 0; i < 200; i++) { m[0] = i % 7; m[5] = i / 3; const s1: number = scale(m), s2: number = mixed(m, i, 1); sum = sum + s1 + s2; }
console.log(sum.toFixed(6));
