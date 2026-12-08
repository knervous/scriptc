// Ordinary three.js code: it runs unchanged against the published package under Node, and compiled against the wrappers.
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene } from "three";
import { Mesh as GpuMesh, Scene as GpuScene, WebGPURenderer } from "three/webgpu";
import { positionLocal, time } from "three/tsl";
import type { Object3D } from "three";

const scene = new Scene();
const crate = new Mesh(new BoxGeometry(1, 2, 3), new MeshStandardMaterial({ color: 0x3366cc, roughness: 0.5 }));
scene.add(crate);
crate.position.x += 1;
crate.position.y -= 0.25;

const second = new GpuMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xaa5500 }));
second.position.set(4, 5, 6);
crate.add(second);

function dump(object: Object3D, depth: number): void {
  const p = object.position;
  let line = "  ".repeat(depth) + object.type + " position=" + p.x + "," + p.y + "," + p.z + " children=" + object.children.length;
  if (object instanceof Mesh && object.geometry instanceof BoxGeometry && object.material instanceof MeshStandardMaterial) {
    const box = object.geometry.parameters;
    line += " box=" + box.width + "x" + box.height + "x" + box.depth;
    line += " color=" + object.material.color.getHex().toString(16) + " roughness=" + object.material.roughness;
  }
  console.log(line);
  for (const child of object.children) dump(child, depth + 1);
}
dump(scene, 0);
console.log("identity", crate instanceof GpuMesh, second instanceof Mesh, scene instanceof GpuScene);
