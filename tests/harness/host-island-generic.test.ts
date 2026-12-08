// The host island's differential lane against the generic host (native/host): host-island programs compiled natively
// with the native dyn model, linked against the generic host's archive (libscriptc_host.a, default-entry), run, and
// compared with Node byte for byte (stdout, stderr, exit status). Page programs (the DOM, timers, frames), which Node
// cannot run, compare with their .expected files; one marked `// @unordered` compares as a set of lines.
//
// The archive: SCRIPTW_GENERIC_HOST_LIB, else native/host/target/release/libscriptc_host.a
// (`cargo build --release -p scriptc-host` in native/host). Without one the lane is skipped, and says so.
//
// Windows x64 runs the lane too, against a host pack's archive (native/host/scripts/build-host-pack.mjs --target
// x86_64-pc-windows-gnullvm; SCRIPTW_GENERIC_HOST_LIB names its artifacts/libscriptc_host.a), with Zig on PATH for the
// link. The archive's link arguments are SCRIPTW_GENERIC_HOST_LINK_ARGS (space-separated), else the linkArgs of the
// host-pack.json above it. LLVM_NM names the nm that reads the archive's COFF members (default nm).
//
// A windowed page may probe its pixels: `// @pixel <x>,<y> <r>,<g>,<b>,<a> [what]` (CSS px in the window, the colour
// 0-255). The page runs with SCRIPTC_HOST_CAPTURE, so the host writes the last frame before window.close() as a PNG,
// and each probe's pixel must be within 1 of its colour in every channel, in each GPU thread mode the page runs in.
// A page with probes also runs with compositor layers on (SCRIPTC_HOST_LAYERS=1, with the page GPU thread off and on;
// its other runs set 0): the same output and probes, and every pixel of its capture within 1 of the capture with layers
// off in the same mode, and, without a GPU stream, once more in the GPU thread's present (SCRIPTC_HOST_EXECUTOR_TEST=1).
// `// @inject <steps>` runs the page with SCRIPTC_HOST_INJECT (the host's posted input, resizes
// and DPI changes at window frames: window_windows.rs) in every mode.
// A page whose layers draw an effect (`--layer-effect`: the host's layer effects, which only a layer draws) names what
// differs with layers on: `// @pixel-layers <x>,<y> <r>,<g>,<b>,<a> [what]` probes only the layered runs, and
// `// @layers-differ <x>,<y>,<w>,<h> [what]` (CSS px) is left out of their whole-capture comparison, which still holds
// everywhere else. A KNOWN_DIFFERENCES entry named `<page>@layers` marks only the layered runs as known to fail.
// `// @pixel-layers-changed <x>,<y> <r>,<g>,<b>,<a> [what]` asks that a layered run's pixel differ from that colour (by
// more than 8 in some channel): an animated effect drawn there, whose exact pixel a probe cannot name.
// An effect that must have drawn says so with `// @layers-change <x>,<y>,<w>,<h> [what]` (some of that region differs
// from the run with layers off), and two elements that must look alike (one exercised, one left alone as the control)
// with `// @layers-same <x>,<y>,<w>,<h> <x2>,<y2> [what]` (the region and the one of its size at x2,y2 match within 1
// per channel in the layered capture).
// `// @env <NAME>=<value>` (one a line) sets a host variable for every run of the page: a guard that needs the host
// as a user's window has it, say, where a capturing run would set it up otherwise.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { compile } from "@scriptc/compiler";

const repo = join(import.meta.dirname, "../..");
const fixtures = join(repo, "tests/fixtures/host-island/generic");
const builtArchive = join(repo, "native/host/target/release/libscriptc_host.a");
const archive = process.env["SCRIPTW_GENERIC_HOST_LIB"] ?? (existsSync(builtArchive) ? builtArchive : null);
const windows = process.platform === "win32";
// What the generic host's staticlib needs on Linux (rustc --print native-static-libs).
const LINUX_HOST_LINK_ARGS = ["-lfontconfig", "-lfreetype", "-ldl", "-lgcc_s", "-lutil", "-lrt", "-lpthread", "-lm"];
/** A Windows archive's link arguments: the environment's, else its pack's (artifacts/<archive> beside host-pack.json). */
function packLinkArgs(lib: string | null): string[] {
  const named = process.env["SCRIPTW_GENERIC_HOST_LINK_ARGS"];
  if (named !== undefined) return named.split(/\s+/).filter(Boolean);
  const manifest = lib === null ? null : join(dirname(dirname(lib)), "host-pack.json");
  if (manifest === null || !existsSync(manifest)) return [];
  return (JSON.parse(readFileSync(manifest, "utf8")) as { linkArgs?: string[] }).linkArgs ?? [];
}
const HOST_LINK_ARGS = windows ? packLinkArgs(archive) : LINUX_HOST_LINK_ARGS;
/** An executable's name on this platform: Windows runs only a name with its .exe. */
const exe = (name: string): string => (windows ? `${name}.exe` : name);
const supported =
  (process.platform === "linux" || windows) && process.arch === "x64" && process.env["SCRIPTC_SAN"] !== "1" && archive !== null;
if (!supported && (process.platform === "linux" || windows)) {
  console.warn("host-island-generic: no generic host archive (set SCRIPTW_GENERIC_HOST_LIB or build native/host); skipped");
}
/** Node running a TypeScript fixture through tsx's CLI (node_modules/.bin/tsx is a shell shim Windows cannot spawn). */
const tsxCli = join(repo, "node_modules/tsx/dist/cli.mjs");
const nodeTs = (src: string, cwd: string) => spawnSync(process.execPath, [tsxCli, src], { cwd, encoding: "utf8", timeout: 60_000 });

