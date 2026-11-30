// Hot reads of two configurable, non-writable defined properties at one site each, many thousands of times; midway one
// instance's first property is redefined with a new value, later another one's is deleted, and the loops go on.
export class Gauge {
  constructor(level) {
    Object.defineProperties(this, {
      dial: { configurable: true, enumerable: true, value: { at: level } },
      needle: { configurable: true, value: { at: level * 10 } },
    });
  }
}
export class Meter extends Gauge { constructor(level) { super(level); this.unit = "m"; } }
const readDial = (o) => o.dial, readNeedle = (o) => o.needle;
function spin(list, rounds) {
  let d = 0, n = 0;
  for (let r = 0; r < rounds; r++) for (const o of list) {
    const x = readDial(o); if (x !== undefined) d += x.at;
    const y = readNeedle(o); if (y !== undefined) n += y.at;
  }
  return `${d}/${n}`;
}
export function run() {
  const list = [new Gauge(1), new Meter(2), new Gauge(3), new Meter(4)], out = [];
  out.push(`warm ${spin(list, 4000)}`);
  Object.defineProperty(list[1], "dial", { value: { at: 20 } });
  out.push(`redefined ${spin(list, 4000)} ${list.map((o) => readDial(o).at).join(",")}`);
  delete list[2].needle;
  out.push(`deleted ${spin(list, 4000)} ${list.map((o) => String(readNeedle(o)?.at)).join(",")}`);
  list[2].needle = { at: 7 };
  out.push(`recreated ${spin(list, 4000)} ${list.map((o) => readNeedle(o).at).join(",")}`);
  return out.join("\n");
}
