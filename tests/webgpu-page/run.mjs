// WebGPU on a native page against Electron: page.ts is compiled into a native page program on scriptw's host and run in
// a window, and run as JavaScript by Electron. Both must print the same lines, and every pixel of the two windows must
// agree (within 2 of 255 in a channel: the screen's scaling rounds differently). Exits 1 on a difference.
//
// usage: node tests/webgpu-page/run.mjs --electron=<binary> [--out=<dir>]   (after pnpm build)
//   macOS only so far. The pictures stay in the output directory. The Electron host archive as project-gen finds it:
//   SCRIPTW_ELECTRON_HOST_LIB, else the host pack's (SCRIPTW_HOST_PACK, built with --sets full,electron), else
//   native/host/target/release (node native/host/scripts/build-electron-host.mjs).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, "../..");
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const electron = arg("electron") ?? process.env.ELECTRON;
if (!electron || !fs.existsSync(electron)) { console.error("webgpu-page: --electron=<binary>"); process.exit(2); }
const out = arg("out") ?? fs.mkdtempSync(path.join(os.tmpdir(), "webgpu-page-"));
fs.mkdirSync(path.join(out, "electron"), { recursive: true });
const SIZE = [640, 480], SETTLE = 3500;
const lines = (text) => text.split("\n").filter((l) => l.startsWith("gpu: "));

// The native page program.
const { compile } = await import(path.join(repo, "packages/compiler/dist/index.js"));
const lib = electronHostArchive(), exe = path.join(out, "native/page");
const frameworks = ["AppKit", "CoreVideo", "Security", "CoreFoundation", "QuartzCore", "CoreGraphics", "Metal", "Foundation", "CoreText"].flatMap((f) => ["-framework", f]);
const built = await compile(path.join(here, "page.ts"), { outputKind: "exe", backend: "llvm", browser: true, dynModel: "native", nodeHost: true, outDir: path.dirname(exe), outPath: exe, hostLib: lib, hostLinkArgs: [...frameworks, "-lobjc", "-liconv"] });
if (!built.ok) { console.error(built.diagnostics.map((d) => `${d.code} ${d.message}`).join("\n")); process.exit(1); }
for (const f of ["native.png", "electron.png"]) fs.rmSync(path.join(out, f), { force: true });
const native = spawnSync(exe, [], { encoding: "utf8", timeout: SETTLE + 3000, env: { ...process.env, SCRIPTC_HOST_WINDOW: SIZE.join("x"), SCRIPTC_HOST_BACKGROUND: "1", SCRIPTC_HOST_INJECT: `capture@${SETTLE}ms`, SCRIPTC_HOST_TRACE_PAINT: "1", SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE: "250", SCRIPTC_HOST_CAPTURE: path.join(out, "native.png") } });
const got = lines(native.stdout);
// A WebGPU page is GPU-resident: the window never drops its document painter's Vello pool, even with the test's short
// still stretch (SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE=250; 30 s otherwise). The trace is kept beside the pictures.
fs.writeFileSync(path.join(out, "native.stderr"), native.stderr ?? "");
const residentProblems = process.platform !== "darwin" ? [] : [
  ...(/^paint-trace: gpu-resident /m.test(native.stderr ?? "") ? [] : ["the native page never counted as GPU-resident"]),
  ...(/^paint-trace: released /m.test(native.stderr ?? "") ? ["the native page's Vello pool was released"] : []),
];
const scale = fs.existsSync(path.join(out, "native.png")) ? fs.readFileSync(path.join(out, "native.png")).readUInt32BE(16) / SIZE[0] : 1;