// The native dyn model's untyped programs (the experimental native-any lane the host island runs).
const NATIVE_ANY = { dynModel: "native", hostHandles: true, interfaceClassArms: true, experimentalTsNativeAny: true };

/** Known differences with Node, named so the lane flips when they are fixed. */
const KNOWN_DIFFERENCES: Record<string, string> = {
  // A frozen array's pop() writes instead of throwing a TypeError on the native dyn model.
  "freeze-typed": "Object.freeze of an array on the native dyn model",
  // Native-dyn forms the WasmGC lanes gained since 11-27 that the LLVM backend has no lowering or a wrong answer for.
  // After a delete, the class's own read of the field reads its old slot (a silent wrong value: 2 where Node has
  // NaN), and redefining a field as a non-writable data property throws a TypeError Node does not.
  "class-field-delete-redefine": "a deleted field read by its own class, and a field redefined non-writable",
  // A builtin constructor as a shorthand property in JavaScript (`{ Map }`) is a fenced function with no name, which
  // does not construct (a silent wrong value, then a TypeError); the long form `{ Map: Map }` is the constructor.
  "ctor-global-shorthand": "builtin constructors as shorthand properties of an object literal",
  // A plain thenable object given to resolve is fulfilled as a value, not adopted (scr_promise_resolve_dyn adopts
  // promises and Node island values only).
  "promise-resolve-thenable": "resolve of a plain thenable object does not adopt it",
  // `promise.then(operation)` with an untyped handler parameter, in an instance native any specializes for a typed
  // argument: the lifted reaction calls the typed closure as if it answered a dyn value, so every result is undefined
  // (a silent wrong value); `then(() => operation())` and async functions returning operation() are right.
  "serialized-operations": "then(handler) with an untyped handler parameter loses the handler's value",
  // getAnimations has no Animation objects for a running CSS animation (it throws NotSupportedError).
  "get-animations-running": "a running CSS animation has no CSSAnimation object on the host",
  // A typed array the host makes (DOMMatrix.toFloat64Array) is a host handle, not a Float64Array: instanceof, the
  // toStringTag, isView and its buffer fail, map/filter/subarray/entries/the copy constructor throw or are missing, a
  // subarray is a copy (a write misses the source: a silent wrong value), and a variable bound to one throws.
  // DOMMatrix.fromFloat64Array and fromFloat32Array take a typed array of either element kind without a TypeError.
  "host-typed-array-kind": "a host-made typed array is a handle, not the program's Float64Array or Float32Array",
  // A number[] the program hands a host call crosses as JSON (expr-island.ts jsMarshal's composite default): NaN and
  // the infinities arrive as 0 and -0 as 0, a silent wrong value (new DOMMatrix([NaN, ...]).a is 0).
  "number-array-crossing": "a number array crossing into a host call loses NaN, the infinities and -0 through JSON",
  // Left by the opacity group's positioned descendants (blitz-dom paint_tree.rs `attach_hoisted_past_parent`): one
  // placed from outside an overflow clip between it and the group is painted from its containing block, unfaded;
  "opacity-positioned-clipped": "an opacity group inside an overflow clip does not fade positioned descendants placed from outside the clip",
};

/** Known differences of a page's runs with compositor layers on only (its runs with layers off match), each within the
 *  page's `@layers-differ` regions: those runs pass every other check (output, probes, the capture outside the regions),
 *  and inside the regions their capture must differ from the run with layers off (so the lane flips when the layers'
 *  behaviour changes), and only beside an edge of it: an edge moved by under a pixel, nothing drawn wrong. */
const LAYERED_DIFFERENCES: Record<string, string> = {
  // By design (the layers' rule is "every settled frame within 1; moving translations snapped"): a layer moving by a
  // fractional translation is drawn at whole device pixels until it holds still, so a frame captured mid-move is up
  // to half a pixel off at its edges.
  "layers-moving-fractional": "a moving layer's fractional translation is snapped to whole device pixels",
};

let work: string;

/** A PNG's pixels as RGBA bytes: 8-bit RGBA or RGB, not interlaced (what the host's capture writes). */
function decodePng(png: Buffer): { width: number; height: number; rgba: Uint8Array } {
  if (png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(4) !== 0x0d0a1a0a) throw new Error("not a PNG");
  let width = 0, height = 0, channels = 0;
  const idat: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const [depth, colour, interlace] = [data[8], data[9], data[12]];
      channels = colour === 6 ? 4 : colour === 2 ? 3 : 0;
      if (depth !== 8 || channels === 0 || interlace !== 0) throw new Error(`a PNG of depth ${depth}, colour type ${colour}, interlace ${interlace}`);
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? rows[y * stride + i - channels]! : 0;
      const b = y > 0 ? rows[(y - 1) * stride + i]! : 0;
      const c = i >= channels && y > 0 ? rows[(y - 1) * stride + i - channels]! : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      const predict = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      if (predict === undefined) throw new Error(`PNG filter ${filter}`);
      rows[y * stride + i] = (line[i]! + predict) & 0xff;
    }
  }
  if (channels === 4) return { width, height, rgba: rows };
  const rgba = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) rgba.set([rows[p * 3]!, rows[p * 3 + 1]!, rows[p * 3 + 2]!, 255], p * 4);
  return { width, height, rgba };
}

/** A windowed page's pixel probes (`// @pixel <x>,<y> <r>,<g>,<b>,<a> [what]`; `tag` "pixel-layers" for the probes of
 *  its layered runs alone). */
