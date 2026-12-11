// Typed lists and tuples read by untyped code: by number, inside and past the end, and taken apart by an array pattern.
/* eslint-disable @typescript-eslint/no-explicit-any */
interface Body { outline: [number, number][]; spans: number[][]; names: string[]; mixed: (string | undefined)[] }

const body: Body = {
  outline: [[0, 0], [4, 0], [4, 3], [0, 3]],
  spans: [[1, 2, 3], [4], []],
  names: ["a", "b"],
  mixed: ["x", undefined, "y"],
};

function edges(path: any): number {
  // Walk the closed path pair by pair: each point and the next, the last wrapping to the first.
  let sum = 0;
  const count = path.length;
  for (let i = 0; i < count; i++) {
    const [x1, y1] = path[i];
    const [x2, y2] = path[(i + 1) % count];
    sum += Math.abs(x2 - x1) + Math.abs(y2 - y1);
  }
  return sum;
}

function taken(value: any): string {
  const [first, second, ...rest] = value.outline;
  const [a, b, c] = value.spans[0], [d, e] = value.spans[1], [f = "none"] = value.spans[2];
  const [x] = second, [y, z, w] = second;
  const [m, n = "default", o] = value.mixed;
  return [first[0], rest.length, a + b + c, d, e, f, x, y, z, w, m, n, o].map(String).join(" ");
}

function read(list: any, at: any): string { return String(list[at]); }

console.log(edges(body.outline), taken(body));
console.log([0, 2, 3, 1.5, -1, NaN, 2 ** 32, "1"].map((at) => read(body.spans[0], at)).join(" "), read(body.names, 1), read(body.mixed, 1));

// A write through the untyped side shows on the typed side, and the other way round.
const rows: number[][] = [[1], [2]];
function firstOf(list: any): string { const [[n]] = list; return String(n) + list[0][0]; }
(rows as any)[0][0] = 5;
console.log(firstOf(rows), rows[0]![0]);
rows[0]![0] = 6;
console.log(firstOf(rows));
const flat: number[] = [1, 2];
const view: any = flat;
view[0] = 7;
const [seven, two] = view;
console.log(seven, two, flat[0]);
flat.push(3);
const [, , three] = view;
console.log(three, view[2], view[3]);
