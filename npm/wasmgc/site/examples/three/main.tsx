/** @jsxImportSource @scriptw/lui */
// An accretion disk in three.js's WebGPU renderer: tens of thousands of faceted metal shards orbit a glowing core, lit
// by it and by an environment map the code builds from a few bright panels (no image files). Every shard's matrix is
// recomposed each frame from its ring's orbit (inner rings run faster, as in a real disk, and the disk warps in slow
// waves), its own place, shape and size, and a tumble its ring shares: two batched 4×4 products per shard
// (scriptw/math3d), which the WebAssembly build runs in four f32 SIMD lanes and the JavaScript build as the same code's
// scalar loop. three.js is compiled into the module from npm; a LUI program runs the panel.
import { ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture,
  DynamicDrawUsage, FogExp2, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PMREMGenerator, PerspectiveCamera, PointLight, Points, PointsMaterial, RGBAFormat, Scene,
  SphereGeometry, Sprite, SpriteMaterial, WebGPURenderer } from "three/webgpu";
import { every, only, program, withCmds, type Attr, type Cmd, type Next, type Sub, type VElement } from "@scriptw/lui";
// An app imports these as "scriptw/math3d"; the site builds from the repository, so it reads the library's own file.
import { mat4MulBatchFast, mat4MulBatchRightFast } from "../../../../../packages/intrinsics/math3d.ts";
import { report } from "../shared/report.ts";

type Palette = "ember" | "ice" | "aurora";
const COUNTS: readonly number[] = [20000, 50000, 100000];
const MAX = 100000;
const RINGS = 240;
const SPINS = 6;
const INNER = 4.2;
const OUTER = 27;
const PRODUCTS_PER_SHARD = 2;
const PALETTES: readonly { id: Palette; label: string }[] = [
  { id: "ember", label: "Ember" }, { id: "ice", label: "Ice" }, { id: "aurora", label: "Aurora" },
];
/** Per palette: the core's colour, the shards' colour at the inner edge and at the outer edge. */
const TONES: Record<Palette, { core: number[]; inner: number[]; outer: number[] }> = {
  ember: { core: [1, 0.62, 0.3], inner: [1, 0.8, 0.5], outer: [0.42, 0.17, 0.4] },
  ice: { core: [0.62, 0.82, 1], inner: [0.86, 0.95, 1], outer: [0.2, 0.27, 0.66] },
  aurora: { core: [0.55, 1, 0.78], inner: [0.62, 1, 0.82], outer: [0.5, 0.2, 0.72] },
};

/** The scene's controls and live numbers. */
interface Disk {
  setCount(count: number): void;
  setSpeed(speed: number): void;
  setPalette(palette: Palette): void;
  setPaused(paused: boolean): void;
  stats(): { fps: number; mathMs: number; products: number };
}

/** A small seeded generator, so both builds lay out the same disk. */
let seed = 0x2f6b1d3;
function random(): number {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  return (seed >>> 0) / 4294967296;
}

/** m[o..o+16) = rotateX(a) · rotateZ(b) · rotateY(theta): a ring's orbit angle, then the disk's warp at its radius. */
function ringMatrix(m: Float32Array, o: number, a: number, b: number, theta: number): void {
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), ct = Math.cos(theta), st = Math.sin(theta);
  m[o] = cb * ct; m[o + 1] = ca * sb * ct + sa * st; m[o + 2] = sa * sb * ct - ca * st; m[o + 3] = 0;
  m[o + 4] = -sb; m[o + 5] = ca * cb; m[o + 6] = sa * cb; m[o + 7] = 0;
  m[o + 8] = cb * st; m[o + 9] = ca * sb * st - sa * ct; m[o + 10] = sa * sb * st + ca * ct; m[o + 11] = 0;
  m[o + 12] = 0; m[o + 13] = 0; m[o + 14] = 0; m[o + 15] = 1;
}

/** m[o..o+16) = rotateY(p) · rotateX(q): a tumble. */
function spinMatrix(m: Float32Array, o: number, p: number, q: number): void {
  const cp = Math.cos(p), sp = Math.sin(p), cq = Math.cos(q), sq = Math.sin(q);
  m[o] = cp; m[o + 1] = 0; m[o + 2] = -sp; m[o + 3] = 0;
  m[o + 4] = sp * sq; m[o + 5] = cq; m[o + 6] = cp * sq; m[o + 7] = 0;
  m[o + 8] = sp * cq; m[o + 9] = -sq; m[o + 10] = cp * cq; m[o + 11] = 0;
  m[o + 12] = 0; m[o + 13] = 0; m[o + 14] = 0; m[o + 15] = 1;
}

