// The scene benchmark's Babylon Lite app shaped like a game frame: N boxes on a wide grid, a camera that moves and turns
// every frame (so view matrices and frustum culling change each frame), about one box in ten animated with a mix of
// position, rotation and scaling writes, and one box in five parented to the box before it.
import { addToScene, createBox, createEngine, createFreeCamera, createSceneContext, registerScene, renderFrame, vec3, type EngineContext, type FreeCamera, type Mesh } from "@babylonjs/lite";

let engine: EngineContext | null = null;
let camera: FreeCamera | null = null;
const meshes: Mesh[] = [];
const animated: Mesh[] = [];

/** Builds the scene on the canvas: `n` boxes on a grid, every fifth parented to the one before it. */
export async function setup(canvas: HTMLCanvasElement, n: number): Promise<void> {
  const e = await createEngine(canvas);
  engine = e;
  const scene = createSceneContext(e);
  const cam = createFreeCamera(vec3(0, 20, -80), vec3(0, 0, 0));
  camera = cam;
  addToScene(scene, cam);
  const side = Math.ceil(Math.sqrt(n));
  for (let i = 0; i < n; i++) {
    const mesh = createBox(e, 1);
    if (i % 5 === 4) {
      mesh.parent = meshes[i - 1]!;
      mesh.position.set(0, 1.5, 0);
      mesh.scaling.set(0.5, 0.5, 0.5);
    } else {
      mesh.position.set((i % side) * 3 - side * 1.5, 0, Math.floor(i / side) * 3 - side * 1.5);
    }
    addToScene(scene, mesh);
    meshes.push(mesh);
    if (i % 10 === 3) animated.push(mesh);
  }
  await registerScene(scene);
}

/** One frame at time `t`: moves the camera, animates one box in ten and renders. Answers a checksum. */
export function frame(t: number): number {
  const cam = camera!;
  const a = t * 0.0005;
  cam.position.set(Math.sin(a) * 60, 20 + Math.sin(a * 0.7) * 5, Math.cos(a) * 60 - 20);
  cam.target.set(Math.sin(a + 0.5) * 10, 0, Math.cos(a + 0.5) * 10);
  for (let i = 0; i < animated.length; i++) {
    const mesh = animated[i]!;
    const p = t * 0.001 + i * 0.1;
    switch (i % 3) {
      case 0:
        mesh.position.y = Math.sin(p) * 2;
        break;
      case 1:
        mesh.rotation.y = p;
        mesh.rotation.x = p * 0.5;
        break;
      default: {
        const s = 1 + Math.sin(p) * 0.25;
        mesh.scaling.set(s, s, s);
        mesh.position.y = Math.cos(p);
        break;
      }
    }
  }
  renderFrame(engine!, 16);
  const last = meshes[meshes.length - 1]!;
  const moved = animated[animated.length - 1]!;
  return meshes.length + Math.round(last.worldMatrix[13]! * 1000) / 1000 + Math.round(moved.worldMatrix[5]! * 1000) / 1000;
}
