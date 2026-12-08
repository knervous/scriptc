// Optional calls of functions with rest parameters: packed arguments, as in a plain call.
// @native-only: the engine lane has no array of unknown
type Sum = (label: string, ...n: number[]) => number;
const sums = new Map<string, Sum>([["add", (label, ...n) => { console.log(label, n.length); return n.reduce((a, b) => a + b, 0); }]]);
console.log(sums.get("add")?.("three", 1, 2, 3), sums.get("add")?.("none"), sums.get("no")?.("x", 1));
const rest = [4, 5];
console.log(sums.get("add")?.("spread", ...rest));

const handlers = new Map<number, (...args: unknown[]) => unknown>();
function add(id: number, value: unknown): void {
  if (typeof value === "function") handlers.set(id, value as (...args: unknown[]) => unknown);
}
add(1, () => "fired");
add(2, (...args: unknown[]) => args.length);
add(3, (a: unknown, b: unknown) => [a, b].length);
for (const id of [1, 2, 3, 4]) {
  const fn = handlers.get(id);
  console.log(id, fn?.(), fn?.(1, "b"), handlers.get(id)?.(true));
  fn?.();
}