/** m[o..o+16) = translate(x, y, z) · rotate(a random unit quaternion) · scale(sx, sy, sz): a shard's own place and shape. */
function localMatrix(m: Float32Array, o: number, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
  const u1 = random(), u2 = random() * Math.PI * 2, u3 = random() * Math.PI * 2;
  const r1 = Math.sqrt(1 - u1), r2 = Math.sqrt(u1);
  const qx = r1 * Math.sin(u2), qy = r1 * Math.cos(u2), qz = r2 * Math.sin(u3), qw = r2 * Math.cos(u3);
  m[o] = (1 - 2 * (qy * qy + qz * qz)) * sx; m[o + 1] = 2 * (qx * qy + qz * qw) * sx; m[o + 2] = 2 * (qx * qz - qy * qw) * sx; m[o + 3] = 0;
  m[o + 4] = 2 * (qx * qy - qz * qw) * sy; m[o + 5] = (1 - 2 * (qx * qx + qz * qz)) * sy; m[o + 6] = 2 * (qy * qz + qx * qw) * sy; m[o + 7] = 0;
  m[o + 8] = 2 * (qx * qz + qy * qw) * sz; m[o + 9] = 2 * (qy * qz - qx * qw) * sz; m[o + 10] = (1 - 2 * (qx * qx + qy * qy)) * sz; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
}

/** A soft round glow, as texels: what the core's halo sprite draws, additively. */
function glowTexture(size: number): DataTexture {
  const texels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1, r2 = dx * dx + dy * dy;
    const fall = r2 >= 1 ? 0 : (1 - r2) * (1 - r2) * (0.35 + 0.65 * Math.exp(-r2 * 9));
    const o = (y * size + x) * 4;
    texels[o] = 255; texels[o + 1] = 255; texels[o + 2] = 255; texels[o + 3] = Math.round(fall * 255);
  }
  const texture = new DataTexture(texels, size, size, RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}

/** The studio the shards reflect: a dark room with a warm softbox overhead, cool and violet strips at the sides and a
 * low amber bounce, rendered once into a prefiltered environment map. */
function studio(): Scene {
  const room = new Scene();
  const box = new BoxGeometry(1, 1, 1);
  const walls = new Mesh(box, new MeshBasicMaterial({ color: new Color(0.012, 0.013, 0.02), side: BackSide }));
  walls.scale.set(40, 24, 40);
  room.add(walls);
  const panel = (r: number, g: number, b: number, x: number, y: number, z: number, sx: number, sy: number, sz: number): void => {
    const light = new Mesh(box, new MeshBasicMaterial({ color: new Color(r, g, b) }));
    light.position.set(x, y, z);
    light.scale.set(sx, sy, sz);
    room.add(light);
  };
  panel(7, 6.2, 5.2, 0, 11.5, 0, 16, 0.2, 9);
  panel(1.6, 3.4, 7, -19.5, 2, 0, 0.2, 6, 26);
  panel(4.4, 1.8, 6.4, 19.5, 3, -4, 0.2, 4, 18);
  panel(3.2, 1.5, 0.5, 0, -11.5, 6, 22, 0.2, 6);
  return room;
}

