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
/** What timers, workers and the mouse print comes after the rest, by its first word: a busy machine moves these past each other.
 * The input's own cases (press-cancelled.js, right-press.js, shadow-dom.js's clicks: `shadow root ...`) print when the input comes, at fixed times
 * from the window's start, and the cases' own promises, timers and workers (promise-lists.js, shared-module-workers.js) when
 * a busy machine lets them: each keeps its own order, and neither is held to the other's. kept-ports.js's messages
 * (`kept ...`) arrive after timers a busy page runs late, and audio-constructor.js's play() settles after every
 * case's module has run, animations.js's animations finish a few frames on, intersections.js's observers report at frames (each observer a group: a browser calls them in no set order), and the main process's window open handler hears of new-windows.js's opens (`popup ...`) after the page's calls returned in Electron, during them natively, so each is a group of its own too. */
const LATER = /^(animation(?:-\w+)?|audio|intersection(?:-\w+)?|kept|message|popup|press|right|shadow(?= )|shared|timers|unhandled|window|worker)\b/;
const grouped = (text) => { const lines = text.split("\n"), word = (l) => LATER.exec(l)?.[1] ?? ""; return lines.map((l, i) => [word(l), i, l]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map((l) => l[2]).join("\n"); };
/** The page's console from stdout; `errors`, when given, gets stderr's text. */
const run = (exe, args, env = {}, errors = null) => new Promise((done) => {
  let out = "";
  const child = spawn(exe, args, { stdio: ["ignore", "pipe", errors ? "pipe" : "ignore"], env: { ...process.env, ...env } }), end = setTimeout(() => child.kill("SIGKILL"), 30_000);
  child.stdout.on("data", (d) => { out += d; });
  child.stderr?.on("data", (d) => { errors.text += d; });
  // Chrome's own advice on a canvas read back twice is no answer of the page's, and the native host prints an uncaught error on stderr.
  child.on("close", () => { clearTimeout(end); done(out.split("\n").map((l) => l.replace(/^@@PAGE /, "")).filter((l) => l !== "" && !l.startsWith("Canvas2D: ") && !l.startsWith("Uncaught ")).join("\n") + "\n"); });
});
/** SCRIPTC_HOST_TRACE_PAINT's lines on the native run's stderr: the window once, each injection posted, the input
 * dispatched and the frame after it, frame after frame while transition-frames.js's transition runs (300 ms), the
 * window idling between the steps without delaying the next one's frame, and the painter's Vello pool released while
 * still and painted with again. */
function paintTrace(text, steps) {
  const lines = text.split("\n").filter((l) => l.startsWith("paint-trace: ")).map((l) => l.slice(13).split(" "));
  const frames = lines.filter((l) => l[0] === "frame"), problems = [];
  if (lines.filter((l) => l[0] === "window").length !== 1) problems.push("no window line, or more than one");
  if (lines.filter((l) => l[0] === "post").length !== steps) problems.push(`${lines.filter((l) => l[0] === "post").length} posts for ${steps} injections`);
  if (lines.filter((l) => l[0] === "input" && l[2] === "pointer").length < steps) problems.push("fewer pointer inputs than injections");
  if (!frames.some((l) => l.includes("after"))) problems.push("no frame after an input");
  if (!frames.every((l) => l.at(-2) === "match" && /^\d+$/.test(l.at(-1)))) problems.push("a frame without its match count");
  const start = frames.find((l) => l.at(-1) === "1");
  const during = start ? frames.filter((l) => Number(l[1]) > Number(start[1]) && Number(l[1]) <= Number(start[1]) + 300).length : 0;
  // 60 Hz gives 18; a busy machine fewer. Before the window repainted while a transition ran: one or two.
  if (during < 6) problems.push(`${during} frames during the 300 ms transition`);
  // The window idles between the steps (its display link stopped), and an input posted while it idles is dispatched
  // within 50 ms and has a frame within 100 ms of its dispatch's end (a busy machine's margins; both come in the turn
  // that handles it). From the dispatch's end: press-while-busy.js keeps the page busy in a move's listener on purpose.
  if (!lines.some((l) => l[0] === "idle" && l[2] === "on")) problems.push("the window never idled");
  let idle = false, idlePosts = 0;
  for (const [i, l] of lines.entries()) {
    if (l[0] === "idle") idle = l[2] === "on";
    // Only the steps that are input to the page (not a Dock reopen, a close button or a capture).
    if (l[0] !== "post" || !idle || !/^(Click|ControlClick|ClickText|Mouse|Key|Chord|KeyHeld|Wheel)\b/.test(l[2])) continue;
    idlePosts++;
    const at = Number(l[1]), input = lines.slice(i).find((x) => x[0] === "input"), handled = lines.slice(i).find((x) => x[0] === "handled");
    if (!input || Number(input[1]) - at > 50) { problems.push(`the post at ${l[1]} while idle (${l.slice(2).join(" ")}) was not dispatched within 50 ms`); continue; }
    const next = handled && frames.find((f) => Number(f[1]) >= Number(handled[1]));
    if (!next || Number(next[1]) - Number(handled[1]) > 100) problems.push(`no frame within 100 ms of handling the post at ${l[1]} while idle (${l.slice(2).join(" ")})`);
  }
  if (!idlePosts) problems.push("no input was posted while the window idled");
  // Still for 250 ms (SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE's test stretch; 30 s otherwise), the window drops the document
  // painter's Vello pool: the page puts nothing of its own on the GPU. A later paint allocates the pool again and draws
  // (PAINTED reads the last frame's pixels, painted after).
  const released = lines.filter((l) => l[0] === "released");
  if (lines.some((l) => l[0] === "gpu-resident")) problems.push(`the page counted as GPU-resident (${lines.find((l) => l[0] === "gpu-resident").slice(2).join(" ")})`);
  if (!released.length || !released.every((l) => Number(l[2]) > 0)) problems.push("the painter's Vello pool was never released");
  else if (!frames.some((f) => f[3] === "paint" && Number(f[1]) > Number(released[0][1]))) problems.push("no paint after the Vello pool was released");
  return problems;
}
/** Mouse and key steps (SCRIPTC_HOST_INJECT's, page pixels, milliseconds from the page's ready marker, READY), after the
 * cases have run: press-cancelled.js's, shadow-dom.js's and keyboard-activation.js's; then a Dock click and the window's
 * close button. Both sides start the steps at the marker, which main.js sets once every case's module has run: counted
 * from the window's opening, the steps ran ahead of a page that started slowly (a machine that throttled the hidden run
 * took 3 s to the first frame) and their lines went missing. The cases' own timers count from their modules, as before. */
const READY = "html[data-cases-ready]";
const INPUT = "click:420,160@1000ms;click:420,220@1200ms;ldown:420,160@1400ms;move:424,164@1500ms;move:424,270@1600ms;lup:424,270@1700ms;click:420,270@2300ms;click:420,270@2400ms;click:690,30@2600ms;rdown:520,120@2800ms;rup:520,120@2900ms;ctrlclick:530,120@3000ms;key:Enter@4800ms;key:Space@4900ms;key:Tab@5000ms;reopen@6600ms;closebutton@7200ms";
/** The recording's main process: the page in a window that does not show, under the same steps. Its window's first
 * close (the page's window.close()) is kept and the window hidden, a Dock click (reopen in INPUT: Electron's app
 * `activate`, emitted here as macOS would) brings it back, and its close button (closebutton: win.close() here) closes
 * it, as app/src/main/index.ts does natively (shown here only in name: an offscreen window shows nothing). */
const RECORD = (steps) => `import { app, BrowserWindow } from "electron";
import { join } from "node:path";
app.dock?.hide();
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 900, height: 600, show: false, webPreferences: { contextIsolation: true, sandbox: false, offscreen: true, preload: join(import.meta.dirname, "../preload/index.cjs") } }), wc = win.webContents;
  let closes = 0;
  win.on("close", (event) => {
    closes += 1;
    if (closes === 1) { event.preventDefault(); win.hide(); process.stdout.write("@@PAGE window close kept " + event.defaultPrevented + "\\n"); }
    else process.stdout.write("@@PAGE window closes\\n");
  });
  app.on("activate", (_event, visible) => {
    process.stdout.write("@@PAGE window activate " + visible + "\\n");
    process.stdout.write("@@PAGE window shown\\n");
  });
  wc.setWindowOpenHandler((details) => {
    process.stdout.write("@@PAGE popup " + details.url + " " + JSON.stringify(details.frameName) + " " + details.disposition + " " + JSON.stringify(details.features) + "\\n");
    return { action: "deny" };
  });
  let buttons = [], last = null;
  wc.on("console-message", (event) => { process.stdout.write("@@PAGE " + event.message + "\\n"); });
  wc.debugger.attach();
  void wc.debugger.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true });
  wc.once("did-finish-load", async () => {
    wc.focus();
    // The steps start at the page's ready marker (READY), as SCRIPTC_HOST_INJECT_FROM starts the native run's.
    while (!(await wc.executeJavaScript(${JSON.stringify(`document.querySelector(${JSON.stringify(READY)}) !== null`)}))) await new Promise((r) => setTimeout(r, 5));
    for (const [, verb, x, y, ms] of ${JSON.stringify(steps)}.matchAll(/(\\w+):(\\d+),(\\d+)@(\\d+)ms/g)) setTimeout(() => {
      const at = { x: Number(x), y: Number(y) }, right = verb[0] === "r", held = verb === "ctrlclick" ? ["control"] : [];
      const button = { ...at, modifiers: held, button: right ? "right" : "left", clickCount: verb === "click" && last === x + y ? 2 : 1 };
      if (verb === "move") { wc.sendInputEvent({ type: "mouseMove", ...at, modifiers: buttons }); return; }
      if (!verb.endsWith("up")) { wc.sendInputEvent({ type: "mouseMove", ...at }); wc.sendInputEvent({ type: "mouseDown", ...button }); buttons = [right ? "rightButtonDown" : "leftButtonDown"]; }
      if (!verb.endsWith("down")) { wc.sendInputEvent({ type: "mouseUp", ...button }); buttons = []; }
      last = x + y;
    }, Number(ms));
    // A Dock click, as macOS reports one to Electron (the native run's reopen step).
    for (const [, ms] of ${JSON.stringify(steps)}.matchAll(/reopen@(\\d+)ms/g)) setTimeout(() => app.emit("activate", { preventDefault() {} }, false), Number(ms));
    // A click on the window's close button: its close, as win.close() asks for one (the native run's closebutton step).
    for (const [, ms] of ${JSON.stringify(steps)}.matchAll(/closebutton@(\\d+)ms/g)) setTimeout(() => win.close(), Number(ms));
    // A key pressed and released on the focused element (Enter, Space), with its character.
    for (const [, name, ms] of ${JSON.stringify(steps)}.matchAll(/key:(\\w+)@(\\d+)ms/g)) setTimeout(() => {
      const keyCode = name === "Space" ? " " : name;
      wc.sendInputEvent({ type: "keyDown", keyCode });
      wc.sendInputEvent({ type: "char", keyCode: name === "Enter" ? "\\r" : name === "Space" ? " " : keyCode });
      wc.sendInputEvent({ type: "keyUp", keyCode });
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
  writeFileSync(join(app, "src/renderer/main.js"), cases.map((c, i) => { writeFileSync(join(app, `src/renderer/name${i}.js`), `console.log("# ${c}");\n`); return `import "./name${i}.js";\nimport "./cases/${c}";\n`; }).join("") + `document.documentElement.setAttribute("data-cases-ready", "");\nsetTimeout(() => window.close(), 5500);\n`);
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(pkg, join(app, "node_modules/electron"));
  symlinkSync(dirname(require.resolve("@types/node/package.json", { paths: [join(here, "../..")] })), join(app, "node_modules/@types/node"));
  if (process.argv.includes("--record")) {
    mkdirSync(join(app, "out"));
    for (const d of ["main", "preload", "renderer"]) cpSync(join(app, "src", d), join(app, "out", d), { recursive: true });
    writeFileSync(join(app, "out/main/index.js"), RECORD(INPUT));
    writeFileSync(expected, await run(electron, [`--user-data-dir=${join(work, "user")}`, app]));
    rmSync(join(app, "out"), { recursive: true });
  }
  const { runElectronNativeGen } = await import(pathToFileURL(join(here, "../../packages/compiler/dist/index.js")).href);
  const deferred = [];
  const built = await runElectronNativeGen({ app, testHooks: true, compile: { experimentalTsNativeAny: true, projectLib: true, smallCode: process.argv.includes("--small"), partial: false, onDeferred: (d) => deferred.push(...d) } }, { log: () => {} });
  const picture = join(work, "page.png"), errors = { text: "" };
  const got = await run(built.executable, [], { SCRIPTC_HOST_CAPTURE: picture, SCRIPTC_HOST_INJECT: INPUT, SCRIPTC_HOST_INJECT_FROM: READY, SCRIPTC_HOST_BACKGROUND: "1", SCRIPTC_HOST_TRACE_PAINT: "#growing-bar.grown", SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE: "250", SCRIPTW_ELECTRON_HOST_SHELL: "echo" }, errors);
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
  // UNTYPED_PAGE_STDERR=<file> keeps the native run's stderr (the paint trace) for a look.
  if (process.env.UNTYPED_PAGE_STDERR) writeFileSync(process.env.UNTYPED_PAGE_STDERR, errors.text);
  if (process.platform === "darwin") for (const p of paintTrace(errors.text, INPUT.split(";").length)) { bad++; console.log(`FAIL paint trace: ${p}`); }
  if (!existsSync(picture)) { bad++; console.log("no picture of the page"); }
  else for (const at of [painted(picture)]) for (const [x, y, color, off] of PAINTED) if (!near(at(x, y), color, off)) { bad++; console.log(`FAIL painted at ${x},${y}: want ${color}, got ${at(x, y)}`); }
  console.log(bad ? `${bad} differences` : `${cases.length} cases match Electron`);
  code = bad ? 1 : 0;
} finally { rmSync(work, { recursive: true, force: true }); }
process.exit(code);