type PixelProbe = { x: number; y: number; rgba: number[]; what: string };
function pixelProbes(text: string, tag = "pixel"): PixelProbe[] {
  return [...text.matchAll(new RegExp(`^// @${tag} (\\d+),(\\d+) (\\d+),(\\d+),(\\d+),(\\d+)(?: (.*))?$`, "gm"))].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    rgba: [Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])],
    what: m[7] ?? "",
  }));
}

/** A page's regions its layered runs may draw differently (`// @layers-differ <x>,<y>,<w>,<h> [what]`, CSS px). */
type Region = { x: number; y: number; w: number; h: number };
function layersDiffer(text: string): Region[] {
  return [...text.matchAll(/^\/\/ @layers-differ (\d+),(\d+),(\d+),(\d+)(?: .*)?$/gm)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]) }));
}

/** The regions a page's layered runs must draw differently (`// @layers-change <x>,<y>,<w>,<h> [what]`, CSS px). */
function layersChange(text: string): (Region & { what: string })[] {
  return [...text.matchAll(/^\/\/ @layers-change (\d+),(\d+),(\d+),(\d+)(?: (.*))?$/gm)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]), what: m[5] ?? "" }));
}

/** The host variables a page sets for its runs (`// @env <NAME>=<value>`). */
function pageEnv(text: string): Record<string, string> {
  return Object.fromEntries([...text.matchAll(/^\/\/ @env ([A-Z0-9_]+)=(\S*)$/gm)].map((m) => [m[1], m[2]]));
}

/** The region pairs a page's layered capture must draw alike (`// @layers-same <x>,<y>,<w>,<h> <x2>,<y2> [what]`). */
function layersSame(text: string): (Region & { x2: number; y2: number; what: string })[] {
  return [...text.matchAll(/^\/\/ @layers-same (\d+),(\d+),(\d+),(\d+) (\d+),(\d+)(?: (.*))?$/gm)].map((m) => ({
    x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]), x2: Number(m[5]), y2: Number(m[6]), what: m[7] ?? "",
  }));
}

/** How many device pixels inside `r` (CSS px at `scale`) differ by more than 1 in a channel between two captures. */
function regionChanged(a: string, b: string, r: Region, scale: number): number {
  const x = decodePng(readFileSync(a)), y = decodePng(readFileSync(b));
  if (x.width !== y.width || x.height !== y.height) return -1;
  let count = 0;
  for (let py = Math.floor(r.y * scale); py < Math.min(y.height, Math.floor((r.y + r.h) * scale)); py++) {
    for (let px = Math.floor(r.x * scale); px < Math.min(y.width, Math.floor((r.x + r.w) * scale)); px++) {
      const p = py * y.width + px;
      if ([0, 1, 2, 3].some((c) => Math.abs(x.rgba[p * 4 + c]! - y.rgba[p * 4 + c]!) > 1)) count++;
    }
  }
  return count;
}

/** Where a capture's region (CSS px at `scale`) and the one of its size at x2,y2 differ by more than 1 in a channel:
 *  the count and the first few pixels. */
function regionsAlike(capture: string, r: Region & { x2: number; y2: number }, scale: number): string[] {
  const { width, height, rgba } = decodePng(readFileSync(capture));
  const misses: string[] = [];
  let count = 0;
  const dx = Math.round((r.x2 - r.x) * scale), dy = Math.round((r.y2 - r.y) * scale);
  for (let py = Math.floor(r.y * scale); py < Math.floor((r.y + r.h) * scale); py++) {
    for (let px = Math.floor(r.x * scale); px < Math.floor((r.x + r.w) * scale); px++) {
      const qx = px + dx, qy = py + dy;
      if (px >= width || py >= height || qx < 0 || qy < 0 || qx >= width || qy >= height) continue;
      const p = py * width + px, q = qy * width + qx;
      if (![0, 1, 2, 3].some((c) => Math.abs(rgba[p * 4 + c]! - rgba[q * 4 + c]!) > 1)) continue;
      count++;
      if (misses.length < 6) misses.push(`${px},${py}: ${[...rgba.subarray(p * 4, p * 4 + 4)].join(",")} against ${qx},${qy}: ${[...rgba.subarray(q * 4, q * 4 + 4)].join(",")}`);
    }
  }
  return count === 0 ? [] : [`${count} pixels differ`, ...misses];
}

/** Where two captures differ by more than 1 in a channel: the count and the first few pixels (device px), or their sizes.
 *  Pixels in `skip` (CSS px at `scale`) are not compared. */
function captureDiff(a: string, b: string, skip: Region[] = [], scale = 1): string[] {
  const x = decodePng(readFileSync(a)), y = decodePng(readFileSync(b));
  if (x.width !== y.width || x.height !== y.height) return [`size ${x.width}x${x.height} against ${y.width}x${y.height}`];
  const misses: string[] = [];
  let count = 0;
  for (let p = 0; p < x.width * x.height; p++) {
    const px = p % x.width, py = Math.floor(p / x.width);
    if (skip.some((r) => px >= r.x * scale && px < (r.x + r.w) * scale && py >= r.y * scale && py < (r.y + r.h) * scale)) continue;
    let off = false;
    for (let c = 0; c < 4; c++) if (Math.abs(x.rgba[p * 4 + c]! - y.rgba[p * 4 + c]!) > 1) off = true;
    if (!off) continue;
    count++;
    if (misses.length < 6) misses.push(`${p % x.width},${Math.floor(p / x.width)}: ${[...x.rgba.subarray(p * 4, p * 4 + 4)].join(",")} against ${[...y.rgba.subarray(p * 4, p * 4 + 4)].join(",")}`);
  }
  return count === 0 ? [] : [`${count} pixels differ`, ...misses];
}

