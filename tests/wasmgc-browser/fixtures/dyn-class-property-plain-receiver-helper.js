// One property name that a class declares (field, static, accessor) read from every kind of receiver.
export class Holder {
  locked = "field";
  static locked = "static";
  get flag() { return "getter"; }
}
export class Plain {}
export function read(o) { return o.locked; }
export function flag(o) { return o.flag; }
export function run() {
  const h = new Holder();
  const p = new Plain();
  p.locked = "expando";
  const withGetter = { get locked() { return "literal getter"; } };
  const rows = [h, { locked: "plain" }, {}, p, withGetter, [1], () => 1];
  return `${read(Holder)} ${read(Plain)} ` + rows.map(read).map((x) => `${x}`).join(",") + " | " + [h, { flag: "own" }, {}].map(flag).map((x) => `${x}`).join(",");
}