async function createDisk(canvas: HTMLCanvasElement): Promise<Disk> {
  const renderer = new WebGPURenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  await renderer.init();

  const background = new Color(0.016, 0.017, 0.03);
  const scene = new Scene();
  scene.background = background;
  scene.fog = new FogExp2(background.getHex(), 0.0085);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio(), 0.035).texture;
  scene.environmentIntensity = 0.9;

  // The shards: one instanced mesh, its matrices and colours in arrays this code owns.
  const world = new Float32Array(MAX * 16), locals = new Float32Array(MAX * 16), colors = new Float32Array(MAX * 3);
  const shardColor = new Float32Array(MAX), flake = new Uint8Array(MAX);
  const rings = new Float32Array(RINGS * 16), spins = new Float32Array(SPINS * 16);
  const ringStart = new Int32Array(RINGS + 1), radius = new Float32Array(RINGS), phase0 = new Float32Array(RINGS);
  const shard = new IcosahedronGeometry(1, 0);
  const metal = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.82, roughness: 0.3, flatShading: true });
  const mesh = new InstancedMesh(shard, metal, MAX);
  const matrices = new InstancedBufferAttribute(world, 16);
  matrices.setUsage(DynamicDrawUsage);
  mesh.instanceMatrix = matrices;
  const tints = new InstancedBufferAttribute(colors, 3);
  mesh.instanceColor = tints;
  mesh.frustumCulled = false;
  scene.add(mesh);

  // The core: a hot sphere, an additive halo, and the light the shards take from it.
  const coreMaterial = new MeshBasicMaterial({ color: new Color(1, 1, 1), fog: false });
  const core = new Mesh(new SphereGeometry(1.5, 48, 24), coreMaterial);
  scene.add(core);
  const haloMaterial = new SpriteMaterial({ map: glowTexture(128), color: new Color(1, 1, 1), blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const halo = new Sprite(haloMaterial);
  halo.scale.set(17, 17, 1);
  scene.add(halo);
  const coreLight = new PointLight(0xffffff, 900, 0, 2);
  scene.add(coreLight);

  // A sky of faint stars, far behind the disk.
  const STARS = 2600;
  const starPositions = new Float32Array(STARS * 3);
  for (let i = 0; i < STARS; i++) {
    const u = random() * 2 - 1, a = random() * Math.PI * 2, d = 220 + random() * 60, s = Math.sqrt(1 - u * u);
    starPositions[i * 3] = d * s * Math.cos(a); starPositions[i * 3 + 1] = d * u; starPositions[i * 3 + 2] = d * s * Math.sin(a);
  }
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute("position", new BufferAttribute(starPositions, 3));
  scene.add(new Points(starGeometry, new PointsMaterial({ color: 0x8c93b8, size: 1, sizeAttenuation: false, fog: false })));

  const camera = new PerspectiveCamera(38, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 600);
  let count = 50000, t = 0, speed = 1, paused = false, palette: Palette = "ember";
  let yaw = 0.6, pitch = 0.36, distance = 80, drift = 0;
  let frameMs = 16.7, mathMs = 0;

  /** How full the disk is at radius `rho`: broad bands, and one clear gap, as in a planet's rings. */
function density(rho: number): number {
  if (rho > 15.4 && rho < 16.5) return 0.05;
  const band = 0.5 + 0.5 * Math.cos(rho * 1.15);
  return 0.22 + 0.78 * band * band;
}

/** Rings at even steps of radius, each holding shards in proportion to its circumference and density; every shard placed once. */
  const layout = (): void => {
    seed = 0x2f6b1d3;
    let weight = 0;
    for (let r = 0; r < RINGS; r++) { radius[r] = INNER + (OUTER - INNER) * (r / (RINGS - 1)); weight += radius[r]! * density(radius[r]!); }
    let start = 0;
    for (let r = 0; r < RINGS; r++) {
      ringStart[r] = start;
      start = r === RINGS - 1 ? count : Math.min(count, start + Math.round(count * radius[r]! * density(radius[r]!) / weight));
      phase0[r] = random() * Math.PI * 2;
    }
    ringStart[RINGS] = count;
    for (let r = 0; r < RINGS; r++) {
      const n = ringStart[r + 1]! - ringStart[r]!, step = (OUTER - INNER) / RINGS, rho = radius[r]!;
      for (let k = 0; k < n; k++) {
        const i = ringStart[r]! + k;
        const angle = (k + random() * 0.8) / n * Math.PI * 2, rr = rho + (random() - 0.5) * step * 1.6;
        const thick = 0.06 + 0.016 * rho, y = (random() + random() + random() - 1.5) * thick;
        const big = random() < 0.012 ? 2.4 : 1;
        const s = (0.04 + 0.11 * random() * random()) * big * (0.8 + rho / OUTER * 0.4);
        localMatrix(locals, i * 16, rr * Math.cos(angle), y, rr * Math.sin(angle), s * (0.7 + random() * 0.7), s * (0.5 + random() * 0.5), s * (0.8 + random() * 0.9));
        shardColor[i] = 0.45 + 0.55 * random();
        flake[i] = random() < 0.035 ? 1 : 0;
      }
    }
  };

  /** Colours by radius between the palette's inner and outer tones, each shard a little brighter or darker. */
  const paint = (): void => {
    const tone = TONES[palette];
    for (let r = 0; r < RINGS; r++) {
      const u = (radius[r]! - INNER) / (OUTER - INNER), w = u * u * (3 - 2 * u);
      const cr = tone.inner[0]! + (tone.outer[0]! - tone.inner[0]!) * w;
      const cg = tone.inner[1]! + (tone.outer[1]! - tone.inner[1]!) * w;
      const cb = tone.inner[2]! + (tone.outer[2]! - tone.inner[2]!) * w;
      for (let i = ringStart[r]!; i < ringStart[r + 1]!; i++) {
        // A few flakes carry the inner tone out across the disk.
        if (flake[i] === 1) { colors[i * 3] = tone.inner[0]! * 1.2; colors[i * 3 + 1] = tone.inner[1]! * 1.2; colors[i * 3 + 2] = tone.inner[2]! * 1.2; continue; }
        const v = shardColor[i]!;
        colors[i * 3] = cr * v; colors[i * 3 + 1] = cg * v; colors[i * 3 + 2] = cb * v;
      }
    }
    tints.clearUpdateRanges();
    tints.addUpdateRange(0, count * 3);
    tints.needsUpdate = true;
    const c = tone.core;
    coreMaterial.color.setRGB(c[0]! * 6, c[1]! * 6, c[2]! * 6);
    haloMaterial.color.setRGB(c[0]! * 0.9, c[1]! * 0.9, c[2]! * 0.9);
    coreLight.color.setRGB(c[0]!, c[1]!, c[2]!);
  };

  /** The per-frame math: the rings' orbits and warps and the shared tumbles (a few hundred small matrices), then every
   * shard's matrix as two batched products, ring × own place, then × tumble. */
  const compose = (): void => {
    const tiltX = Math.sin(t * 0.13) * 0.06, tiltZ = Math.cos(t * 0.11) * 0.05;
    for (let r = 0; r < RINGS; r++) {
      const rho = radius[r]!, omega = 0.95 * Math.pow(INNER / rho, 1.5);
      ringMatrix(rings, r * 16, tiltX + 0.1 * Math.sin(rho * 0.32 - t * 0.9), tiltZ + 0.07 * Math.cos(rho * 0.21 + t * 0.6), phase0[r]! + omega * t);
    }
    for (let k = 0; k < SPINS; k++) spinMatrix(spins, k * 16, t * (0.9 + 0.35 * k), t * (0.6 + 0.25 * k) * (k % 2 === 0 ? 1 : -1));
    for (let r = 0; r < RINGS; r++) {
      const o = ringStart[r]! * 16, n = ringStart[r + 1]! - ringStart[r]!;
      mat4MulBatchFast(world, o, rings, r * 16, locals, o, n);
      mat4MulBatchRightFast(world, o, world, o, spins, (r % SPINS) * 16, n);
    }
  };
  /** Marks the matrices for upload: three.js writes them to the GPU buffer before it draws. */
  const upload = (): void => {
    matrices.clearUpdateRanges();
    matrices.addUpdateRange(0, count * 16);
    matrices.needsUpdate = true;
  };

  const place = (): void => {
    const p = pitch + Math.sin(drift * 0.21) * 0.04, d = distance * (1 + Math.sin(drift * 0.17) * 0.03);
    camera.position.set(d * Math.cos(p) * Math.sin(yaw), d * Math.sin(p), d * Math.cos(p) * Math.cos(yaw));
    camera.lookAt(0, -1.2, 0);
  };
  const resize = (): void => {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    // On a wide stage the disk sits right of the panel: the view is the left part of a wider one (whose aspect the
    // camera takes, so the view keeps its own).
    const shift = w > 760 ? 250 : 0;
    camera.aspect = (w + shift) / h;
    if (shift > 0) camera.setViewOffset(w + shift, h, 0, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };

  // Drag to orbit, scroll to zoom.
  let dragging = false, lastX = 0, lastY = 0;
  canvas.addEventListener("pointerdown", (event: PointerEvent) => { dragging = true; lastX = event.clientX; lastY = event.clientY; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener("pointerup", (event: PointerEvent) => { dragging = false; canvas.releasePointerCapture(event.pointerId); });
  canvas.addEventListener("pointermove", (event: PointerEvent) => {
    if (!dragging) return;
    yaw -= (event.clientX - lastX) * 0.005;
    pitch = Math.max(0.05, Math.min(1.35, pitch + (event.clientY - lastY) * 0.004));
    lastX = event.clientX; lastY = event.clientY;
  });
  canvas.addEventListener("wheel", (event: WheelEvent) => {
    event.preventDefault();
    distance = Math.max(20, Math.min(110, distance * (1 + event.deltaY * 0.001)));
  }, { passive: false });
  addEventListener("resize", resize);

  layout();
  paint();
  compose();
  upload();
  mesh.count = count;
  resize();
  place();

  // The time shown is the fastest tenth of the last 600 frames: the browser moves a lightly loaded page between fast
  // and slow CPU cores for seconds at a time, which swings every frame 3-4x for JavaScript and WebAssembly alike.
  const recent = new Float64Array(600), sorted = new Float64Array(600);
  let filled = 0, next = 0, last = 0;
  const frame = (now: number): void => {
    const dt = last === 0 ? 16.7 : Math.min(100, now - last);
    last = now;
    frameMs = frameMs * 0.9 + dt * 0.1;
    if (!paused) {
      t += (dt / 1000) * speed;
      drift += dt / 1000;
      yaw += dt / 1000 * 0.035;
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
    }
    place();
    // three.js's own CPU work for the frame (the scene's matrices, its render lists, the commands it encodes), timed
    // as the math is: the GPU's share runs after the call returns.
    const r0 = performance.now();
    renderer.render(scene, camera);
    report("render", performance.now() - r0);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return {
    setCount: (n) => { count = n; filled = 0; next = 0; layout(); paint(); compose(); upload(); mesh.count = n; },
    setSpeed: (s) => { speed = s; },
    setPalette: (p) => { palette = p; paint(); },
    setPaused: (p) => { paused = p; },
    stats: () => ({ fps: frameMs > 0 ? 1000 / frameMs : 0, mathMs, products: count * PRODUCTS_PER_SHARD }),
  };
}

// ── the panel (LUI) ────────────────────────────────────────────────────────────────────────────────────────────────
type Model = { count: number; speed: number; palette: Palette; paused: boolean; fps: number; mathMs: number; products: number };
type Msg =
  | { kind: "count"; count: number }
  | { kind: "speed"; speed: number }
  | { kind: "palette"; palette: Palette }
  | { kind: "pause" }
  | { kind: "stats"; fps: number; mathMs: number; products: number };

function panel(disk: Disk, host: HTMLElement): void {
  const tell = (change: (d: Disk) => void): Cmd<Msg> => () => change(disk);
  const update = (msg: Msg, m: Model): Next<Model, Msg> => {
    switch (msg.kind) {
      case "count": return withCmds({ ...m, count: msg.count }, [tell((d) => d.setCount(msg.count))]);
      case "speed": return withCmds({ ...m, speed: msg.speed }, [tell((d) => d.setSpeed(msg.speed))]);
      case "palette": return withCmds({ ...m, palette: msg.palette }, [tell((d) => d.setPalette(msg.palette))]);
      case "pause": return withCmds({ ...m, paused: !m.paused }, [tell((d) => d.setPaused(!m.paused))]);
      case "stats": return only({ ...m, fps: msg.fps, mathMs: msg.mathMs, products: msg.products });
    }
  };
  const range = (attrs: readonly Attr[], value: number, onValue: (v: number) => void): VElement =>
    <input type="range" value={String(value)} attrs={attrs} onInput={(event: Event) => onValue(Number((event.target as HTMLInputElement).value))} />;
  const view = (m: Model, send: (msg: Msg) => void): VElement =>
    <div class="lite-panel">
      <div class="lite-head">
        <strong>Accretion disk</strong>
        <button class={m.paused ? "lite-play" : "lite-pause"} onClick={() => send({ kind: "pause" })}>{m.paused ? "Play" : "Pause"}</button>
      </div>
      <p class="lite-note">three.js draws the scene. Each shard's matrix is recomposed every frame from its ring's orbit, its own place and a tumble: two batched 4×4 products. Drag to orbit, scroll to zoom.</p>
      <div class="lite-label">Shards</div>
      <div class="lite-seg">
        {COUNTS.map((n) => <button key={n} data-id={`shards-${n}`} class={m.count === n ? "on" : ""} onClick={() => send({ kind: "count", count: n })}>{n.toLocaleString("en-US")}</button>)}
      </div>
      <label class="lite-label"><span>Orbit speed</span><span class="lite-val">{`${m.speed.toFixed(1)}×`}</span></label>
      {range([{ name: "min", value: "0" }, { name: "max", value: "4" }, { name: "step", value: "0.1" }], m.speed, (v) => send({ kind: "speed", speed: v }))}
      <div class="lite-label">Light</div>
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
    const s = disk.stats();
    return { kind: "stats", fps: s.fps, mathMs: s.mathMs, products: s.products };
  })];
  program<Model, Msg>({
    init: only({ count: 50000, speed: 1, palette: "ember", paused: false, fps: 0, mathMs: 0, products: 0 }),
    update, view, subscriptions, name: "disk-panel",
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
  const disk = await createDisk(canvas);
  panel(disk, host);
}

main().catch((e) => console.error(e));