/** Inside `regions` (CSS px at `scale`): how many pixels of capture `a` differ from `b` (a channel off by more than 1),
 *  and the first few of those not within one device pixel of an edge of `b` (a pixel whose colour differs from a
 *  neighbour's): an edge drawn under a pixel from where `b` has it differs only beside it. */
function edgeDiff(a: string, b: string, regions: Region[], scale: number): { count: number; offEdge: string[] } {
  const x = decodePng(readFileSync(a)), y = decodePng(readFileSync(b));
  if (x.width !== y.width || x.height !== y.height) return { count: 0, offEdge: [`size ${x.width}x${x.height} against ${y.width}x${y.height}`] };
  const { width: w, height: h } = y;
  const apart = (s: Uint8Array, p: number, t: Uint8Array, q: number) => [0, 1, 2, 3].some((c) => Math.abs(s[p * 4 + c]! - t[q * 4 + c]!) > 1);
  const edge = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const px = p % w, py = Math.floor(p / w);
    if ((px > 0 && apart(y.rgba, p, y.rgba, p - 1)) || (px < w - 1 && apart(y.rgba, p, y.rgba, p + 1)) || (py > 0 && apart(y.rgba, p, y.rgba, p - w)) || (py < h - 1 && apart(y.rgba, p, y.rgba, p + w))) edge[p] = 1;
  }
  let count = 0;
  const offEdge: string[] = [];
  for (let p = 0; p < w * h; p++) {
    const px = p % w, py = Math.floor(p / w);
    if (!regions.some((r) => px >= r.x * scale && px < (r.x + r.w) * scale && py >= r.y * scale && py < (r.y + r.h) * scale)) continue;
    if (!apart(x.rgba, p, y.rgba, p)) continue;
    count++;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) {
      const qx = px + dx, qy = py + dy;
      if (qx >= 0 && qx < w && qy >= 0 && qy < h && edge[qy * w + qx]) near = true;
    }
    if (!near && offEdge.length < 6) offEdge.push(`${px},${py}: ${[...x.rgba.subarray(p * 4, p * 4 + 4)].join(",")} against ${[...y.rgba.subarray(p * 4, p * 4 + 4)].join(",")}, not beside an edge`);
  }
  return { count, offEdge };
}

/** The changed-pixel probes (`@pixel-layers-changed`) the capture misses: a pixel within 8 of the colour it must leave. */
function unchangedMisses(capture: string, stderr: string, probes: PixelProbe[]): string[] {
  const scale = Number([...stderr.matchAll(/^scriptc-host window: .* at scale ([\d.]+)/gm)].at(-1)?.[1] ?? "1");
  const { width, rgba } = decodePng(readFileSync(capture));
  return probes.flatMap((p) => {
    const dx = Math.floor((p.x + 0.5) * scale), dy = Math.floor((p.y + 0.5) * scale);
    const got = [...rgba.subarray((dy * width + dx) * 4, (dy * width + dx) * 4 + 4)];
    return got.every((v, i) => Math.abs(v - p.rgba[i]!) <= 8) ? [`${p.x},${p.y} ${p.what}: ${got.join(",")}, unchanged from ${p.rgba.join(",")}`] : [];
  });
}

/** The probes the capture misses (a channel off by more than 1), a line each. The CSS pixel (x, y) is the device pixel
 *  under its centre at the window's scale (its last `at scale <s>` line on stderr: an injected DPI change prints one). */
function pixelMisses(capture: string, stderr: string, probes: PixelProbe[]): string[] {
  const scale = Number([...stderr.matchAll(/^scriptc-host window: .* at scale ([\d.]+)/gm)].at(-1)?.[1] ?? "1");
  const { width, height, rgba } = decodePng(readFileSync(capture));
  const misses: string[] = [];
  for (const p of probes) {
    const dx = Math.floor((p.x + 0.5) * scale), dy = Math.floor((p.y + 0.5) * scale);
    if (dx >= width || dy >= height) {
      misses.push(`${p.x},${p.y} ${p.what}: outside the ${width}x${height} capture`);
      continue;
    }
    const got = [...rgba.subarray((dy * width + dx) * 4, (dy * width + dx) * 4 + 4)];
    if (got.some((v, i) => Math.abs(v - p.rgba[i]!) > 1)) misses.push(`${p.x},${p.y} ${p.what}: ${got.join(",")}, expected ${p.rgba.join(",")}`);
  }
  return misses;
}

async function buildNative(src: string, name: string, extra: Record<string, unknown>): Promise<string> {
  const outDir = mkdtempSync(join(work, `${name}-`));
  const result = await compile(src, {
    outDir,
    outPath: join(outDir, exe(name)),
    optimization: "dev",
    browser: true,
    hostLib: archive!,
    hostLinkArgs: HOST_LINK_ARGS,
    ...extra,
  } as never);
  if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
  return result.binaryPath;
}

function outcome(r: ReturnType<typeof spawnSync>): string {
  return `${r.stdout}${r.stderr}exit ${r.status}\n`;
}

