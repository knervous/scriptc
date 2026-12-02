/** @jsxImportSource @scriptw/lui */
// Babylon Lite and LUI together: Lite draws a WebGPU field of thin-instanced cubes whose heights the code recomputes
// every frame; a LUI program runs the control panel over it (cube count, wave speed and height, colours, pause) and
// shows the scene's live numbers. The camera orbits: drag to turn, scroll to zoom.
import { addToScene, attachControl, createBox, createDefaultCamera, createEngine, createHemisphericLight,
  createSceneContext, createStandardMaterial, onBeforeRender, registerScene, setCameraLimits, setThinInstanceColors, setThinInstanceCount,
  setThinInstances, startEngine } from "@babylonjs/lite";
import { every, only, program, withCmds, type Attr, type Cmd, type Next, type Sub, type VElement } from "@scriptw/lui";
import { report } from "../shared/report.ts";

type Palette = "violet" | "ember" | "sea";
const SIDES: readonly number[] = [40, 80, 120];
const MAX = 120;
const PALETTES: readonly { id: Palette; label: string }[] = [
  { id: "violet", label: "Violet" }, { id: "ember", label: "Ember" }, { id: "sea", label: "Sea" },
];

/** The scene's controls and live numbers: what the panel changes and reads. */
interface Field {
  setSide(side: number): void;
  setSpeed(speed: number): void;
  setHeight(height: number): void;
  setPalette(palette: Palette): void;
  setPaused(paused: boolean): void;
  stats(): { fps: number; mathMs: number };
}

async function createField(canvas: HTMLCanvasElement): Promise<Field> {
  const engine = await createEngine(canvas);
  const scene = createSceneContext(engine);
  const box = createBox(engine, 0.82);
  box.material = createStandardMaterial();
  const matrices = new Float32Array(MAX * MAX * 16), colors = new Float32Array(MAX * MAX * 4);
  let side = SIDES[0]!, t = 0, speed = 1, height = 1, paused = false, palette: Palette = "violet";
  let frameMs = 16.7, mathMs = 0;
  // The math time shown is the fastest tenth of the last 600 frames (5 s at 120 Hz). The browser moves a lightly loaded
  // page between fast and slow CPU cores for seconds at a time, which swings every frame 3-4x for JavaScript and
  // WebAssembly alike; the fast frames are the ones that measure the code rather than the core it landed on.
  const recent = new Float64Array(600), sorted = new Float64Array(600);
  let filled = 0, next = 0;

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
  /** The per-frame math: every cube's height from two travelling waves, written into its matrix. */
  const wave = (): void => {
    const half = side / 2, scale = 40 / side;
    for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
      const o = (z * side + x) * 16;
      const dx = x - half, dz = z - half, r = Math.sqrt(dx * dx + dz * dz) * scale;
      const y = height * (Math.sin(r * 0.55 - t * 2.4) * 1.6 + Math.cos(x * scale * 0.3 + t) * Math.sin(z * scale * 0.3 - t * 0.7) * 0.9);
      matrices[o] = scale; matrices[o + 5] = scale; matrices[o + 10] = scale; matrices[o + 15] = 1;
      matrices[o + 12] = dx * scale; matrices[o + 13] = y; matrices[o + 14] = dz * scale;
    }
  };
  /** Hands the matrices to Lite, which uploads them to the GPU. */
  const upload = (): void => { setThinInstances(box, matrices.subarray(0, side * side * 16), side * side); };

  wave();
  upload();
  paint();
  addToScene(scene, box);
  addToScene(scene, createHemisphericLight([0.3, 1, 0.2], 1.05));
  // An orbit camera looking down across the field, held above the ground and out of the cubes.
  const camera = createDefaultCamera(scene);
  camera.alpha = -Math.PI / 2 + 0.7;
  camera.beta = 0.96;
  camera.radius = 64;
  // Limits through setCameraLimits, which clamps on every change: plain field writes only store the numbers, and the
  // wheel (which zooms by a share of the radius) could then drive the radius to Lite's 0.01 floor and stay there.
  setCameraLimits(camera, { lowerRadiusLimit: 18, upperRadiusLimit: 110, upperBetaLimit: 1.45 });
  attachControl(camera, canvas, scene);
  onBeforeRender(scene, (dt) => {
    frameMs = frameMs * 0.9 + dt * 0.1;
    if (paused) return;
    t += (dt / 1000) * speed;
    const start = performance.now();
    wave();
    const took = performance.now() - start;
    upload();
    recent[next] = took;
    next = (next + 1) % recent.length;
    if (filled < recent.length) filled++;
    if (next % 15 === 0 || filled < 30) {
      sorted.set(recent.subarray(0, filled));
      mathMs = sorted.subarray(0, filled).sort()[Math.floor(filled * 0.1)]!;
    }
    report("update", took);
  });
  await registerScene(scene);
  await startEngine(engine);
  return {
    setSide: (s) => { side = s; filled = 0; next = 0; setThinInstanceCount(box, s * s); paint(); wave(); upload(); },
    setSpeed: (s) => { speed = s; },
    setHeight: (value) => { height = value; if (paused) { wave(); upload(); } },
    setPalette: (p) => { palette = p; paint(); },
    setPaused: (p) => { paused = p; },
    stats: () => ({ fps: frameMs > 0 ? 1000 / frameMs : 0, mathMs }),
  };
}

