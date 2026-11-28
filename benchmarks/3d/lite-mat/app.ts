// A Babylon Lite app that multiplies matrices through the library's public API: every frame, `n` calls of
// multiplyMat4 (each allocates its result through the library's allocator). The scene is one camera, so the frame
// is the products. Answers a checksum.
import { addToScene, createEngine, createFreeCamera, createMat4FromQuat, createSceneContext, createTranslationMat4, multiplyMat4, registerScene, renderFrame, vec3, type EngineContext, type Mat4 } from "@babylonjs/lite";

let engine: EngineContext | null = null;
let count = 0;
let a: Mat4 | null = null, b: Mat4 | null = null;

/** Builds the scene and the two operands (a translation and a rotation, so products stay bounded); each frame makes
 * `n` products. */
export async function setup(canvas: HTMLCanvasElement, n: number): Promise<void> {
  const e = await createEngine(canvas);
  engine = e;
  const scene = createSceneContext(e);
  addToScene(scene, createFreeCamera(vec3(0, 0, -10), vec3(0, 0, 0)));
  count = n;
  a = createTranslationMat4(0.001, 0.002, 0.003);
  b = createMat4FromQuat(0, 0.0998, 0, 0.995);
  await registerScene(scene);
}

/** One frame: `n` products of the two operands, each fed the previous result. */
export function frame(t: number): number {
  let m = a!;
  for (let i = 0; i < count; i++) m = multiplyMat4(i & 1 ? m : b!, i & 1 ? b! : m);
  renderFrame(engine!, 16);
  return Math.round(m[0]! * 1000) / 1000 + Math.round(m[12]! * 1000) / 1000 + (t > 0 ? 0 : 1);
}