describe.skipIf(!supported)("host island against the generic host", () => {
  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), "scriptc-generic-host-"));
  });
  // Each binary carries the host (hundreds of MB in a dev build): the lane leaves none behind.
  afterAll(() => rmSync(work, { recursive: true, force: true }));

  const dyn = existsSync(join(fixtures, "dyn"))
    ? readdirSync(join(fixtures, "dyn")).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts")).sort()
    : [];
  for (const file of dyn) {
    const name = file.replace(/\.ts$/, "");
    const run = KNOWN_DIFFERENCES[name] === undefined ? test : test.fails;
    run(`${name} matches Node`, async () => {
      const src = join(fixtures, "dyn", file);
      const saved = process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"];
      process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
      let binary: string;
      try {
        binary = await buildNative(src, name, NATIVE_ANY);
      } finally {
        if (saved === undefined) delete process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"];
        else process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = saved;
      }
      const native = spawnSync(binary, [], { cwd: join(fixtures, "dyn"), encoding: "utf8", timeout: 30_000 });
      const node = nodeTs(src, join(fixtures, "dyn"));
      expect(outcome(native)).toBe(outcome(node));
    }, 300_000);
  }

  const pages = existsSync(join(fixtures, "page"))
    ? readdirSync(join(fixtures, "page")).filter((f) => f.endsWith(".ts")).sort()
    : [];
  for (const file of pages) {
    const name = file.replace(/\.ts$/, "");
    // `// @window WxH`: the page runs in a window of that size (SCRIPTC_HOST_WINDOW), so it has a viewport: hit testing
    // needs one (a window-less document's viewport is 0x0). Only where a window opens here (Windows); skipped elsewhere.
    const windowSize = /^\/\/ @window (\d+x\d+)$/m.exec(readFileSync(join(fixtures, "page", file), "utf8"))?.[1];
    const run = windowSize !== undefined && process.platform !== "win32" ? test.skip : KNOWN_DIFFERENCES[name] === undefined ? test : test.fails;
    // A windowed page on the GPU stream runs twice: its executor in the call, and on a GPU thread of its own
    // (SCRIPTC_HOST_PAGE_GPU_THREAD=1), which must print the same.
    const gpuStream = windowSize !== undefined && /gpu-stream/.test(readFileSync(join(fixtures, "page", file), "utf8"));
    const probes = windowSize === undefined ? [] : pixelProbes(readFileSync(join(fixtures, "page", file), "utf8"));
    const layerProbes = windowSize === undefined ? [] : pixelProbes(readFileSync(join(fixtures, "page", file), "utf8"), "pixel-layers");
    const changedProbes = windowSize === undefined ? [] : pixelProbes(readFileSync(join(fixtures, "page", file), "utf8"), "pixel-layers-changed");
    const differ = layersDiffer(readFileSync(join(fixtures, "page", file), "utf8"));
    const changes = layersChange(readFileSync(join(fixtures, "page", file), "utf8"));
    const alike = layersSame(readFileSync(join(fixtures, "page", file), "utf8"));
    // The layered runs alone known to fail (`<page>@layers`), the page's other runs not.
    const runLayered = run === test.skip ? test.skip : KNOWN_DIFFERENCES[`${name}@layers`] === undefined ? run : test.fails;
    const inject = /^\/\/ @inject (.+)$/m.exec(readFileSync(join(fixtures, "page", file), "utf8"))?.[1]?.trim();
    const extraEnv = pageEnv(readFileSync(join(fixtures, "page", file), "utf8"));
    let built: Promise<string> | undefined;
    const build = () => (built ??= (async () => {
      const src = join(fixtures, "page", file);
      // `// @native-any`: the page's untyped JavaScript on the native dyn model, as the dyn fixtures compile.
      const nativeAny = /^\/\/ @native-any$/m.test(readFileSync(src, "utf8"));
      const saved = process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"];
      if (nativeAny) process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
      try {
        return await buildNative(src, name, nativeAny ? NATIVE_ANY : {});
      } finally {
        if (saved === undefined) delete process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"];
        else process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = saved;
      }
    })());
    // A page with pixel probes on the GPU stream runs again with its canvas painted by the document in place
    // (SCRIPTC_HOST_CANVAS_LAYER=0), where the window may composite it over the document otherwise: the same pixels.
    // A page with pixel probes runs each mode again with compositor layers on (SCRIPTC_HOST_LAYERS=1), the page GPU
    // thread off and on even without a GPU stream (layers may render there): the same output, probes and capture.
    const base = (gpuStream ? [false, true] : [false]).flatMap((thread) => (gpuStream && probes.length > 0 ? [false, true] : [false]).map((inPlace) => ({ thread, inPlace, layers: false })));
    const layered = probes.length + layerProbes.length === 0 ? [] : (gpuStream ? base : [{ thread: false, inPlace: false }, { thread: true, inPlace: false }]).map((m) => ({ ...m, layers: true }));
    // A page with pixel probes and no GPU stream runs once more with layers on in the GPU thread's present
    // (SCRIPTC_HOST_EXECUTOR_TEST=1: the window presents as under a render thread's GPU thread, its capture composited by
    // that path's compose_pass), against the reference with layers off. (That path draws no page canvas, as in a
    // program whose render thread draws its scene.)
    const executor = probes.length + layerProbes.length === 0 || gpuStream ? [] : [{ thread: false, inPlace: false, layers: true, executor: true }];
    const modes: { thread: boolean; inPlace: boolean; layers: boolean; executor?: boolean }[] = [...base, ...layered, ...executor];
    /** The capture of a mode's run (layers off: the reference a layered run must match). */
    const captureOf = (thread: boolean, inPlace: boolean, layers: boolean, executor = false) => join(work, `${name}-${thread ? "thread" : "call"}${inPlace ? "-in-place" : ""}${layers ? "-layers" : ""}${executor ? "-executor" : ""}.png`);
    const spawnMode = (binary: string, thread: boolean, inPlace: boolean, layers: boolean, capture: string | undefined, executor = false) => spawnSync(binary, [], {
      encoding: "utf8",
      timeout: 30_000,
      env: {
        ...process.env,
        ...(windowSize ? { SCRIPTC_HOST_WINDOW: windowSize } : {}),
        ...(capture ? { SCRIPTC_HOST_CAPTURE: capture } : {}),
        ...(inPlace ? { SCRIPTC_HOST_CANVAS_LAYER: "0" } : {}),
        ...(inject ? { SCRIPTC_HOST_INJECT: inject } : {}),
        ...extraEnv,
        SCRIPTC_HOST_PAGE_GPU_THREAD: thread ? "1" : "0",
        SCRIPTC_HOST_LAYERS: layers ? "1" : "0",
        SCRIPTC_HOST_EXECUTOR_TEST: executor ? "1" : "0",
      },
    });
    for (const { thread, inPlace, layers, executor = false } of modes) (layers ? runLayered : run)(`${name} prints its expected output${thread ? " with the page GPU thread" : ""}${inPlace ? `${thread ? " and" : " with"} the canvas painted in place` : ""}${layers ? `${thread || inPlace ? " and" : " with"} compositor layers` : ""}${executor ? " in the GPU thread's present" : ""}`, async () => {
      const src = join(fixtures, "page", file);
      const binary = await build();
      const capture = probes.length + layerProbes.length > 0 ? captureOf(thread, inPlace, layers, executor) : undefined;
      if (capture !== undefined) rmSync(capture, { force: true });
      const r = spawnMode(binary, thread, inPlace, layers, capture, executor);
      // A window reports its size and its close on stderr: the host's lines, not the page's.
      const stderr = windowSize ? r.stderr.split("\n").filter((l) => !l.startsWith("scriptc-host window:")).join("\n") : r.stderr;
      expect(stderr).toBe("");
      expect(r.status).toBe(0);
      const expected = readFileSync(join(fixtures, "page", `${name}.expected`), "utf8");
      if (/^\/\/ @unordered/m.test(readFileSync(src, "utf8"))) {
        expect(r.stdout.split("\n").sort()).toEqual(expected.split("\n").sort());
      } else {
        expect(r.stdout).toBe(expected);
      }
      if (capture !== undefined) {
        expect(existsSync(capture), "the host wrote no capture").toBe(true);
        expect(pixelMisses(capture, r.stderr, layers ? [...probes, ...layerProbes] : probes)).toEqual([]);
        if (layers) expect(unchangedMisses(capture, r.stderr, changedProbes)).toEqual([]);
      }
      // Layers change no pixel: the whole capture against the same mode's with layers off (its own run when that
      // test did not leave one; a page without a GPU stream draws the same with the thread off and on).
      if (layers && capture !== undefined) {
        const reference = captureOf(gpuStream && thread, inPlace, false);
        if (!existsSync(reference)) spawnMode(binary, gpuStream && thread, inPlace, false, reference);
        expect(existsSync(reference), "the run with layers off wrote no capture").toBe(true);
        const scale = Number([...r.stderr.matchAll(/^scriptc-host window: .* at scale ([\d.]+)/gm)].at(-1)?.[1] ?? "1");
        expect(captureDiff(capture, reference, differ, scale)).toEqual([]);
        // An effect that must have drawn (@layers-change), and look-alike regions (@layers-same).
        for (const c of changes) expect(regionChanged(capture, reference, c, scale), `${c.what}: drawn differently from the run with layers off`).toBeGreaterThan(0);
        for (const a of alike) expect(regionsAlike(capture, a, scale), `${a.what}: alike`).toEqual([]);
        // A difference of the layers' own (LAYERED_DIFFERENCES), inside the page's regions: there, and only beside an
        // edge.
        if (LAYERED_DIFFERENCES[name] !== undefined) {
          expect(differ, "a LAYERED_DIFFERENCES page names its @layers-differ regions").not.toEqual([]);
          const { count, offEdge } = edgeDiff(capture, reference, differ, scale);
          expect(count, LAYERED_DIFFERENCES[name]).toBeGreaterThan(0);
          expect(offEdge).toEqual([]);
        }
      }
    }, 300_000);
  }

  test("the generic host defines scr_host_ops, and the island checks its ABI", () => {
    const symbols = execFileSync(process.env["LLVM_NM"] ?? "nm", ["--defined-only", archive!], { encoding: "utf8", maxBuffer: 1 << 30 });
    expect(symbols).toMatch(/ T scr_host_ops$/m);
  });
});

