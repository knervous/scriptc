// A type parameter that only a union parameter mentions (`v: T | T[]`)
// binds from the instance part referencing the same generic (`number[]`
// in `number | number[]`), for a top-level generic function and for a
// generic arrow nested in a function, each instantiated several ways.
function count<T>(v: T | T[]): number {
  return Array.isArray(v) ? v.length : 1;
}

function run(): void {
  const size = <T>(v: T | T[], label: string): string => `${label}:${Array.isArray(v) ? v.length : 1}`;
  console.log(size(1, "n"), size([1, 2], "ns"), size("a", "s"), size(["b", "c", "d"], "ss"));
  const firstOf = <T>(v: T | T[], fallback: T): T => (Array.isArray(v) ? (v.length > 0 ? v[0]! : fallback) : v);
  console.log(firstOf(7, 0), firstOf([8, 9], 0), firstOf([] as number[], -1), firstOf(["p", "q"], ""));
}

console.log(count(3), count([4, 5]), count("x"), count(["x", "y", "z"]), count(true));
run();
