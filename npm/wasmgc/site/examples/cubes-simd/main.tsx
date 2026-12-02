/** @jsxImportSource @scriptw/lui */
// A field of spinning cubes whose every matrix is recomposed each frame with batched 4x4 products: a cube is its row's
// wave (height and tilt) times its column's place and size, times a spin its row shares, all on a board that rocks
// gently. Three products per cube, 120,000 a frame at 40,000 cubes, in three kinds of batch (scriptw/math3d's
// mat4MulBatchFast and mat4MulBatchRightFast): the shared matrix is loaded once per batch, and the WebAssembly build
// computes each column in four f32 SIMD lanes, where the JavaScript build runs the same code's scalar body. Babylon Lite
// draws the cubes as thin instances; a LUI program runs the panel over the scene.
import { addToScene, attachControl, createBox, createDefaultCamera, createEngine, createHemisphericLight,
  createSceneContext, createStandardMaterial, onBeforeRender, registerScene, setCameraLimits, setThinInstanceColors, setThinInstanceCount,
  setThinInstances, startEngine } from "@babylonjs/lite";
import { every, only, program, withCmds, type Attr, type Cmd, type Next, type Sub, type VElement } from "@scriptw/lui";
// An app imports these as "scriptw/math3d"; the site builds from the repository, so it reads the library's own file.
import { mat4MulBatchFast, mat4MulBatchRightFast } from "../../../../../packages/intrinsics/math3d.ts";
import { report } from "../shared/report.ts";

type Palette = "violet" | "ember" | "sea";
const SIDES: readonly number[] = [60, 120, 200];
const MAX = 200;
const SPINS = 4;
const PRODUCTS_PER_CUBE = 3;
const PALETTES: readonly { id: Palette; label: string }[] = [
  { id: "violet", label: "Violet" }, { id: "ember", label: "Ember" }, { id: "sea", label: "Sea" },
];

/** The scene's controls and live numbers. */
interface Field {
  setSide(side: number): void;
  setSpeed(speed: number): void;
  setPalette(palette: Palette): void;
  setPaused(paused: boolean): void;
  stats(): { fps: number; mathMs: number; products: number };
}

/** m[o..o+16) = translate(tx, ty, tz) · rotateX(angle): a row of the field, lifted and tilted about its own axis. */
function rowMatrix(m: Float32Array, o: number, tx: number, ty: number, tz: number, angle: number): void {
  const c = Math.cos(angle), s = Math.sin(angle);
  m[o] = 1; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
  m[o + 4] = 0; m[o + 5] = c; m[o + 6] = s; m[o + 7] = 0;
  m[o + 8] = 0; m[o + 9] = -s; m[o + 10] = c; m[o + 11] = 0;
  m[o + 12] = tx; m[o + 13] = ty; m[o + 14] = tz; m[o + 15] = 1;
}

/** m[o..o+16) = translate(tx, ty, 0) · scale(k): a column's place in its row and its cubes' size. */
function columnMatrix(m: Float32Array, o: number, tx: number, ty: number, k: number): void {
  m[o] = k; m[o + 1] = 0; m[o + 2] = 0; m[o + 3] = 0;
  m[o + 4] = 0; m[o + 5] = k; m[o + 6] = 0; m[o + 7] = 0;
  m[o + 8] = 0; m[o + 9] = 0; m[o + 10] = k; m[o + 11] = 0;
  m[o + 12] = tx; m[o + 13] = ty; m[o + 14] = 0; m[o + 15] = 1;
}

/** m[o..o+16) = rotateY(yaw) · rotateX(pitch): a cube's spin about a tilted axis. */
function spinMatrix(m: Float32Array, o: number, yaw: number, pitch: number): void {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  m[o] = cy; m[o + 1] = 0; m[o + 2] = -sy; m[o + 3] = 0;
  m[o + 4] = sy * sp; m[o + 5] = cp; m[o + 6] = cy * sp; m[o + 7] = 0;
  m[o + 8] = sy * cp; m[o + 9] = -sp; m[o + 10] = cy * cp; m[o + 11] = 0;
  m[o + 12] = 0; m[o + 13] = 0; m[o + 14] = 0; m[o + 15] = 1;
}

/** m[o..o+16) = rotateX(pitch) · rotateZ(roll): the board's rock. */
function boardMatrix(m: Float32Array, o: number, pitch: number, roll: number): void {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  m[o] = cr; m[o + 1] = cp * sr; m[o + 2] = sp * sr; m[o + 3] = 0;
  m[o + 4] = -sr; m[o + 5] = cp * cr; m[o + 6] = sp * cr; m[o + 7] = 0;
  m[o + 8] = 0; m[o + 9] = -sp; m[o + 10] = cp; m[o + 11] = 0;
  m[o + 12] = 0; m[o + 13] = 0; m[o + 14] = 0; m[o + 15] = 1;
}

