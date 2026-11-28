// The scene benchmark's Babylon Lite app with a hierarchy: N boxes in chains of 8, each box parented to the one before
// it, every transform animated each frame. A parented node's world matrix is its parent's world matrix times its own
// local matrix (`multiplyMat4IntoBuffer`), so 7 of every 8 boxes multiply a matrix per frame.
import { addToScene, createBox, createEngine, createFreeCamera, createSceneContext, registerScene, renderFrame, vec3, type EngineContext, type Mesh } from "@babylonjs/lite";

const CHAIN = 8;
let engine: EngineContext | null = null;
const meshes: Mesh[] = [];

/** Builds the scene on the canvas: `n` boxes, chain roots on a grid, each later box of a chain one step from its parent. */
export async function setup(canvas: HTMLCanvasElement, n: number): Promise<void> {
  const e = await createEngine(canvas);
  engine = e;
  const scene = createSceneContext(e);
  addToScene(scene, createFreeCamera(vec3(0, 0, -60), vec3(0, 0, 0)));
  const side = Math.ceil(Math.sqrt(n / CHAIN));
  for (let i = 0; i < n; i++) {
    const mesh = createBox(e, 1);
    const k = i % CHAIN;
    if (k === 0) {
      const root = Math.floor(i / CHAIN);
      mesh.position.set((root % side) * 4 - side * 2, Math.floor(root / side) * 4 - side * 2, 0);
    } else {
      mesh.parent = meshes[i - 1]!;
      mesh.position.set(0.6, 0.2, 0);
      mesh.scaling.set(0.9, 0.9, 0.9);
    }
    addToScene(scene, mesh);
    meshes.push(mesh);
  }
  await registerScene(scene);
}

/** One frame at time `t`: animates every mesh and renders. Answers a checksum. */
export function frame(t: number): number {
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i]!;
    mesh.rotation.x = t * 0.001 + i * 0.01;
    mesh.rotation.y = t * 0.002 + i * 0.01;
    if (i % CHAIN === 0) mesh.position.z = Math.sin(t * 0.001 + i) * 5;
  }
  renderFrame(engine!, 16);
  const last = meshes[meshes.length - 1]!;
  return meshes.length + Math.round(last.worldMatrix[12]! * 1000) / 1000;
}
