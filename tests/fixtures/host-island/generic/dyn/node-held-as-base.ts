// A node list holds meshes as plain scene nodes; `in` finds the mesh again.
interface SceneNode { name: string; children: SceneNode[]; parent: SceneNode | null }
interface Mesh extends SceneNode { _gpu: number; material: string | null }
interface LightBase extends SceneNode { lightType: string }
class SceneNodeObject implements SceneNode {
  children: SceneNode[] = [];
  parent: SceneNode | null = null;
  constructor(public name: string) {}
}
class MeshObject extends SceneNodeObject implements Mesh {
  _gpu = 7;
  material: string | null = "red";
}
class LightObject extends SceneNodeObject implements LightBase {
  lightType = "sun";
}
const meshes: Mesh[] = [];
const lights: LightBase[] = [];
function add(entity: Mesh | LightBase | SceneNode): void {
  if ("_gpu" in entity && "material" in entity) {
    const mesh = entity;
    meshes.push(mesh);
  } else if ("lightType" in entity) {
    lights.push(entity as LightBase);
  }
  if ("children" in entity) {
    for (const child of entity.children) {
      child.parent = entity;
      add(child);
    }
  }
}
const root: SceneNode = new SceneNodeObject("root");
const mesh: Mesh = new MeshObject("m1");
mesh.children.push(new MeshObject("m2"));
root.children.push(mesh, new LightObject("l1"));
add(root);
add(new MeshObject("m3"));
console.log(meshes.map((m) => m.name + m._gpu + m.material).join(","), lights.map((l) => l.name + l.lightType).join(","));