async function createField(canvas: HTMLCanvasElement): Promise<Field> {
  const engine = await createEngine(canvas);
  const scene = createSceneContext(engine);
  const box = createBox(engine, 1);
  box.material = createStandardMaterial();
  const world = new Float32Array(MAX * MAX * 16), colors = new Float32Array(MAX * MAX * 4);
  const rows = new Float32Array(MAX * 16), columns = new Float32Array(MAX * 16);
  const spins = new Float32Array(SPINS * 16), board = new Float32Array(16);
  let side = SIDES[0]!, t = 0, speed = 1, paused = false, palette: Palette = "violet";
  let frameMs = 16.7, mathMs = 0;

  const paint = (): void => {
    for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
      const o = (z * side + x) * 4, u = x / side, v = z / side, w = 0.5 + 0.5 * Math.sin((x + z) * 0.08);
      if (palette === "violet") { colors[o] = 0.35 + 0.55 * u; colors[o + 1] = 0.25 + 0.2 * w; colors[o + 2] = 0.6 + 0.4 * v; }
      else if (palette === "ember") { colors[o] = 0.75 + 0.25 * u; colors[o + 1] = 0.25 + 0.45 * w; colors[o + 2] = 0.12 + 0.2 * v; }
      else { colors[o] = 0.1 + 0.2 * u; colors[o + 1] = 0.45 + 0.4 * w; colors[o + 2] = 0.55 + 0.4 * v; }
      colors[o + 3] = 1;
    }
    setThinInstanceColors(box, colors.subarray(0, side * side * 4));
  };

  /** The per-frame math: rows, columns, spins and the board (a few hundred small matrices), then every cube's matrix
   * as three batches of products. */
  const compose = (): void => {
    const spacing = 40 / side, half = (side - 1) / 2, n = side * side;
    for (let z = 0; z < side; z++) {
      const phase = (z - half) * spacing * 0.32 - t * 2.1;
      rowMatrix(rows, z * 16, 0, Math.sin(phase) * 1.7, (z - half) * spacing, Math.cos(phase) * 0.45);
    }
    for (let x = 0; x < side; x++) columnMatrix(columns, x * 16, (x - half) * spacing, Math.cos((x - half) * spacing * 0.27 + t * 1.3) * 0.9, spacing * 0.72);
    for (let k = 0; k < SPINS; k++) spinMatrix(spins, k * 16, t * 1.6 + k * (Math.PI / 2), 0.45);
    boardMatrix(board, 0, Math.sin(t * 0.6) * 0.07, Math.cos(t * 0.45) * 0.05);
    // Each row: its cubes are the row's matrix times each column's, then times the spin the row shares.
    for (let z = 0; z < side; z++) {
      mat4MulBatchFast(world, z * side * 16, rows, z * 16, columns, 0, side);
      mat4MulBatchRightFast(world, z * side * 16, world, z * side * 16, spins, (z % SPINS) * 16, side);
    }
    // The whole field on the board.
    mat4MulBatchFast(world, 0, board, 0, world, 0, n);
  };
  /** Hands the matrices to Lite, which uploads them to the GPU. */
  const upload = (): void => { setThinInstances(box, world.subarray(0, side * side * 16), side * side); };

  compose();
  upload();
  paint();
  addToScene(scene, box);
  addToScene(scene, createHemisphericLight([0.3, 1, 0.2], 1.05));
  const camera = createDefaultCamera(scene);
  camera.alpha = -Math.PI / 2 + 0.7;
  camera.beta = 0.96;
  camera.radius = 64;
  // Limits through setCameraLimits, which clamps on every change: plain field writes only store the numbers, and the
  // wheel (which zooms by a share of the radius) could then drive the radius to Lite's 0.01 floor and stay there.
  setCameraLimits(camera, { lowerRadiusLimit: 18, upperRadiusLimit: 110, upperBetaLimit: 1.45 });
  attachControl(camera, canvas, scene);

  // The time shown is the fastest tenth of the last 600 frames: the browser moves a lightly loaded page between fast
  // and slow CPU cores for seconds at a time, which swings every frame 3-4x for JavaScript and WebAssembly alike.
  const recent = new Float64Array(600), sorted = new Float64Array(600);
  let filled = 0, next = 0;
  onBeforeRender(scene, (dt) => {
    frameMs = frameMs * 0.9 + dt * 0.1;
    if (paused) return;
    t += (dt / 1000) * speed;
    const start = performance.now();
    compose();
    const took = performance.now() - start;
    upload();
    report("update", took);
    recent[next] = took;
    next = (next + 1) % recent.length;
    if (filled < recent.length) filled++;
    if (next % 15 === 0 || filled < 30) {
      sorted.set(recent.subarray(0, filled));
      mathMs = sorted.subarray(0, filled).sort()[Math.floor(filled * 0.1)]!;
    }
  });
  await registerScene(scene);
  await startEngine(engine);
  return {
    setSide: (s) => { side = s; filled = 0; next = 0; setThinInstanceCount(box, s * s); paint(); compose(); upload(); },
    setSpeed: (s) => { speed = s; },
    setPalette: (p) => { palette = p; paint(); },
    setPaused: (p) => { paused = p; },
    stats: () => ({ fps: frameMs > 0 ? 1000 / frameMs : 0, mathMs, products: side * side * PRODUCTS_PER_CUBE }),
  };
}