// The host sets (native/host/scripts/build-host-pack.mjs): a typed fetch() against each archive of a host pack
// (SCRIPTW_GENERIC_HOST_PACK, a pack directory), served by the lane's own http server on 127.0.0.1. The full and
// headless sets reach it; offline rejects with fetch's TypeError; every set answers data: and blob: URLs.
const hostPack = process.env["SCRIPTW_GENERIC_HOST_PACK"] ?? null;
const HOST_SET_ARCHIVES: readonly (readonly [string, string, "net" | "offline"])[] = [
  ["full", "libscriptc_host.a", "net"],
  ["headless", "libscriptc_host_headless.a", "net"],
  ["offline", "libscriptc_host_offline.a", "offline"],
];
describe.skipIf(!supported || hostPack === null)("a typed fetch under each host set", () => {
  let server: import("node:http").Server;
  let port = 0;
  let fetchWork = "";
  beforeAll(async () => {
    const { createServer } = await import("node:http");
    server = createServer((_req, res) => res.end("hello from the lane"));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as import("node:net").AddressInfo).port;
    fetchWork = mkdtempSync(join(tmpdir(), "scriptc-host-sets-"));
  });
  afterAll(() => {
    rmSync(fetchWork, { recursive: true, force: true });
    return new Promise<void>((done) => server.close(() => done()));
  });

  for (const [set, file, expected] of HOST_SET_ARCHIVES) {
    const setArchive = hostPack === null ? "" : join(hostPack, "artifacts", file);
    test.skipIf(!existsSync(setArchive))(`fetch-sets on the ${set} set`, async () => {
      const outDir = mkdtempSync(join(fetchWork, `fetch-${set}-`));
      const result = await compile(join(fixtures, "fetch/fetch-sets.ts"), {
        outDir,
        outPath: join(outDir, exe("fetch-sets")),
        optimization: "dev",
        browser: true,
        hostLib: setArchive,
        hostLinkArgs: HOST_LINK_ARGS,
      } as never);
      if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
      const { execFile } = await import("node:child_process");
      // Asynchronous: the lane's server answers on this process's event loop.
      const r = await new Promise<{ stdout: string; stderr: string; status: number | null }>((done) => {
        const child = execFile(result.binaryPath, [], {
          encoding: "utf8",
          timeout: 30_000,
          env: { ...process.env, SCRIPTC_HOST_PAGE_URL: `http://localhost/?port=${port}`, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" },
        }, (_error, stdout, stderr) => done({ stdout, stderr, status: child.exitCode }));
      });
      expect(r.stderr).toBe("");
      expect(r.status).toBe(0);
      expect(r.stdout).toBe(readFileSync(join(fixtures, `fetch/fetch-sets.${expected}.expected`), "utf8"));
    }, 300_000);
  }
});

