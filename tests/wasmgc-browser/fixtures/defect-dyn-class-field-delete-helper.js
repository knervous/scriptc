// Deleting a declared field of a JavaScript class instance through Reflect.
class Box { a = 1; b = 2; }
export function run(print) {
  const x = new Box();
  print(`${Reflect.deleteProperty(x, "b")} ${"b" in x} ${Object.keys(x).join(",")}`);
}
