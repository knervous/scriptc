// An array pattern over a union of tuples, and of tuples and arrays.
type Item = number | [number, number] | [number, number, string];
function entry(item: Item): { id: number; level: number; label?: string } {
  if (!Array.isArray(item)) return { id: item, level: 1 };
  const [id, level, label] = item;
  return label === undefined ? { id, level } : { id, level, label };
}
const entries = (...list: Item[]) => list.map((item) => entry(item));
console.log(JSON.stringify(entries(3, [4, 5], [6, 7, "eight"])));

function pair(value: [string] | [string, number] | undefined): string {
  if (!value) return "none";
  const [name, count = 10] = value;
  return `${name}:${count}`;
}
console.log(pair(undefined), pair(["a"]), pair(["b", 2]));

function first(value: string[] | [string, number]): string {
  const [head, next] = value;
  return `${head} ${next}`;
}
console.log(first(["x", "y"]), first(["z", 1]), first([]));
