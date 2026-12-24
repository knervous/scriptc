// A list of class instances asserted to a list of a structural type keeps the instances: their methods run on them.
interface T { position: { set(x: number, y: number, z: number): void }; scaling: { set(x: number, y: number, z: number): void } }
class V { x = 0; y = 0; z = 0; set(x: number, y: number, z: number): void { this.x = x; this.y = y; this.z = z; } }
class Node1 { position = new V(); scaling = new V(); name = 'n'; }
function go(nodeMap: (Node1 | undefined)[] | undefined): number {
  const targets: readonly (T | undefined)[] = (nodeMap as readonly (T | undefined)[] | undefined) ?? [];
  let n = 0; for (const t of targets) { if (t) { t.position.set(1, 2, 3); n++; } } return n;
}
const a = new Node1(); console.log(go([a, undefined]), a.position.z, go(undefined));
