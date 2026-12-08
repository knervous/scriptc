// `entries()` and `keys()` of a readonly tuple in a for-of head.
const [x, y, z] = [4, 5, 6];
for (const [index, value] of ([x, y, z] as const).entries()) console.log(index, value);

const names: readonly [string, string] = ["left", "right"];
for (const [index, name] of names.entries()) {
  if (index === 1) continue;
  console.log(index, name);
}
for (const index of names.keys()) console.log(names[index as 0 | 1]);

const row = ["a", 1, true] as const;
for (const entry of row.entries()) console.log(entry[0], String(entry[1]));
for (const [, value] of row.entries()) console.log(typeof value);
