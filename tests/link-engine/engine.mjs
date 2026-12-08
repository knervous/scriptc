// The stub engine (engine.c) and the shim over it (scripts/bindings/shim.c) in JavaScript, as the globals the generated
// module and the programs declare, and a generated entry run on it under plain Node:
// `node --expose-gc --import tsx engine.mjs <bindings directory>`, with TSX_TSCONFIG_PATH naming its tsconfig.
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CAPACITY = 65536, NODES = new Set(["Scene", "Group", "Object3D", "Mesh"]);
const NUMBERS = {
  BoxGeometry: { "parameters.width": 1, "parameters.height": 1, "parameters.depth": 1 },
  MeshStandardMaterial: { roughness: 1, metalness: 0, "color.r": 1, "color.g": 1, "color.b": 1 },
  FogExp2: { "color.r": 1, "color.g": 1, "color.b": 1, density: 0.00025, changes: 0 },
  Triangle: { "a.x": 0, "a.y": 0, "a.z": 0, "b.x": 0, "b.y": 0, "b.z": 0, "c.x": 0, "c.y": 0, "c.z": 0 },
  LineCurve3: { "v1.x": 0, "v1.y": 0, "v1.z": 0, "v2.x": 0, "v2.y": 0, "v2.z": 0 },
};
const VALUES = { Vector3: 3, Color: 3, Matrix4: 16 };
const CLASSES = new Set([...NODES, "BufferGeometry", "BoxGeometry", "MeshStandardMaterial", "WebGPURenderer", "FogExp2", "Triangle", "LineCurve3", "HTMLCanvasElement", "CanvasRenderingContext2D", "CanvasTexture", "OffscreenCanvas", ...Object.keys(VALUES)]);
const column = new Float64Array(CAPACITY * 3);
const objects = [null], freeSlots = [], uses = new Uint32Array(CAPACITY);
const encoder = new TextEncoder(), decoder = new TextDecoder();
let live = 0, failures = 0, lastError = "", error = "", status = 0, result, names = [], args = [], frame = null, dispatch = null;

