// A class's prototype given a new prototype by Reflect.setPrototypeOf: instances read names through it.
export class Spool { constructor() { this.len = 3; } }
export function run() {
  const s = new Spool(), via = { color: "red" };
  const ok = Reflect.setPrototypeOf(Spool.prototype, via);
  return `${ok} ${s.color} ${Object.getPrototypeOf(Spool.prototype) === via}`;
}
