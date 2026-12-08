// The cost of one call into the engine, of one store into its column, of one value argument, and of one callback.
import { Mesh, BoxGeometry, MeshStandardMaterial, Scene, Vector3, WebGPURenderer } from "three";
declare function probeNop(value: number): number;

const report = (name: string, calls: number, started: number, check: number): void => {
  console.log(name + ": " + (((Date.now() - started) * 1e6) / calls).toFixed(2) + " ns (" + calls + ", " + check + ")");
};
const scene = new Scene();
const material = new MeshStandardMaterial();
const mesh = new Mesh(new BoxGeometry(), material);
scene.add(mesh);
let hits = 0;
for (let pass = 0; pass < 3; pass++) {
  let at = Date.now(), value = 0;
  for (let i = 0; i < 50000000; i++) value = probeNop(value);
  report("empty call", 50000000, at, value);
  at = Date.now();
  for (let i = 0; i < 20000000; i++) material.roughness = i;
  report("property set", 20000000, at, material.roughness);
  at = Date.now();
  for (let i = 0; i < 20000000; i++) value += material.roughness;
  report("property get", 20000000, at, value);
  at = Date.now();
  mesh.position.x = 0;
  for (let i = 0; i < 50000000; i++) mesh.position.x += 1;
  report("position.x += 1", 50000000, at, mesh.position.x);
  mesh.position.x = 0;
  const point = new Vector3(1, 2, 3);
  at = Date.now();
  for (let i = 0; i < 5000000; i++) mesh.getWorldPosition(point);
  report("value argument", 5000000, at, point.x);
  mesh.onBeforeRender = () => { hits++; };
  const renderer = new WebGPURenderer();
  at = Date.now();
  for (let i = 0; i < 5000000; i++) renderer.render(scene);
  report("render with one callback", 5000000, at, hits);
}
