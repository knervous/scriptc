// A typed array indexed by a number that is undefined at run time (a read past a list's end): the store reaches no
// element and throws nothing, and the elements read as before. (Node keeps the stored value under the name "undefined",
// which the native page lane does not.)
const marks = new Uint8Array([1, 1, 1, 1]);
const visible: number[] = [0, 2];
let cleared = 0;
for (let i = 0; i < 4; i++) {
  const index = visible[i]!;
  marks[index] = 0;
  if (index < marks.length) cleared++;
}
console.log(marks.join(), cleared);
const counts = new Int32Array(3);
const kinds: number[] = [1, 1];
for (let i = 0; i < 3; i++) {
  const kind = kinds[i]!;
  counts[kind] = counts[kind]! + 1;
  if (kind === 1) counts[kind]! += 10;
}
console.log(counts.join(), counts[kinds[7]!]! > 0);
const parents = new Int32Array(3).fill(-1);
[[1, 2], [], undefined].forEach((children, at) => children?.forEach((child) => (parents[child] = at)));
console.log(parents.join());
