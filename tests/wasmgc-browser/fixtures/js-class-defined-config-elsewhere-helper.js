// A name some constructor defines as a configurable, non-writable property is redefined and deleted elsewhere: on a
// plain object, on an instance of a class that only assigns it, on a frozen plain object; another name is left alone.
// Reads of the defining class's instances, hot, keep their own values throughout.
export class Lamp {
  constructor(w) {
    Object.defineProperties(this, {
      glow: { configurable: true, enumerable: true, value: { w: w } },
      base: { configurable: true, value: { w: w + 1 } },
    });
  }
}
export class Bulb { constructor(w) { this.glow = { w: w * 2 }; } }
const readGlow = (o) => o.glow, readBase = (o) => o.base;
function sum(list, rounds) { let s = 0; for (let r = 0; r < rounds; r++) for (const o of list) { s += readGlow(o).w; if (o instanceof Lamp) s += readBase(o).w; } return s; }
export function run() {
  const lamps = [new Lamp(1), new Lamp(2)], bulb = new Bulb(3), plain = { glow: { w: 10 }, base: { w: 20 } }, out = [];
  const list = [...lamps, bulb, plain];
  out.push(`start ${sum(list, 2000)}`);
  Object.defineProperty(plain, "glow", { value: { w: 11 }, configurable: true });
  out.push(`plain redefined ${sum(list, 2000)} ${readGlow(plain).w}`);
  Reflect.deleteProperty(plain, "glow");
  plain.glow = { w: 12 };
  out.push(`plain deleted ${sum(list, 2000)} ${readGlow(plain).w}`);
  Object.defineProperty(bulb, "glow", { value: { w: 13 } });
  out.push(`bulb redefined ${sum(list, 2000)} ${readGlow(bulb).w}`);
  const frozen = Object.freeze({ glow: { w: 14 } });
  out.push(`frozen ${sum([...list, frozen], 2000)} ${Object.isFrozen(frozen)}`);
  out.push(`lamps ${lamps.map((l) => `${readGlow(l).w}/${readBase(l).w}`).join(",")}`);
  return out.join("\n");
}
