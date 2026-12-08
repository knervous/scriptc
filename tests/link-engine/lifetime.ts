// What the engine and the program keep alive between them: callbacks that run, throw and capture the objects they are
// set on, then 10,000 rounds of create, attach, render, detach. Prints counts only, so every lane prints the same.
import { BoxGeometry, FogExp2, Group, LineCurve3, Mesh, MeshStandardMaterial, Scene, Triangle, Vector3, trackedWrappers } from "three";
import { WebGPURenderer } from "three/webgpu";

declare function probeLiveObjects(): number;
declare function probeFailedCallbacks(): number;
declare function probeLastError(): Uint8Array;
declare function probeCollect(): void;
declare function probeProcessBytes(): number;

/** What the program keeps: the scene and the renderer. */
const LEFT = 2;
const ROUNDS = 10000, FRAME = 100, WARM = 1000;
const scene = new Scene();
const renderer = new WebGPURenderer();
let hits = 0, frames = 0;

/** One frame: a collection, a turn of the event loop, and a render, which is where the wrappers that are gone release
 * their engine objects. */
async function turn(): Promise<void> {
  frames++;
  probeCollect();
  await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
  renderer.render(scene);
}
/** Frames until only `target` engine objects are left, and no more wrappers than that, or 600. (Node reports the two in
 * separate tasks.) The native cycle collector leaves a dead cycle that has
 * survived a pass for up to 256 turns; the engines' collectors need one or two. */
async function settle(target: number): Promise<number> {
  for (let i = 0; i < 600 && Math.max(probeLiveObjects(), trackedWrappers()) > target; i++) await turn();
  return probeLiveObjects();
}

function callbacks(): void {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  scene.add(mesh);
  mesh.position.x = 40;
  mesh.onBeforeRender = () => { hits++; mesh.position.x += 2; };
  console.log("render", renderer.render(scene), "hits", hits, "x", mesh.position.x);
  mesh.onBeforeRender = () => { throw new Error("from the closure"); };
  console.log("throw", renderer.render(scene), "failed", probeFailedCallbacks(), new TextDecoder().decode(probeLastError().slice()));
  scene.remove(mesh);
}

/** The closure captures the mesh it is set on. */
function meshCycle(): void {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  mesh.position.x = 1;
  mesh.onBeforeRender = () => { hits += mesh.position.x; };
  scene.add(mesh);
  renderer.render(scene);
  scene.remove(mesh);
}

/** A detached group whose child's closure captures the group: the engine's group still references the child. */
function groupCycle(): void {
  const group = new Group();
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  mesh.onBeforeRender = () => { hits += group.children.length; };
  group.add(mesh);
  scene.add(group);
  renderer.render(scene);
  scene.remove(group);
}

/** A vector that outlives its mesh: the engine's object, and so its place in the column, stays with it. */
function orphan(): Vector3 {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  mesh.position.x = 7;
  return mesh.position;
}
async function orphans(): Promise<void> {
  const position = orphan();
  const left = await settle(LEFT + 3);
  for (let i = 0; i < 10; i++) new Group().position.x = 1;
  console.log("orphan", position.x, left);
}

/** Values as arguments and answers. The engine's objects for them go back at once, with no collection: what is left is
 * the curve, the two it keeps, and the one that was lent to every call. */
function values(): number {
  const curve = new LineCurve3(new Vector3(0, 0, 0), new Vector3(1, 2, 3)), point = new Vector3(0, 0, 0);
  for (let i = 0; i < 1000; i++) {
    scene.localToWorld(point);
    curve.getPoint(0.5, point);
    curve.getPoint(0.25);
    curve.getPoints(4);
  }
  return probeLiveObjects();
}
/** A call that fails after it was lent values says why. Objects lent in an array are not lent again, so none is left. */
function refused(): string {
  try { new Triangle().setFromPointsAndIndices([new Vector3(0, 0, 0)], 0, 1, 2); } catch (error) { if (error instanceof Error) return error.message; }
  return "";
}

/** A value in the engine's memory. The engine is told once for each change. */
function memory(): string {
  const fog = new FogExp2(0x336699), color = fog.color;
  color.set(0xff0000);
  color.set(new FogExp2(0x00ff00).color);
  return fog.changes + " " + color.r + " " + color.g;
}

async function main(): Promise<void> {
  callbacks();
  console.log("after callbacks", await settle(LEFT));
  await orphans();
  console.log("after the orphan", await settle(LEFT));
  hits = 0;
  meshCycle();
  console.log("mesh cycle", hits, await settle(LEFT));
  groupCycle();
  console.log("group cycle", hits, await settle(LEFT));

  hits = 0;
  let most = 0, warm = 0;
  for (let round = 0; round < ROUNDS; round++) {
    if (round % 2 === 0) meshCycle(); else groupCycle();
    if (round % FRAME === FRAME - 1) {
      await turn();
      most = Math.max(most, probeLiveObjects());
    }
    if (round === WARM - 1) warm = probeProcessBytes();
  }
  const grown = probeProcessBytes() - warm;
  frames = 0;
  console.log("churn", hits, await settle(LEFT), "wrappers", trackedWrappers());
  console.log("values", values(), refused(), await settle(LEFT));
  console.log("memory", memory());
  // Not part of the output every lane shares: the most engine objects alive at a frame's end, the frames until the last
  // ones were gone, and the process's growth after the first rounds, in bytes.
  console.error("most " + most + " frames " + frames + " grown " + grown);
}
void main();
