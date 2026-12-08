// A class instance read through a structural type (`const mesh = object as { material?: string }`) stays the instance:
// members only a subclass has are read and written.
class O { name = "o"; children: O[] = []; traverse(f: (o: O) => void): void { f(this); for (const c of this.children) c.traverse(f); } }
class Mesh extends O { material: string | undefined = "m"; }
class Skinned extends Mesh { isSkinnedMesh = true; }
const root = new O(); root.children.push(new Mesh(), new Skinned());
root.traverse((object) => { const mesh = object as { isSkinnedMesh?: boolean; material?: string }; if (mesh.isSkinnedMesh === true) mesh.material = "new"; });
console.log(root.children.map((c) => c instanceof Mesh ? c.material : "?").join());
root.traverse((object) => { if ((object as { isSkinnedMesh?: boolean }).isSkinnedMesh === true) (object as { material?: string }).material = "two"; });
console.log(root.children.map((c) => c instanceof Mesh ? c.material : "?").join());