// --host auto against a host pack (SCRIPTW_GENERIC_HOST_PACK): the set each fixture's reach chooses (host-features.ts),
// its --explain-host line, and the program's output under it. The document and timers are the core's, so the page
// fixtures take offline; a fetch takes the network's set; the global object read as a value takes full.
const AUTO_CASES: readonly { file: string; set: string; expected?: string; dyn?: true; serve?: true }[] = [
  { file: "page/dom-timers.ts", set: "offline" },
  { file: "page/compiled-errors.ts", set: "offline" },
  // `const g: any = globalThis`: the global object as a value, which the pass cannot read, so every service.
  { file: "dyn/island-destructure.ts", set: "full", dyn: true },
  { file: "fetch/fetch-sets.ts", set: "headless", expected: "fetch/fetch-sets.net.expected", serve: true },
];
describe.skipIf(!supported || hostPack === null)("--host auto against a host pack", () => {
  let server: import("node:http").Server;
  let port = 0;
  let autoWork = "";
  beforeAll(async () => {
    const { createServer } = await import("node:http");
    server = createServer((_req, res) => res.end("hello from the lane"));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as import("node:net").AddressInfo).port;
    autoWork = mkdtempSync(join(tmpdir(), "scriptc-host-auto-"));
  });
  afterAll(() => {
    rmSync(autoWork, { recursive: true, force: true });
    return new Promise<void>((done) => server.close(() => done()));
  });

  for (const c of AUTO_CASES) {
    const name = c.file.replace(/^.*\//, "").replace(/\.ts$/, "");
    test(`${name} takes the ${c.set} set`, async () => {
      const outDir = mkdtempSync(join(autoWork, `${name}-`));
      const saved = { pack: process.env["SCRIPTW_HOST_PACK"], any: process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] };
      process.env["SCRIPTW_HOST_PACK"] = hostPack!;
      if (c.dyn) process.env["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY"] = "1";
      const lines: string[] = [];
      const write = process.stderr.write.bind(process.stderr);
      process.stderr.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
        if (String(chunk).startsWith("host set ")) lines.push(String(chunk).trim());
        return (write as (...a: unknown[]) => boolean)(chunk, ...rest);
      }) as typeof process.stderr.write;
      let result;
      try {
        result = await compile(join(fixtures, c.file), {
          outDir, outPath: join(outDir, exe(name)), optimization: "dev", browser: true, explainHost: true,
          ...(c.dyn ? NATIVE_ANY : {}),
        } as never);
      } finally {
        process.stderr.write = write;
        for (const [key, value] of [["SCRIPTW_HOST_PACK", saved.pack], ["SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY", saved.any]] as const) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
      if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
      expect(lines[0]).toMatch(new RegExp(`^host set ${c.set} `));
      const { execFile } = await import("node:child_process");
      const r = await new Promise<{ stdout: string; stderr: string; status: number | null }>((done) => {
        const child = execFile(result.binaryPath, [], {
          cwd: join(fixtures, c.file, ".."),
          encoding: "utf8",
          timeout: 30_000,
          env: { ...process.env, SCRIPTC_HOST_PAGE_URL: `http://localhost/?port=${port}`, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" },
        }, (_error, stdout, stderr) => done({ stdout, stderr, status: child.exitCode }));
      });
      expect(r.status).toBe(0);
      if (c.dyn) {
        const node = nodeTs(join(fixtures, c.file), join(fixtures, "dyn"));
        expect(outcome(r as never)).toBe(outcome(node));
      } else {
        expect(r.stderr).toBe("");
        const expected = readFileSync(join(fixtures, c.expected ?? c.file.replace(/\.ts$/, ".expected")), "utf8");
        if (/^\/\/ @unordered/m.test(readFileSync(join(fixtures, c.file), "utf8"))) expect(r.stdout.split("\n").sort()).toEqual(expected.split("\n").sort());
        else expect(r.stdout).toBe(expected);
      }
    }, 300_000);
  }
});

