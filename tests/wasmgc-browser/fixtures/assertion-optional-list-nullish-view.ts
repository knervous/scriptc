// An optional list of scene nodes asserted to an optional list of a
// structural view whose members are objects with methods, defaulted with
// `??`: the declaration takes the view's list. Without a list the default
// answers; with one, the view's elements are the nodes themselves (the
// class is an arm of the view), so the view's method calls move the nodes.
// The checked re-tag threw on a present list: the view's method records were
// not the nodes' class layout.
interface Settable3 {
  set(x: number, y: number, z: number): void;
}

interface Posable {
  readonly position: Settable3;
  readonly scaling: Settable3;
}

class Observed3 {
  x = 0;
  y = 0;
  z = 0;
  writes = 0;
  set(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.writes++;
  }
}

interface Item {
  readonly name: string;
  readonly position: Observed3;
  readonly scaling: Observed3;
}

class SceneItem implements Item {
  readonly name: string;
  readonly position = new Observed3();
  readonly scaling = new Observed3();
  constructor(name: string) {
    this.name = name;
  }
}

function step(nodes: readonly (Item | undefined)[] | undefined, t: number): number {
  const targets: readonly (Posable | undefined)[] = (nodes as readonly (Posable | undefined)[] | undefined) ?? [];
  let moved = 0;
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i];
    if (!target) continue;
    target.position.set(i, t, -i);
    target.scaling.set(t, t, t);
    moved++;
  }
  return moved;
}

const item = new SceneItem("a");
item.position.set(1, 2, 3);
console.log(step(undefined, 3), step(undefined, 4));
console.log(item.name, item.position.x, item.position.y, item.position.z, item.position.writes, item.scaling.writes);
const other = new SceneItem("b");
console.log(step([item, undefined, other], 5), step([], 6));
console.log(item.position.x, item.position.y, item.position.z, item.position.writes, item.scaling.x, item.scaling.writes);
console.log(other.name, other.position.x, other.position.y, other.position.z, other.position.writes, other.scaling.z);
