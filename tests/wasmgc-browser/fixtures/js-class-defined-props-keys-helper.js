// Own keys of class instances whose constructor defines properties (Object.defineProperty / defineProperties on
// `this`, with constant keys and every combination of writable, enumerable and configurable) among field writes before
// and after: keys, for…in, JSON, entries, spread, Object.assign, Reflect.ownKeys and getOwnPropertyNames, and on a
// subclass that writes fields of its own after super().
let made = 0;
export class Gadget {
  constructor(label) {
    Object.defineProperty(this, "serial", { value: ++made });
    this.label = label;
    Object.defineProperties(this, {
      wec: { writable: true, enumerable: true, configurable: true, value: "wec" },
      we: { writable: true, enumerable: true, value: "we" },
      wc: { writable: true, configurable: true, value: "wc" },
      w: { writable: true, value: "w" },
      ec: { enumerable: true, configurable: true, value: "ec" },
      e: { enumerable: true, value: "e" },
      c: { configurable: true, value: "c" },
      none: { value: "none" },
    });
    this.count = 2;
  }
}
export class Widget extends Gadget {
  constructor(label) { super(label); this.extra = "extra"; }
}
function describe(o) {
  const forIn = [];
  for (const k in o) forIn.push(k);
  return [
    `keys ${Object.keys(o).join(",")}`,
    `for-in ${forIn.join(",")}`,
    `json ${JSON.stringify(o)}`,
    `entries ${Object.entries(o).map(([k, v]) => `${k}=${v}`).join(",")}`,
    `spread ${Object.keys({ ...o }).join(",")}`,
    `assign ${JSON.stringify(Object.assign({}, o))}`,
    `ownKeys ${Reflect.ownKeys(o).join(",")}`,
    `names ${Object.getOwnPropertyNames(o).join(",")}`,
  ].join("\n");
}
export function run() {
  const g = new Gadget("g"), w = new Widget("w");
  return `gadget\n${describe(g)}\nwidget\n${describe(w)}\nserials ${g.serial} ${w.serial}`;
}