// The generic host for Android arm64 (SCRIPTW_GENERIC_HOST_ANDROID_LIB, built with
// `cargo build --release --locked -p scriptc-host --target aarch64-linux-android` and the NDK's clang): a page
// program linked into libmain.so with the host pack's JNI entry points rooted, so the Activity's calls find them.
// Running it on a device is the owner's step; this checks what the link decides.
const androidArchive = process.env["SCRIPTW_GENERIC_HOST_ANDROID_LIB"] ?? null;
const ndkRoot = process.env["ANDROID_NDK_ROOT"] ?? null;
const ndkTools = ndkRoot === null ? null : join(ndkRoot, "toolchains/llvm/prebuilt/linux-x86_64/bin");
describe.skipIf(process.platform !== "linux" || androidArchive === null || ndkTools === null)(
  "libmain.so against the generic Android host",
  () => {
    test("a page program links into libmain.so exporting main and the host's JNI entry points", async () => {
      const { createHash } = await import("node:crypto");
      const { copyFileSync, mkdirSync, writeFileSync } = await import("node:fs");
      const dir = mkdtempSync(join(tmpdir(), "scriptc-generic-android-"));
      const pack = join(dir, "pack");
      mkdirSync(join(pack, "artifacts"), { recursive: true });
      copyFileSync(androidArchive!, join(pack, "artifacts/libscriptc_host.a"));
      const defined = execFileSync(join(ndkTools!, "llvm-nm"), ["--defined-only", androidArchive!], {
        encoding: "utf8",
        maxBuffer: 1 << 30,
        stdio: ["ignore", "pipe", "ignore"],
      });
      const jni = [...new Set(defined.split("\n").map((l) => l.trim().split(/\s+/)).filter((p) => p[1] === "T" && /^(JNI_OnLoad$|Java_)/.test(p[2] ?? "")).map((p) => p[2]!))].sort();
      expect(jni).toContain("JNI_OnLoad");
      writeFileSync(join(pack, "host-pack.json"), JSON.stringify({
        schema: "scriptw.host-pack.v1",
        abi: 3,
        target: "aarch64-linux-android",
        archives: { generic: { path: "artifacts/libscriptc_host.a", sha256: createHash("sha256").update(readFileSync(androidArchive!)).digest("hex") } },
        linkArgs: ["-landroid", "-llog", "-laaudio", "-lEGL", "-lGLESv3", "-ljnigraphics", "-ldl", "-lunwind", "-lm"],
        exports: jni,
      }));
      const saved = { target: process.env["SCRIPTC_TARGET"], pack: process.env["SCRIPTW_HOST_PACK"] };
      process.env["SCRIPTC_TARGET"] = "aarch64-linux-android";
      process.env["SCRIPTW_HOST_PACK"] = pack;
      try {
        const outDir = join(dir, "out");
        mkdirSync(outDir);
        const result = await compile(join(fixtures, "page/dom-timers.ts"), {
          backend: "llvm", browser: true, nativeOutput: "android-main", outDir, outPath: join(outDir, "libmain.so"),
        } as never);
        if (!result.ok) throw new Error(result.diagnostics.map((d) => `${d.code}: ${d.message}`).join("\n"));
        const header = execFileSync(join(ndkTools!, "llvm-readelf"), ["-h", "-d", result.binaryPath], { encoding: "utf8" });
        expect(header).toMatch(/Type:\s+DYN/);
        expect(header).toContain("Library soname: [libmain.so]");
        const needed = [...header.matchAll(/Shared library: \[([^\]]+)\]/g)].map((m) => m[1]);
        const system = ["libc.so", "libm.so", "libdl.so", "liblog.so", "libandroid.so", "libaaudio.so", "libEGL.so", "libGLESv3.so", "libjnigraphics.so"];
        for (const name of needed) expect(system).toContain(name);
        const exported = execFileSync(join(ndkTools!, "llvm-nm"), ["-D", "--defined-only", result.binaryPath], { encoding: "utf8" })
          .trim().split("\n").map((l) => l.trim().split(/\s+/).pop()!).sort();
        expect(exported).toEqual(["main", ...jni].sort());
        // 16 KB-page devices (Android 15+): every LOAD segment 16 KB aligned.
        const segments = execFileSync(join(ndkTools!, "llvm-readelf"), ["-l", result.binaryPath], { encoding: "utf8" });
        const aligns = [...segments.matchAll(/^\s*LOAD\s.*\s(0x[0-9a-f]+)\s*$/gm)].map((m) => Number(m[1]));
        expect(aligns.length).toBeGreaterThan(0);
        for (const align of aligns) expect(align).toBeGreaterThanOrEqual(16384);
        // The runtime's Android glue: the wrapped entry, main's thread, the uncaught hook and the embedder's hook.
        const symbols = execFileSync(join(ndkTools!, "llvm-nm"), [result.binaryPath], { encoding: "utf8", maxBuffer: 1 << 30 });
        for (const name of ["__wrap_main", "scr_host_android_is_main", "scr_host_install_uncaught_hook", "scr_host_android_before_main"])
          expect(symbols).toMatch(new RegExp(` [tTwW] ${name}$`, "m"));
      } finally {
        for (const [name, value] of [["SCRIPTC_TARGET", saved.target], ["SCRIPTW_HOST_PACK", saved.pack]] as const) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      }
    }, 600_000);
  },
);
