// Deleting a declared field of a JavaScript class instance by a constant name.
class Box { a = 1; b = 2; }
export function run(print) {
  const y = new Box();
  print(`${delete y["a"]} ${"a" in y} ${Object.keys(y).join(",")}`);
  const z = new Box();
  print(`${delete z.b} ${"b" in z} ${Object.keys(z).join(",")}`);
}
