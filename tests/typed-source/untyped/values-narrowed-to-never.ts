// A type guard `obj is Object` leaves nothing of `string | number | object` for its else branch, and strings arrive there.
export {};
class Uri { path = "/p"; }
function isObject(obj: unknown): obj is Object {
  return typeof obj === "object" && obj !== null && !Array.isArray(obj);
}
function text(value: string | boolean | number | null | object): string {
  return value === null ? "none" : isObject(value) || Array.isArray(value) ? JSON.stringify(value) : String(value);
}
function kind(value: string | number | boolean | Uri): string {
  if (isObject(value)) return "object";
  const rest = value;
  return `${typeof rest} ${rest} ${rest === value}`;
}
function unreachable(value: never, message = "unreachable"): string { return `${message}: ${value}`; }
function color(value: "red" | "blue"): string {
  switch (value) {
    case "red": return "r";
    case "blue": return "b";
    default: return unreachable(value);
  }
}
for (const value of ["red", "blue", "green"]) console.log(color(value as "red"));
for (const value of ["a", 1, true, null, { a: 1 }, [1, 2]]) console.log(text(value));
for (const value of ["a", 1, true, new Uri()]) console.log(kind(value));
