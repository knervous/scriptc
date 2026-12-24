// Arithmetic over several operands that are `number | undefined`: undefined takes part as NaN, and what comes out is an
// ordinary number, never undefined, wherever it goes next (typeof, text, JSON, a list element, a default, a comparison).
import { row, store } from "./number-or-undefined-trees-helper.js";

const show = (n: number | undefined): string => `${typeof n}:${String(n)}:${JSON.stringify([n])}:${n === undefined}:${n ?? "none"}:${Object.is(n, NaN)}`;
const lists: number[][] = [[1, 2, 3, 4], [1, 2, 3], [1, 2], [1], [], [-0, 0, -0, 0], [NaN, 1, 2, 3], [Infinity, -Infinity, 1, 0]];
for (const list of lists) {
  console.log(row(list, 2, 3).map(show).join(" "));
  console.log(store([9, 9, 9], list).map(show).join(" "));
}
// The same in typed code, reading past the end of a list and a missing map entry.
function dot(a: number[], m: Map<string, number>): number {
  const x: number | undefined = a[0], y: number | undefined = a[1], z = m.get("z");
  const left = x === undefined ? NaN : x, right = y === undefined ? NaN : y;
  return left * right + (z === undefined ? NaN : z) * left - (z === undefined ? NaN : z);
}
for (const list of lists) console.log(show(dot(list, new Map([["z", 2]]))), show(dot(list, new Map())));
const kept: (number | undefined)[] = [dot([], new Map()), dot([1, 2], new Map([["z", 1]]))];
console.log(kept.map(show).join(" "), kept.indexOf(undefined), kept.includes(NaN));