// ── the panel (LUI) ────────────────────────────────────────────────────────────────────────────────────────────────
type Model = { side: number; speed: number; palette: Palette; paused: boolean; fps: number; mathMs: number; products: number };
type Msg =
  | { kind: "side"; side: number }
  | { kind: "speed"; speed: number }
  | { kind: "palette"; palette: Palette }
  | { kind: "pause" }
  | { kind: "stats"; fps: number; mathMs: number; products: number };

function panel(field: Field, host: HTMLElement): void {
  const tell = (change: (f: Field) => void): Cmd<Msg> => () => change(field);
  const update = (msg: Msg, m: Model): Next<Model, Msg> => {
    switch (msg.kind) {
      case "side": return withCmds({ ...m, side: msg.side }, [tell((f) => f.setSide(msg.side))]);
      case "speed": return withCmds({ ...m, speed: msg.speed }, [tell((f) => f.setSpeed(msg.speed))]);
      case "palette": return withCmds({ ...m, palette: msg.palette }, [tell((f) => f.setPalette(msg.palette))]);
      case "pause": return withCmds({ ...m, paused: !m.paused }, [tell((f) => f.setPaused(!m.paused))]);
      case "stats": return only({ ...m, fps: msg.fps, mathMs: msg.mathMs, products: msg.products });
    }
  };
  const range = (attrs: readonly Attr[], value: number, onValue: (v: number) => void): VElement =>
    <input type="range" value={String(value)} attrs={attrs} onInput={(event: Event) => onValue(Number((event.target as HTMLInputElement).value))} />;
  const view = (m: Model, send: (msg: Msg) => void): VElement =>
    <div class="lite-panel">
      <div class="lite-head">
        <strong>Cube field</strong>
        <button class={m.paused ? "lite-play" : "lite-pause"} onClick={() => send({ kind: "pause" })}>{m.paused ? "Play" : "Pause"}</button>
      </div>
      <p class="lite-note">Every cube's matrix is recomposed each frame from its row, its column, a spin and the board: three batched 4×4 products per cube. Drag to orbit, scroll to zoom.</p>
      <div class="lite-label">Cubes</div>
      <div class="lite-seg">
        {SIDES.map((s) => <button key={s} data-id={`field-${s}`} class={m.side === s ? "on" : ""} onClick={() => send({ kind: "side", side: s })}>{(s * s).toLocaleString("en-US")}</button>)}
      </div>
      <label class="lite-label"><span>Speed</span><span class="lite-val">{`${m.speed.toFixed(1)}×`}</span></label>
      {range([{ name: "min", value: "0" }, { name: "max", value: "3" }, { name: "step", value: "0.1" }], m.speed, (v) => send({ kind: "speed", speed: v }))}
      <div class="lite-label">Colours</div>
      <div class="lite-seg">
        {PALETTES.map((p) => <button key={p.id} class={`swatch swatch-${p.id}${m.palette === p.id ? " on" : ""}`} onClick={() => send({ kind: "palette", palette: p.id })}>{p.label}</button>)}
      </div>
      <div class="lite-readout">
        <div><b>{m.fps.toFixed(0)}</b><span>fps</span></div>
        <div><b>{m.mathMs.toFixed(2)}</b><span>ms matrices / frame (fastest 10%)</span></div>
        <div><b>{m.products.toLocaleString("en-US")}</b><span>4×4 products / frame</span></div>
      </div>
    </div>;
  const subscriptions = (_m: Model): readonly Sub<Msg>[] => [every<Msg>(500, () => {
    const s = field.stats();
    return { kind: "stats", fps: s.fps, mathMs: s.mathMs, products: s.products };
  })];
  program<Model, Msg>({
    init: only({ side: SIDES[0]!, speed: 1, palette: "violet", paused: false, fps: 0, mathMs: 0, products: 0 }),
    update, view, subscriptions, name: "cube-field-panel",
  }, host);
}

async function main(): Promise<void> {
  const root = document.getElementById("app")!;
  const stage = document.createElement("div");
  stage.className = "lite-stage";
  const canvas = document.createElement("canvas");
  canvas.className = "scene";
  const host = document.createElement("div");
  host.className = "lite-overlay";
  stage.append(canvas, host);
  root.appendChild(stage);
  const dpr = Math.min(2, devicePixelRatio);
  canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
  canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
  const field = await createField(canvas);
  panel(field, host);
}

main().catch((e) => console.error(e));
