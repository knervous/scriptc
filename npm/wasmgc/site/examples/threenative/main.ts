// The scene: ordinary three.js code. Both builds run this file unchanged, and both draw it with ThreeNative's engine
// (its C++ renderer compiled to WebAssembly, drawing through WebGPU):
//   JS    `three` is ThreeNative's browser facade, which calls the engine module from JavaScript.
//   WASM  scriptw compiles this file to WasmGC against classes generated from ThreeNative's catalog. Each call goes
//         from the compiled module straight into the engine module (wasm to wasm), through a small C shim.
// The page drives it: build() once, then update() and a draw every frame (js.ts and page.ts).
import {
  BoxGeometry,
  DirectionalLight,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  TorusKnotGeometry,
} from "three";

export const scene = new Scene();
export const camera = new PerspectiveCamera(42, 16 / 9, 0.1, 400);
camera.position.set(0, 30, 64);
camera.lookAt(0, -2, 0);

scene.add(new HemisphereLight(0xc4d8ff, 0x2a1a0c, 1.1));
const sun = new DirectionalLight(0xffffff, 2.6);
sun.position.set(24, 40, 18);
scene.add(sun);

/** The core the swarm circles. */
const core = new Mesh(
  new TorusKnotGeometry(5.2, 1.5, 180, 28),
  new MeshStandardMaterial({ color: 0xf0b04e, metalness: 0.7, roughness: 0.28, emissive: 0x2c1400 }),
);
scene.add(core);

interface Orbiter {
  mesh: Mesh;
  radius: number;
  speed: number;
  phase: number;
  lift: number;
  spin: number;
}

const orbiters: Orbiter[] = [];
const shapes = [new IcosahedronGeometry(0.5, 0), new BoxGeometry(0.62, 0.62, 0.62)];
const materials = [0x56c8ff, 0xff6f9c, 0x9cf06a, 0xffd166, 0xb38cff].map(
  (color) => new MeshStandardMaterial({ color, metalness: 0.25, roughness: 0.45 }),
);

/** A repeatable number in [0, 1) for each index, so both builds lay out the same swarm. */
function hash(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Adds `count` orbiters in twelve rings, alternate rings turning the other way. */
export function build(count: number): void {
  for (let i = 0; i < count; i++) {
    const mesh = new Mesh(shapes[i % shapes.length]!, materials[i % materials.length]!);
    const ring = i % 12;
    orbiters.push({
      mesh,
      radius: 10 + ring * 2.3 + hash(i) * 1.6,
      speed: (0.12 + hash(i + 7) * 0.3) * (ring % 2 === 0 ? 1 : -1),
      phase: hash(i + 13) * Math.PI * 2,
      lift: (hash(i + 29) - 0.5) * 7,
      spin: 0.4 + hash(i + 41) * 2.2,
    });
    scene.add(mesh);
  }
}

/** One frame of game logic: every orbiter moves and turns. `time` is in milliseconds. */
export function update(time: number): void {
  const t = time / 1000;
  core.rotation.set(Math.sin(t * 0.3) * 0.35, t * 0.45, 0);
  for (const o of orbiters) {
    const a = o.phase + t * o.speed;
    o.mesh.position.set(Math.cos(a) * o.radius, o.lift + Math.sin(a * 3 + o.phase) * 0.9, Math.sin(a) * o.radius);
    o.mesh.rotation.set(t * o.spin, t * o.spin * 0.7, 0);
  }
}

/** The canvas changed size. */
export function resize(width: number, height: number): void {
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
