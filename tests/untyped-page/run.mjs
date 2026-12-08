// The DOM as untyped JavaScript uses it, on the native page: every file in app/src/renderer/cases runs in one native
// Electron executable (project-gen --electron --native), and the page's console is compared with expected.txt, which
// Electron wrote. The mouse steps in INPUT go to both as real input. Exits 1 on a difference, a refusal, or a statement put off until run time.
//
// usage: node tests/untyped-page/run.mjs [--small] [--record --electron=<binary>]   (after pnpm build)
//   --small: compiled for size (`smallCode`), so on Linux equal functions fold where clang finds lld.
//   The host archive, the LLVM pack and the runtime pack as for tests/electron-gen/run-native.mjs.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";

process.env.SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY = "1";
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = "1";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const electron = arg("electron") ?? process.env.ELECTRON ?? (() => { try { return require("electron"); } catch { return null; } })();
if (typeof electron !== "string") { console.error("untyped-page: no electron binary (--electron=<binary>, ELECTRON, or the electron package through NODE_PATH)"); process.exit(2); }
let pkg = dirname(electron);
while (!readdirSync(pkg).includes("package.json") || JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")).name !== "electron") pkg = dirname(pkg);
const work = mkdtempSync(join(tmpdir(), "scriptw-untyped-page-")), app = join(work, "app"), expected = join(here, "expected.txt");
/** What the native window painted at x, y (page pixels): svg-background.js's tiles, a 20 by 10 one whose left half is red, on blue, and a green outline inside a red box; scrolled-texts.js's blue lines; shadow-dom.js's two items and their host. */
const PAINTED = [[5, 35, "ff0000"], [15, 35, "0000ff"], [45, 35, "ff0000"], [85, 35, "ff0000"], [95, 35, "0000ff"], [5, 15, "0000ff"], [121, 20, "00ff00"], [140, 20, "ff0000"], [200, 10, "0000ff"], [260, 10, "0000ff"], [690, 12, "0000ff"], [690, 32, "00ff00"], [690, 52, "fafafa"],
  [725, 30, "ff0000"], [726, 30, "ffffff"], [758, 30, "0000ff"], [757, 30, "ffffff"], [762, 8, "0000ff"], [854, 30, "d0d0d0", 6], [880, 30, "0d0d0d", 7]];
/** Whether two colors are the same, or every channel is at most `off` away. */
const near = (a, b, off = 0) => a === b || [0, 2, 4].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= off);
function painted(file) {
  const png = readFileSync(file), width = png.readUInt32BE(16), height = png.readUInt32BE(20), size = png[25] === 6 ? 4 : 3, data = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString("latin1", at + 4, at + 8) === "IDAT") data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(data)), row = width * size, px = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) for (let x = 0, f = raw[y * (row + 1)]; x < row; x++) {
    const a = x >= size ? px[y * row + x - size] : 0, b = y ? px[(y - 1) * row + x] : 0, c = x >= size && y ? px[(y - 1) * row + x - size] : 0;
    const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
    px[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
  }
  const scale = width / 900;
  return (x, y) => px.toString("hex", Math.floor(y * scale) * row + Math.floor(x * scale) * size, Math.floor(y * scale) * row + Math.floor(x * scale) * size + 3);
}
/** What timers, workers and the mouse print comes after the rest, by its first word: a busy machine moves these past each other. */
const LATER = /^(message|press|timers|unhandled|worker)\b/;
const grouped = (text) => { const lines = text.split("\n"), word = (l) => LATER.exec(l)?.[1] ?? ""; return lines.map((l, i) => [word(l), i, l]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map((l) => l[2]).join("\n"); };
const run = (exe, args, env = {}) => new Promise((done) => {
  let out = "";
  const child = spawn(exe, args, { stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, ...env } }), end = setTimeout(() => child.kill("SIGKILL"), 30_000);
  child.stdout.on("data", (d) => { out += d; });
  // Chrome's own advice on a canvas read back twice is no answer of the page's, and the native host prints an uncaught error on stderr.
  child.on("close", () => { clearTimeout(end); done(out.split("\n").map((l) => l.replace(/^@@PAGE /, "")).filter((l) => l !== "" && !l.startsWith("Canvas2D: ") && !l.startsWith("Uncaught ")).join("\n") + "\n"); });
});
/** Mouse steps (SCRIPTC_HOST_INJECT's, page pixels, milliseconds), after the cases have run: press-cancelled.js's and shadow-dom.js's. */
const INPUT = "click:420,160@1000ms;click:420,220@1200ms;ldown:420,160@1400ms;move:424,164@1500ms;move:424,270@1600ms;lup:424,270@1700ms;click:420,270@2300ms;click:420,270@2400ms;click:690,30@2600ms;rdown:520,120@2800ms;rup:520,120@2900ms;ctrlclick:530,120@3000ms";
/** The recording's main process: the page in a window that does not show, under the same steps. */
const RECORD = (steps) => `import { app, BrowserWindow } from "electron";
import { join } from "node:path";
app.dock?.hide();
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 900, height: 600, show: false, webPreferences: { contextIsolation: true, sandbox: false, offscreen: true } }), wc = win.webContents;
  let buttons = [], last = null;
  wc.on("console-message", (event) => { process.stdout.write("@@PAGE " + event.message + "\\n"); });
  wc.debugger.attach();
  void wc.debugger.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
  wc.once("did-finish-load", () => {
    wc.focus();
    for (const [, verb, x, y, ms] of ${JSON.stringify(steps)}.matchAll(/(\\w+):(\\d+),(\\d+)@(\\d+)ms/g)) setTimeout(() => {
      const at = { x: Number(x), y: Number(y) }, right = verb[0] === "r", held = verb === "ctrlclick" ? ["control"] : [];
      const button = { ...at, modifiers: held, button: right ? "right" : "left", clickCount: verb === "click" && last === x + y ? 2 : 1 };
      if (verb === "move") { wc.sendInputEvent({ type: "mouseMove", ...at, modifiers: buttons }); return; }
      if (!verb.endsWith("up")) { wc.sendInputEvent({ type: "mouseMove", ...at }); wc.sendInputEvent({ type: "mouseDown", ...button }); buttons = [right ? "rightButtonDown" : "leftButtonDown"]; }
      if (!verb.endsWith("down")) { wc.sendInputEvent({ type: "mouseUp", ...button }); buttons = []; }
      last = x + y;
    }, Number(ms));
  });
  void win.loadFile(join(import.meta.dirname, "../renderer/index.html"));
});
app.on("window-all-closed", () => app.quit());
`;
let code = 1;
try {
  cpSync(join(here, "app"), app, { recursive: true });
  const cases = readdirSync(join(app, "src/renderer/cases")).sort();
  writeFileSync(join(app, "src/renderer/main.js"), cases.map((c, i) => { writeFileSync(join(app, `src/renderer/name${i}.js`), `console.log("# ${c}");\n`); return `import "./name${i}.js";\nimport "./cases/${c}";\n`; }).join("") + "setTimeout(() => window.close(), 3400);\n");
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(pkg, join(app, "node_modules/electron"));
  symlinkSync(dirname(require.resolve("@types/node/package.json", { paths: [join(here, "../..")] })), join(app, "node_modules/@types/node"));
  if (process.argv.includes("--record")) {
    mkdirSync(join(app, "out"));
    for (const d of ["main", "renderer"]) cpSync(join(app, "src", d), join(app, "out", d), { recursive: true });
    writeFileSync(join(app, "out/main/index.js"), RECORD(INPUT));
    writeFileSync(expected, await run(electron, [`--user-data-dir=${join(work, "user")}`, app]));
    rmSync(join(app, "out"), { recursive: true });
  }
  const { runElectronNativeGen } = await import(pathToFileURL(join(here, "../../packages/compiler/dist/index.js")).href);
  const deferred = [];
  const built = await runElectronNativeGen({ app, testHooks: true, compile: { experimentalTsNativeAny: true, projectLib: true, smallCode: process.argv.includes("--small"), partial: false, onDeferred: (d) => deferred.push(...d) } }, { log: () => {} });
  const picture = join(work, "page.png"), got = await run(built.executable, [], { SCRIPTC_HOST_CAPTURE: picture, SCRIPTC_HOST_INJECT: INPUT, SCRIPTC_HOST_BACKGROUND: "1" });
  // custom-elements.js extends HTMLElement, which is deferred by design: the case shows the statement throwing.
  const unexpected = deferred.filter((d) => !d.message.includes("extending classes not declared in the program ('HTMLElement')"));
  let bad = unexpected.length;
  for (const d of unexpected) console.log(`deferred ${d.code} ${d.message}`);
  const want = grouped(readFileSync(expected, "utf8")), mine = grouped(got);
  if (mine !== want) {
    bad++;
    writeFileSync(join(work, "want.txt"), want);
    writeFileSync(join(work, "got.txt"), mine);
    console.log(spawnSync("diff", ["-U2", join(work, "want.txt"), join(work, "got.txt")], { encoding: "utf8" }).stdout);
  }
  if (!existsSync(picture)) { bad++; console.log("no picture of the page"); }
  else for (const at of [painted(picture)]) for (const [x, y, color, off] of PAINTED) if (!near(at(x, y), color, off)) { bad++; console.log(`FAIL painted at ${x},${y}: want ${color}, got ${at(x, y)}`); }
  console.log(bad ? `${bad} differences` : `${cases.length} cases match Electron`);
  code = bad ? 1 : 0;
} finally { rmSync(work, { recursive: true, force: true }); }
process.exit(code);
