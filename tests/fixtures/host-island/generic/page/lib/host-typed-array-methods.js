// The read-only methods of a typed array the host hands over (DOMMatrix.toFloat64Array), from untyped JavaScript, as
// a browser's Float64Array answers them (host-typed-array-methods.ts).
export function run() {
  const m = new DOMMatrix([1, 0, 0, 1, 5, 6]).toFloat64Array();
  let visits = 0;
  m.forEach(() => { visits++; });
  return [
    `some ${m.some((v) => v > 4)} every ${m.every((v) => v >= 0)} find ${m.find((v) => v > 4)} findIndex ${m.findIndex((v) => v > 4)}`,
    `reduce ${m.reduce((a, v) => a + v, 0)} forEach ${visits}`,
    `includes ${m.includes(6)} indexOf ${m.indexOf(6)} ${m.indexOf(7)} at ${m.at(-1)}`,
    `join ${m.join("|")}`,
  ];
}