// Electron: page.ts without its types, the console printed, the page captured in sRGB (offscreen: no window comes up) at
// the scale the native window got from its screen.
fs.writeFileSync(path.join(out, "electron/package.json"), '{"name":"webgpu-page","version":"1.0.0","main":"main.cjs"}');
fs.writeFileSync(path.join(out, "electron/page.js"), stripTypeScriptTypes(fs.readFileSync(path.join(here, "page.ts"), "utf8")));
fs.writeFileSync(path.join(out, "electron/index.html"), '<!doctype html><meta charset=utf-8><style>html,body{margin:0;background:#fff}</style><body><script type=module src=page.js></script>');
fs.writeFileSync(path.join(out, "electron/main.cjs"), `const { app, BrowserWindow } = require("electron"), fs = require("node:fs"), path = require("node:path");
app.setActivationPolicy?.("accessory");
app.whenReady().then(() => {
  const w = new BrowserWindow({ show: false, width: ${SIZE[0]}, height: ${SIZE[1]}, useContentSize: true, frame: false, webPreferences: { offscreen: { deviceScaleFactor: ${scale} }, backgroundThrottling: false } });
  w.webContents.on("console-message", (e) => console.log(e.message));
  w.loadFile(path.join(__dirname, "index.html"));
  setTimeout(async () => { fs.writeFileSync(path.join(__dirname, "../electron.png"), (await w.webContents.capturePage()).toPNG()); app.exit(0); }, ${SETTLE});
});`);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const ran = spawnSync(electron, [path.join(out, "electron"), `--user-data-dir=${path.join(out, "user-data")}`, "--force-color-profile=srgb"], { encoding: "utf8", env, timeout: 60_000 });
const want = lines(ran.stdout);

// An 8-bit RGB or RGBA PNG's pixels.
function pixels(file) {
  const b = fs.readFileSync(file), data = [];
  let at = 8, w = 0, h = 0, c = 0;
  while (at < b.length) {
    const n = b.readUInt32BE(at), type = b.toString("latin1", at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n);
    if (type === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); c = d[9] === 6 ? 4 : 3; }
    if (type === "IDAT") data.push(d);
    at += 12 + n;
  }
  const raw = zlib.inflateSync(Buffer.concat(data)), px = Buffer.alloc(w * h * c), row = w * c;
  for (let y = 0; y < h; y++) for (let x = 0; x < row; x++) {
    const filter = raw[y * (row + 1)], left = x >= c ? px[y * row + x - c] : 0, up = y ? px[(y - 1) * row + x] : 0, corner = x >= c && y ? px[(y - 1) * row + x - c] : 0;
    const [a, u, l] = [up - corner, left - corner, left + up - 2 * corner].map(Math.abs);
    px[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, left, up, (left + up) >> 1, a <= u && a <= l ? left : u <= l ? up : corner][filter];
  }
  return { w, h, at: (x, y) => px.subarray((y * w + x) * c, (y * w + x) * c + 3) };
}

const problems = [...residentProblems];
if (want.at(-1) !== "gpu: done") problems.push(`Electron did not finish: ${want.join(" | ")}`);
if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`printed\n  ${got.join("\n  ")}\nElectron printed\n  ${want.join("\n  ")}`);
const [a, b] = ["electron.png", "native.png"].map((f) => pixels(path.join(out, f)));
if (a.w !== b.w || a.h !== b.h) problems.push(`a window of ${b.w}x${b.h} pixels, Electron's ${a.w}x${a.h}`);
else {
  let off = 0, first = "";
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    const p = a.at(x, y), q = b.at(x, y);
    if (p.some((v, i) => Math.abs(v - q[i]) > 2) && off++ === 0) first = `(${x}, ${y}) ${[...q]}, Electron ${[...p]}`;
  }
  if (off) problems.push(`${off} of ${a.w * a.h} pixels differ, the first at ${first}`);
}
console.log(problems.length ? `webgpu-page: FAILED (${out})\n${problems.join("\n")}` : `webgpu-page: ok, ${want.length} lines and ${a.w * a.h} pixels as in Electron at scale ${scale}`);
process.exit(problems.length ? 1 : 0);

/** The Electron host archive: SCRIPTW_ELECTRON_HOST_LIB, else the host pack's, else the checkout's build. */
function electronHostArchive() {
  if (process.env.SCRIPTW_ELECTRON_HOST_LIB) return process.env.SCRIPTW_ELECTRON_HOST_LIB;
  const manifest = process.env.SCRIPTW_HOST_PACK && path.join(process.env.SCRIPTW_HOST_PACK, "host-pack.json");
  const host = manifest && fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, "utf8")).electron?.archives?.host?.path : undefined;
  return host ? path.join(process.env.SCRIPTW_HOST_PACK, host) : path.join(repo, "native/host/target/release/libscriptc_electron_host.a");
}
