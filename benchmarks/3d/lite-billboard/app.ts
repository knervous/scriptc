// The scene benchmark's Babylon Lite billboard app: N camera-facing billboards (cutout blend, one draw) placed 4,000 km
// from the world origin, drawn with the engine's floating origin (large-world mode: f64 matrices, re-based on the
// camera), and a camera that orbits them every frame. Because the camera moves, every frame the library re-bases each
// billboard against the camera's position and uploads the whole instance buffer (uploadBillboardInstances): the
// CPU loop and upload that recipes/lite-billboard.intrinsics.json moves to the GPU. The billboards themselves do not
// change after setup.
import { addBillboardSpriteIndex, addBillboardSystemToScene, addToScene, billboardBlendCutout, createEngine, createFacingBillboardSystem, createFreeCamera, createGridSpriteAtlas, createSceneContext, createSolidTexture2D, registerScene, renderFrame, vec3, type EngineContext, type FreeCamera } from "@babylonjs/lite";

/** Where the billboards are: far enough out that an f32 position would be off by a quarter metre. */
const AT = 4_000_000;
let engine: EngineContext | null = null;
let camera: FreeCamera | null = null;
let count = 0;

export async function setup(canvas: HTMLCanvasElement, n: number): Promise<void> {
  const e = await createEngine(canvas, { useHighPrecisionMatrix: true, useFloatingOrigin: true });
  engine = e;
  const scene = createSceneContext(e);
  const cam = createFreeCamera(vec3(AT, 30, AT - 120), vec3(AT, 0, AT));
  camera = cam;
  addToScene(scene, cam);
  const atlas = createGridSpriteAtlas(createSolidTexture2D(e, 1, 1, 1, 1), { cellWidthPx: 1, cellHeightPx: 1 });
  const system = createFacingBillboardSystem(atlas, { capacity: n, blendMode: billboardBlendCutout });
  const side = Math.ceil(Math.sqrt(n));
  for (let i = 0; i < n; i++) {
    const x = (i % side) * 3 - side * 1.5, z = Math.floor(i / side) * 3 - side * 1.5;
    addBillboardSpriteIndex(system, { position: [AT + x + 0.37, ((i * 7) % 11) * 0.5, AT + z + 0.61], sizeWorld: [1.5, 1.5],
      color: [((i * 13) % 255) / 255, ((i * 29) % 255) / 255, ((i * 47) % 255) / 255, 1] });
  }
  count = n;
  addBillboardSystemToScene(scene, system);
  await registerScene(scene);
}

/** One frame at time `t`: moves the camera and renders. Answers a checksum. */
export function frame(t: number): number {
  const cam = camera!;
  const a = t * 0.0005;
  cam.position.set(AT + Math.sin(a) * 90, 30 + Math.sin(a * 0.7) * 5, AT + Math.cos(a) * 90);
  cam.target.set(AT + Math.sin(a + 0.5) * 10, 0, AT + Math.cos(a + 0.5) * 10);
  renderFrame(engine!, 16);
  const m = cam.worldMatrix;
  return count + Math.round((m[12]! - AT) * 1000) / 1000 + Math.round(m[14]! * 1000) / 1000000;
}
