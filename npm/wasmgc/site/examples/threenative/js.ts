// The JS build's page code: the scene (main.ts) on ThreeNative's browser facade. `three` and `three/webgpu` resolve to
// the facade the `threenative` package ships (build.mjs), so three.js's WebGPURenderer here is the engine's renderer.
import { Color } from "three";
import { WebGPURenderer } from "three/webgpu";
import { build, camera, resize, scene, update } from "./main.ts";
import { CLEAR, heldTime, mountStage, orbiterCount, report } from "./controls.ts";

const canvas = document.createElement("canvas");
const { width, height } = mountStage(canvas);
const renderer = new WebGPURenderer({ canvas, antialias: true });
renderer.setSize(width, height, false);
renderer.setClearColor(new Color().setRGB(...CLEAR));
await renderer.init();
resize(width, height);
build(orbiterCount());

const held = heldTime();
function frame(time: number): void {
  const t0 = performance.now();
  update(held ?? time);
  const t1 = performance.now();
  renderer.render(scene, camera);
  report("update", t1 - t0);
  report("render", performance.now() - t1);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