const resolve = (id) => {
  const o = objects[id % 4294967296];
  return o && o.id === id ? o : null;
};
const collect = (o) => {
  if (!o.live || o.held || o.references > 0) return;
  o.live = false;
  live--;
  for (const child of o.children) { child.parent = null; unreference(child); }
  if (o.props.geometry) unreference(o.props.geometry);
  if (o.canvas) unreference(o.canvas);
  if (o.props.material) unreference(o.props.material);
  objects[o.index] = null;
  freeSlots.push(o.index);
};
const unreference = (o) => { o.references--; collect(o); };
const detach = (o) => {
  if (!o.parent) return;
  o.parent.children.splice(o.parent.children.indexOf(o), 1);
  o.parent = null;
  unreference(o);
};
const assign = (o, slot, value) => {
  if (!value?.type || !(slot === "geometry" ? /Geometry$/ : /Material$/).test(value.type)) return false;
  value.references++;
  const old = o.props[slot];
  o.props[slot] = value;
  if (old) unreference(old);
  return true;
};
const visit = (o, scene) => {
  if (o.callback !== undefined && o.type === "Mesh") {
    const outer = frame;
    frame = { args: [null, scene, null, o.props.geometry, o.props.material, null], error: "" };
    if (dispatch(o.id, o.callback) !== 0) { failures++; lastError = frame.error; }
    frame = outer;
  }
  let sum = column[o.index * 3];
  for (const child of o.children) sum += visit(child, scene);
  return sum;
};
const ok = (value) => { result = value; return (status = 0); };
const fail = (code, message) => { error = message; return (status = code); };
/** Runs `call` on the object `id` names. */
const on = (id, call) => { const o = resolve(id); return o ? call(o) : fail(3, ""); };
const taken = (count) => args.splice(args.length - count, count);
const world = (o) => { const out = [0, 0, 0]; for (; o; o = o.parent) for (let k = 0; k < 3; k++) out[k] += column[o.index * 3 + k]; return out; };
const numbersOf = (o) => Object.keys(NUMBERS[o.type]).map((path) => o.props[path]);
const write = (o, numbers) => { Object.keys(NUMBERS[o.type]).slice(0, numbers.length).forEach((path, i) => { o.props[path] = numbers[i]; }); };
/** Writes `numbers` to the vector `target`, or to a new one, and answers it. */
const answer = (target, numbers) => { target ??= resolve(make("Vector3", [])); target.value = numbers; return target; };
const along = (o, t) => { const n = numbersOf(o); return [0, 1, 2].map((k) => (t === 1 ? n[3 + k] : (n[3 + k] - n[k]) * t + n[k])); };
const valueMethods = {
  getWorldPosition: (o, target) => answer(target, world(o)),
  localToWorld: (o, vector) => answer(vector, world(o).map((n, k) => n + vector.value[k])),
  lookAt(o, vector) { const at = world(o), n = vector.value.map((v, k) => v - at[k]); o.direction = n.map((v) => v / Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2])); },
  getWorldDirection: (o, target) => answer(target, o.direction),
  applyMatrix4(o, matrix) { for (let k = 0; k < 3; k++) column[o.index * 3 + k] += matrix.value[12 + k]; },
  updateMatrixWorld() {},
  getMidpoint(o, target) { const n = numbersOf(o); return answer(target, [0, 1, 2].map((k) => (n[k] + n[3 + k] + n[6 + k]) * (1 / 3))); },
  getArea(o) {
    const p = numbersOf(o), u = [0, 1, 2].map((k) => p[6 + k] - p[3 + k]), v = [0, 1, 2].map((k) => p[k] - p[3 + k]);
    return Math.sqrt((u[1] * v[2] - u[2] * v[1]) ** 2 + (u[2] * v[0] - u[0] * v[2]) ** 2 + (u[0] * v[1] - u[1] * v[0]) ** 2) * 0.5;
  },
  setFromPointsAndIndices(o, points, ...at) {
    if (at.some((i) => !points[i])) return fail(1, "no such point");
    write(o, at.flatMap((i) => points[i].value));
  },
  getPoint: (o, t, target) => answer(target, along(o, t)),
  getPoints: (o, divisions = 5) => Array.from({ length: divisions + 1 }, (_, i) => answer(undefined, along(o, i / divisions))),
  fromArray(o, numbers) { o.value = numbers; },
  toArray: (o) => o.value,
  getContext: (o) => objects.find((c) => c?.canvas === o) ?? Object.assign(resolve(make("CanvasRenderingContext2D", [])), { canvas: (o.references++, o) }),
  fillRect: (o, ...at) => o.canvas.paint.fillRect(...at),
  painted: (o, texture) => { if (texture.stale) drawTexture(texture); return texture.painted; },
};
/** A canvas that fills rectangles in an opaque "#rrggbb": the engine's own, and the page's where the bindings take that one. */
class Paint {
  colour = 0;
  #width = 300;
  #height = 150;
  #pixels = [];
  get width() { return this.#width; }
  set width(value) { this.#width = value; this.#pixels = []; }
  get height() { return this.#height; }
  set height(value) { this.#height = value; this.#pixels = []; }
  get pixels() { return Array.from({ length: this.#width * this.#height }, (_, i) => this.#pixels[i] ?? 0); }
  set fillStyle(value) { this.colour = parseInt(value.slice(1), 16); }
  getContext() { return this; }
  fillRect(x, y, width, height) { for (let j = y; j < y + height && j < this.#height; j++) for (let i = x; i < x + width && i < this.#width; i++) this.#pixels[j * this.#width + i] = this.colour; }
  drawImage(image) { this.#pixels = image.pixels; }
  getImageData() { return { width: this.#width, height: this.#height, data: Uint8ClampedArray.from(this.pixels.flatMap((p) => [p >> 16, p >> 8 & 255, p & 255, 255])) }; }
}
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);
// The engine's own canvas is copied at the next `painted`, which stands for a render. The page's comes as pixels.
const drawTexture = (o, data) => {
  o.stale = false;
  const canvas = o.props.geometry?.paint;
  if (canvas) Object.assign(o.props, { "image.width": canvas.width, "image.height": canvas.height });
  o.painted = canvas ? sum(canvas.pixels) : sum(Array.from(data, (byte, i) => byte * [65536, 256, 1, 0][i % 4]));
};
const methods = {
  add(o, child) { child.references++; detach(child); o.children.push(child); child.parent = o; },
  remove(o, child) { if (child.parent === o) detach(child); },
  render: (o, scene) => visit(scene, scene),
};
const put = (o, path, value) => {
  if (o.paint && (path === "width" || path === "height")) { o.paint[path] = value; return ok(); }
  if (o.type === "CanvasRenderingContext2D" && path === "fillStyle") { o.canvas.paint.fillStyle = value; return ok(); }
  if (o.type === "CanvasTexture" && path === "image.data") { drawTexture(o, value); return ok(); }
  if (o.type === "CanvasTexture" && path === "needsUpdate") { o.stale ||= value && o.props.geometry !== undefined; return ok(); }
  if (path === "geometry" || path === "material") return assign(o, path, value) ? ok() : fail(6, `cannot set ${path}`);
  if (!Object.hasOwn(o.props, path) || typeof o.props[path] !== typeof value || path === "type") return fail(6, `cannot set ${path}`);
  o.props[path] = value;
  return ok();
};

function make(type, given) {
  if (!CLASSES.has(type)) { fail(6, `no class ${type}`); return 0; }
  const index = freeSlots.pop() ?? objects.length;
  if (index >= CAPACITY) { fail(5, `out of objects for a ${type}`); return 0; }
  const o = { id: uses[index]++ * 4294967296 + index, index, type, live: true, held: true, references: 0, parent: null, children: [], callback: undefined,
    props: { type, name: "", ...NUMBERS[type] }, data: type === "BoxGeometry" ? new Uint8Array(4096).fill(1) : null };
  if (type === "BoxGeometry") Object.keys(NUMBERS.BoxGeometry).forEach((path, i) => { o.props[path] = given[i] ?? 1; });
  if (type === "MeshStandardMaterial") o.props.transparent = false;
  objects[index] = o;
  column.fill(0, index * 3, index * 3 + 3);
  live++;
  if (type === "Mesh" && !(assign(o, "geometry", given[0]) && assign(o, "material", given[1]))) {
    o.held = false;
    collect(o);
    fail(4, "Mesh takes a geometry and a material");
    return 0;
  }
  if (type === "HTMLCanvasElement" || type === "OffscreenCanvas") {
    o.paint = new Paint();
    given.forEach((size, i) => { o.paint[["width", "height"][i]] = size; });
    for (const path of ["width", "height"]) Object.defineProperty(o.props, path, { get: () => o.paint[path] });
  }
  if (type === "CanvasTexture") {
    const [image, width, height] = given;
    Object.assign(o.props, { image, "image.width": width, "image.height": height });
    if (image.paint) { image.references++; o.props.geometry = image; }
    drawTexture(o, image);
    o.stale = image.paint !== undefined;
  }
  if (VALUES[type]) o.value = new Array(VALUES[type]).fill(0);
  else if (type === "FogExp2" && given.length > 0) write(o, [...given[0].value, given[1] ?? 0.00025]);
  else if (type === "LineCurve3") {
    // A curve keeps the two vectors it is given, as three.js does.
    [o.props.geometry, o.props.material] = given;
    given.forEach((vector, i) => {
      vector.references++;
      "xyz".split("").forEach((c, k) => Object.defineProperty(o.props, `v${i + 1}.${c}`, { get: () => vector.value[k], set: (n) => { vector.value[k] = n; } }));
    });
  } else if (NUMBERS[type] && given[0]?.value) write(o, given.flatMap((v) => v.value));
  ok();
  return o.id;
}

Object.assign(globalThis, {
  bindNames(text) { names = decoder.decode(text).split("\0"); },
  bindPushNumber(value) { args.push(value); },
  bindPushBool(value) { args.push(value); },
  bindPushNull() { args.push(null); },
  bindPushUndefined() { args.push(undefined); },
  bindPushText(text) { args.push(decoder.decode(text)); },
  bindPushHandle(id) { args.push(resolve(id)); },
  bindPushNumbers(data) { args.push(Array.from(new Float64Array(data.slice().buffer))); },
  bindPushBytes(data) { args.push(data.slice()); },
  bindPushHandles(data) { args.push(Array.from(new Float64Array(data.slice().buffer), resolve)); },
  bindConstruct: (name, count) => make(names[name], taken(count)),
  bindRelease: (id) => on(id, (o) => { o.held = false; collect(o); error = ""; return ok(); }),
  bindIndex: (id) => resolve(id)?.index ?? 0,
  bindInvoke(id, name, count) {
    const given = taken(count), method = names[name];
    if (Object.hasOwn(valueMethods, method)) return on(id, (o) => { status = 0; const value = valueMethods[method](o, ...given); return status === 0 ? ok(value) : status; });
    return on(id, (o) => (method === "render" ? o.type === "WebGPURenderer" : NODES.has(o.type) && Object.hasOwn(methods, method))
      ? given[0] ? ok(methods[method](o, given[0])) : fail(4, `${method} takes an object`) : fail(6, `no method ${method}`));
  },
  bindGet: (id, name) => on(id, (o) => names[name] === "matrixWorld.elements" ? ok([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...world(o), 1]) : (Object.hasOwn(o.props, names[name]) ? ok(o.props[names[name]]) : fail(6, `no property ${names[name]}`))),
  bindSet(id, name) { const [value] = taken(1); return on(id, (o) => put(o, names[name], value)); },
  bindSetNumber: (id, name, value) => on(id, (o) => put(o, names[name], value)),
  bindResultKind: () => (result === null ? 0 : result === undefined ? 8 : 1),
  bindResultNumber: () => Number(result),
  bindResultHandle: () => result?.id ?? 0,
  bindResultNumbers: () => new Uint8Array(Float64Array.from(result).buffer),
  bindResultCount: () => result.length,
  bindResultItem: (at) => result[at].id,
  bindResultText: () => encoder.encode(result),
  bindStatus: () => status,
  bindError: () => encoder.encode(error),
  bindColumn: () => new Uint8Array(column.buffer),
  // A fog's colour in memory; a value object's numbers go by name here.
  bindMemory(id, memory) {
    const o = resolve(id), path = (k) => `color.${"rgb"[k]}`;
    if (memory !== 0) return new Uint8Array(0);
    if (!o.memory) {
      o.memory = Float64Array.from([0, 1, 2], (k) => o.props[path(k)]);
      for (const k of [0, 1, 2]) Object.defineProperty(o.props, path(k), { get: () => o.memory[k], set: (value) => { o.memory[k] = value; } });
    }
    return new Uint8Array(o.memory.buffer);
  },
  bindMemoryChanged(id) { resolve(id).props.changes++; },
  bindSetCallback: (id, name, callback) => on(id, (o) => { o.callback = callback; return ok(); }),
  bindArgumentHandle: (at) => frame.args[at]?.id ?? 0,
  bindArgumentNumber: (at) => Number(frame.args[at]),
  bindCallbackError(message) { frame.error = decoder.decode(message.slice(0, 255)); },
  probeLiveObjects: () => live,
  probeFailedCallbacks: () => failures,
  probeLastError: () => encoder.encode(lastError),
  probeNop: (value) => value + 1,
  probeCollect() { globalThis.gc?.(); },
  probeProcessBytes: () => process.memoryUsage().rss,
});

// The runtime first: the engine needs its dispatcher before the program's first render.
const bindings = pathToFileURL(`${process.argv[2]}/`);
if (!existsSync(new URL("globals.ts", bindings))) {
  globalThis.document = { createElement: () => new Paint() };
  globalThis.OffscreenCanvas = class extends Paint { constructor(width, height) { super(); Object.assign(this, { width, height }); } };
}
({ dispatchCallback: dispatch } = await import(new URL("runtime.ts", bindings).href));
await import(new URL("entry.ts", bindings).href);
