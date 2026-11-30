// Construction and configurable defined properties: a base defines one, a subclass constructor redefines it with a new
// value (and attributes), another subclass leaves it; a constructor reads the name through a method before its own
// definition; a second definition in one constructor replaces the first.
export class Tile {
  constructor() { Object.defineProperty(this, "face", { configurable: true, enumerable: true, value: "tile" }); this.n = 1; }
}
export class Glazed extends Tile {
  constructor() { super(); Object.defineProperty(this, "face", { value: "glazed", enumerable: false }); }
}
export class Plain extends Tile { constructor() { super(); this.m = 2; } }
export class Early {
  constructor() { this.seen = this.peek(); Object.defineProperty(this, "face", { configurable: true, value: "early" }); }
  peek() { return this.face === undefined ? "absent" : String(this.face); }
}
export class Twice {
  constructor() {
    Object.defineProperty(this, "face", { configurable: true, value: "first" });
    Object.defineProperty(this, "face", { configurable: true, value: "second" });
  }
}
const readFace = (o) => o.face;
export function run() {
  const list = [new Tile(), new Glazed(), new Plain(), new Early(), new Twice(), new Tile()];
  const out = [];
  let hits = 0;
  for (let r = 0; r < 2000; r++) for (const o of list) if (typeof readFace(o) === "string") hits++;
  out.push(`faces ${list.map(readFace).join(",")} hits ${hits}`);
  out.push(`early ${list[3].seen} keys ${list.map((o) => Object.keys(o).join("+")).join(" ")}`);
  out.push(`descriptor ${JSON.stringify(Object.getOwnPropertyDescriptor(list[1], "face"))}`);
  return out.join("\n");
}
