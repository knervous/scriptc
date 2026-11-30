// The `lite-tree` scene, lit, for the pixel check only (the timing scene's boxes have no material or light, so they
// draw nothing): the same chains of 8 boxes and animation, with one standard material on every box and a hemispheric
// light.
import { addToScene, createBox, createEngine, createFreeCamera, createHemisphericLight, createSceneContext, createStandardMaterial, registerScene, renderFrame, vec3, type EngineContext, type Mesh } from "@babylonjs/lite";

const CHAIN = 8;
let engine: EngineContext | null = null;
const meshes: Mesh[] = [];

/** Builds the scene on the canvas: `n` boxes, chain roots on a grid, each later box of a chain one step from its parent. */
export async function setup(canvas: HTMLCanvasElement, n: number): Promise<void> {
  const e = await createEngine(canvas);
  engine = e;
  const scene = createSceneContext(e);
  addToScene(scene, createHemisphericLight([0.3, 1, -0.4], 1));
  const material = createStandardMaterial();
  material.diffuseColor = [0.85, 0.55, 0.25];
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
    mesh.material = material;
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