// ── the panel (LUI) ────────────────────────────────────────────────────────────────────────────────────────────────
type Model = { side: number; speed: number; height: number; palette: Palette; paused: boolean; fps: number; mathMs: number };
type Msg =
  | { kind: "side"; side: number }
  | { kind: "speed"; speed: number }
  | { kind: "height"; height: number }
  | { kind: "palette"; palette: Palette }
  | { kind: "pause" }
  | { kind: "stats"; fps: number; mathMs: number };

function panel(field: Field, host: HTMLElement): void {
  /** A command that hands one change to the scene. */
  const tell = (change: (f: Field) => void): Cmd<Msg> => () => change(field);
  const update = (msg: Msg, m: Model): Next<Model, Msg> => {
    switch (msg.kind) {
      case "side": return withCmds({ ...m, side: msg.side }, [tell((f) => f.setSide(msg.side))]);
      case "speed": return withCmds({ ...m, speed: msg.speed }, [tell((f) => f.setSpeed(msg.speed))]);
      case "height": return withCmds({ ...m, height: msg.height }, [tell((f) => f.setHeight(msg.height))]);
      case "palette": return withCmds({ ...m, palette: msg.palette }, [tell((f) => f.setPalette(msg.palette))]);
      case "pause": return withCmds({ ...m, paused: !m.paused }, [tell((f) => f.setPaused(!m.paused))]);
      case "stats": return only({ ...m, fps: msg.fps, mathMs: msg.mathMs });
    }
  };
  const range = (attrs: readonly Attr[], value: number, onValue: (v: number) => void): VElement =>
    <input type="range" value={String(value)} attrs={attrs} onInput={(event: Event) => onValue(Number((event.target as HTMLInputElement).value))} />;
  const view = (m: Model, send: (msg: Msg) => void): VElement =>
    <div class="lite-panel">
      <div class="lite-head">
        <strong>Wave field</strong>
        <button class={m.paused ? "lite-play" : "lite-pause"} onClick={() => send({ kind: "pause" })}>{m.paused ? "Play" : "Pause"}</button>
      </div>
      <p class="lite-note">Babylon Lite draws the scene; this panel is a LUI program. Drag to orbit, scroll to zoom.</p>
      <div class="lite-label">Cubes</div>
      <div class="lite-seg">
        {SIDES.map((s) => <button key={s} data-id={`field-${s}`} class={m.side === s ? "on" : ""} onClick={() => send({ kind: "side", side: s })}>{(s * s).toLocaleString("en-US")}</button>)}
      </div>
      <label class="lite-label"><span>Wave speed</span><span class="lite-val">{`${m.speed.toFixed(1)}×`}</span></label>
      {range([{ name: "min", value: "0" }, { name: "max", value: "3" }, { name: "step", value: "0.1" }], m.speed, (v) => send({ kind: "speed", speed: v }))}
      <label class="lite-label"><span>Wave height</span><span class="lite-val">{`${m.height.toFixed(1)}×`}</span></label>
      {range([{ name: "min", value: "0" }, { name: "max", value: "2.5" }, { name: "step", value: "0.1" }], m.height, (v) => send({ kind: "height", height: v }))}
      <div class="lite-label">Colours</div>
      <div class="lite-seg">
        {PALETTES.map((p) => <button key={p.id} class={`swatch swatch-${p.id}${m.palette === p.id ? " on" : ""}`} onClick={() => send({ kind: "palette", palette: p.id })}>{p.label}</button>)}
      </div>
      <div class="lite-readout">
        <div><b>{m.fps.toFixed(0)}</b><span>fps</span></div>
        <div><b>{m.mathMs.toFixed(2)}</b><span>ms math / frame (fastest 10%)</span></div>
        <div><b>{(m.side * m.side).toLocaleString("en-US")}</b><span>cubes</span></div>
      </div>
    </div>;
  const subscriptions = (_m: Model): readonly Sub<Msg>[] => [every<Msg>(500, () => {
    const s = field.stats();
    return { kind: "stats", fps: s.fps, mathMs: s.mathMs };
  })];
  program<Model, Msg>({
    init: only({ side: SIDES[0]!, speed: 1, height: 1, palette: "violet", paused: false, fps: 0, mathMs: 0 }),
    update, view, subscriptions, name: "wave-panel",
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
