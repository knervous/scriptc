// The same read, returned through a declared result type.
const xs = [1, 2, 3];
const at = (i: number): number => xs[i];
console.log(at(1));
console.log(at(7) === undefined);
