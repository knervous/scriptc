// Destructuring two members of a picked interface whose values arrive as a
// class instance with class-typed members, a record of class-typed members,
// or the interface's own record of points stored in several shapes.
interface Point3 {
  x: number;
  y: number;
  z: number;
}

interface Lens {
  readonly position: Point3;
  readonly target: Point3;
  zoom: number;
}

class Vec implements Point3 {
  x: number;
  y: number;
  z: number;
  constructor(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
  plus(other: Vec): Vec {
    return new Vec(this.x + other.x, this.y + other.y, this.z + other.z);
  }
}

class FixedLens implements Lens {
  readonly position = new Vec(0, 10, -4);
  readonly target = new Vec(0, 0, 0);
  zoom = 1;
}

let heard = "";
function hearFrom(lens: Pick<Lens, "position" | "target"> | null): void {
  if (!lens) {
    heard = "nowhere";
    return;
  }
  const { position, target } = lens;
  const dx = target.x - position.x, dy = target.y - position.y, dz = target.z - position.z;
  heard = `${position.x},${position.y},${position.z} -> ${Math.hypot(dx, dy, dz).toFixed(3)}`;
}

function head(on: boolean): { position: Vec; target: Vec } | null {
  if (!on) return null;
  const at = new Vec(1, 2, 3);
  return { position: at, target: at.plus(new Vec(0, 0, 5)) };
}

const marks: Point3[] = [new Vec(1, 1, 1), { x: 2, y: 2, z: 2 }];
const tagged: Point3 = { x: 4, y: 0, z: 3 };
const drawn: Lens = { position: marks[1]!, target: tagged, zoom: 2 };

const fixed = new FixedLens();
for (const on of [true, false]) {
  hearFrom(head(on) ?? fixed);
  console.log(heard);
}
hearFrom(drawn);
console.log(heard, drawn.zoom + fixed.zoom, marks.length);
hearFrom(null);
console.log(heard);
