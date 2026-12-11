// The React-DOM ladder: each rung in react-app/src/renderer/rungs is a small React 19 app (createRoot, state and clicks,
// effects, forms, a keyed list, context, a portal, refs, StrictMode, the scheduler and transitions, the JSX runtime,
// Suspense). All of them run in one native Electron executable (project-gen --electron --native, which picks npm React
// DOM with the typed scheduler, as for an app's own node_modules), and the page's console is compared with
// react-expected.txt, which hidden Electron wrote from the same files bundled by esbuild (NODE_ENV production, as
// project-gen defines it). Exits 1 on a difference, a refusal, or a statement put off until run time.
//
// usage: node tests/untyped-page/react.mjs --electron=<binary> --node-modules=<dir> [--record [--record-only]] [--keep]   (after pnpm build)
//   --node-modules: a node_modules with react, react-dom and scheduler (the ladder was recorded with React and React DOM
//   19.2.4, scheduler 0.27.0); REACT_NODE_MODULES also works. The host archive, the LLVM pack and the runtime pack as
//   for tests/electron-gen/run-native.mjs. --keep: the work folder stays (its path is printed), with the executable.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

process.env.SCRIPTC_EXPERIMENT_LLVM_NATIVE_ANY = "1";
process.env.ELECTRON_DISABLE_SECURITY_WARNINGS = "1";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const modules = arg("node-modules") ?? process.env.REACT_NODE_MODULES;
const PACKAGES = ["react", "react-dom", "scheduler"];
if (!modules || PACKAGES.some((name) => !existsSync(join(modules, name, "package.json")))) {
  console.error("untyped-page react: no React (--node-modules=<dir> or REACT_NODE_MODULES: a node_modules with react, react-dom and scheduler)");
  process.exit(2);
}
const versions = PACKAGES.map((name) => `${name} ${JSON.parse(readFileSync(join(modules, name, "package.json"), "utf8")).version}`).join(", ");
const record = process.argv.includes("--record");
const electron = arg("electron") ?? process.env.ELECTRON ?? (() => { try { return require("electron"); } catch { return null; } })();
if (typeof electron !== "string") { console.error("untyped-page react: no electron binary (--electron=<binary>, ELECTRON, or the electron package through NODE_PATH)"); process.exit(2); }
let pkg = dirname(electron);
while (!readdirSync(pkg).includes("package.json") || JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")).name !== "electron") pkg = dirname(pkg);
const work = mkdtempSync(join(tmpdir(), "scriptw-untyped-page-react-")), app = join(work, "app"), expected = join(here, "react-expected.txt");
const run = (exe, args, env = {}) => new Promise((done) => {
  let out = "";
  const child = spawn(exe, args, { stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, ...env } }), end = setTimeout(() => child.kill("SIGKILL"), 60_000);
  child.stdout.on("data", (d) => { out += d; });
  child.on("close", () => { clearTimeout(end); done(out.split("\n").map((l) => l.replace(/^@@PAGE /, "")).filter((l) => l !== "" && !l.startsWith("Uncaught ")).join("\n") + "\n"); });
});
/** The recording's main process: the page in a window that does not show. */
const RECORD = `import { app, BrowserWindow } from "electron";
import { join } from "node:path";
app.dock?.hide();
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 900, height: 600, show: false, webPreferences: { contextIsolation: true, sandbox: false, offscreen: true } });
  win.webContents.on("console-message", (event) => { process.stdout.write("@@PAGE " + event.message + "\\n"); });
  void win.loadFile(join(import.meta.dirname, "../renderer/index.html"));
});
app.on("window-all-closed", () => app.quit());
`;
let code = 1;
try {
  cpSync(join(here, "react-app"), app, { recursive: true });
  for (const name of PACKAGES) cpSync(join(modules, name), join(app, "node_modules", name), { recursive: true, dereference: true });
  const rungs = readdirSync(join(app, "src/renderer/rungs")).filter((f) => f.endsWith(".js")).sort();
  writeFileSync(join(app, "src/renderer/main.js"), `import { climb } from "./ladder.js";\n${rungs.map((r) => `import "./rungs/${r}";\n`).join("")}` +
    `climb().then(() => { console.log("# done"); setTimeout(() => window.close(), 100); });\n`);
  mkdirSync(join(app, "node_modules/@types"), { recursive: true });
  symlinkSync(pkg, join(app, "node_modules/electron"));
  symlinkSync(dirname(require.resolve("@types/node/package.json", { paths: [join(here, "../..")] })), join(app, "node_modules/@types/node"));
  if (record) {
    // The workspace's esbuild (a dependency of a dependency: pnpm keeps it under .pnpm/node_modules).
    const esbuild = require(require.resolve("esbuild", { paths: [join(here, "../.."), join(here, "../../node_modules/.pnpm/node_modules")] }));
    mkdirSync(join(app, "out/main"), { recursive: true });
    await esbuild.build({ entryPoints: [join(app, "src/renderer/main.js")], bundle: true, format: "esm", platform: "browser", outfile: join(app, "out/renderer/main.js"),
      define: { "process.env.NODE_ENV": JSON.stringify("production") }, logLevel: "warning" });
    cpSync(join(app, "src/renderer/index.html"), join(app, "out/renderer/index.html"));
    writeFileSync(join(app, "out/main/index.js"), RECORD);
    writeFileSync(expected, `# recorded with ${versions}\n` + await run(electron, [`--user-data-dir=${join(work, "user")}`, app]));
    rmSync(join(app, "out"), { recursive: true });
    if (process.argv.includes("--record-only")) { console.log(`recorded ${expected}`); process.exit(0); }
  }
  const { runElectronNativeGen } = await import(pathToFileURL(join(here, "../../packages/compiler/dist/index.js")).href);
  const deferred = [];
  const built = await runElectronNativeGen({ app, testHooks: true, compile: { experimentalTsNativeAny: true, projectLib: true, partial: false, onDeferred: (d) => deferred.push(...d) } }, { log: () => {} });
  const got = `# recorded with ${versions}\n` + await run(built.executable, [`--user-data-dir=${join(work, "native-user")}`], { SCRIPTC_HOST_BACKGROUND: "1", SCRIPTC_HOST_PASTEBOARD: "scriptw-untyped-page-react" });
  let bad = deferred.length;
  for (const d of deferred) console.log(`deferred ${d.code} ${d.message}`);
  const want = readFileSync(expected, "utf8");
  if (got !== want) {
    bad++;
    writeFileSync(join(work, "want.txt"), want);
    writeFileSync(join(work, "got.txt"), got);
    console.log(spawnSync("diff", ["-U1", join(work, "want.txt"), join(work, "got.txt")], { encoding: "utf8" }).stdout);
  }
  console.log(bad ? `${bad} differences` : `${rungs.length} rungs match Electron (${versions})`);
  code = bad ? 1 : 0;
} finally { if (process.argv.includes("--keep")) console.log(`kept ${work}`); else rmSync(work, { recursive: true, force: true }); }
process.exit(code);
