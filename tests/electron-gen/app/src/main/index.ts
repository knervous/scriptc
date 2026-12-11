// An electron-vite style layout: out/main/index.js loads ../preload/index.js, ../worker/index.cjs, a worker thread,
// and the page at out/renderer/index.html under the app's root.
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, Notification, powerMonitor, protocol, shell, utilityProcess } from "electron";
import { Worker } from "node:worker_threads";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { open, type Connection } from "egen-pool";
// A module the page imports too, which reaches for the window when it is loaded (here, before any page is).
import "../shared/early";

const smoke = process.argv.includes("--smoke");
// The platform's panels and opener, answered ahead (run-native.mjs only: Electron would show them).
const panels = process.argv.includes("--panels");
// The page served by the egen: handler (loadURL) instead of read from its file (loadFile).
const schemePage = process.argv.includes("--scheme-page");
const TYPES: Record<string, string> = { html: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", cjs: "text/javascript", wasm: "application/wasm" };
protocol.registerSchemesAsPrivileged([{ scheme: "egen", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
// Set before any window: the page's navigator reports it. It also tells the page that it is native (run-native.mjs).
app.userAgentFallback = `${app.userAgentFallback}${process.env.EGEN_NATIVE ? " EgenNative/1" : ""} EgenAgent/1`;
// Electron's main process is Node: it has no window or document (the native build makes them absent in the main
// process's own modules, as in Node).
const world = [typeof window, typeof document, (() => { try { return String(document.title); } catch (e) { return (e as Error).name; } })()].join(" ");

// An exception nothing catches at load, at the top level or in the ready turn (run-native.mjs only): the process
// prints it and exits 1 instead of staying up.
if (process.argv.includes("--throw-at-load")) throw new Error("egen thrown at load");

// One instance per userData (run-native.mjs only): the first holds the lock and hears the second's argv, working
// directory and data; the second is answered false and quits.
const singleInstance = process.argv.includes("--single-instance");
if (singleInstance) {
  const got = app.requestSingleInstanceLock({ from: "egen" });
  process.stdout.write(`@@LOCK ${got} ${app.hasSingleInstanceLock()}\n`);
  if (!got) app.quit();
  else app.on("second-instance", (_event, argv, cwd, data) => {
    process.stdout.write(`@@SECOND ${JSON.stringify({ args: argv.slice(1), cwd, data })}\n`);
    app.releaseSingleInstanceLock();
    process.stdout.write(`@@RELEASED ${app.hasSingleInstanceLock()}\n`);
    app.quit();
  });
}

export function score(text: string): number {
  let s = 0;
  for (let i = 0; i < text.length; i++) s = (s * 31 + text.charCodeAt(i) * (i % 7 + 1)) >>> 0;
  return s % 100000;
}

app.whenReady().then(async () => {
  if (process.argv.includes("--reject-when-ready")) throw new TypeError("egen rejected when ready");
  if (singleInstance) return;
  // The page's fetch() of egen: URLs, answered here: the request's method, URL and JSON body, a status, and headers set
  // on the Response after it was made.
  protocol.handle("egen", async (request) => {
    const url = new URL(request.url);
    // egen://app/<path>: the app's own files, as a packaged app serves its pages.
    if (url.host === "app") {
      const file = join(app.getAppPath(), decodeURIComponent(url.pathname));
      try {
        // A stylesheet that comes late: the page's module script still runs after it, as it does in a browser.
        if (file.endsWith(".css")) await new Promise((later) => setTimeout(later, 300));
        return new Response(await readFile(file), { headers: { "Content-Type": TYPES[file.split(".").pop() ?? ""] ?? "application/octet-stream" } });
      } catch {
        return new Response("not found", { status: 404 });
      }
    }
    const body = request.method === "POST" ? await request.json() as { n: number } : { n: 0 };
    const response = new Response(JSON.stringify({ host: url.host, path: url.pathname, method: request.method, n: body.n * 21 }), { status: 201, headers: { "Content-Type": "application/json" } });
    response.headers.set("Access-Control-Allow-Origin", "*");
    response.headers.set("Access-Control-Expose-Headers", "X-Egen");
    response.headers.set("X-Egen", "served");
    return response;
  });
  let frame = "";
  const worker = utilityProcess.fork(fileURLToPath(new URL("../worker/index.cjs", import.meta.url)), [], { serviceName: "egen2 worker" });
  const thread = new Worker(new URL("../thread/index.js", import.meta.url));
  // Two messages the page sends at once are two tasks: the microtasks the first one's listener queues run before the
  // second's listener does (Node's checkpoint after a native callback).
  const ticks: string[] = [];
  ipcMain.on("tick", (_event, n: number) => {
    ticks.push(`tick ${n}`);
    void Promise.resolve().then(() => ticks.push(`tick ${n} then`));
  });
  ipcMain.handle("score", (event, text: string) => {
    frame = `${event.senderFrame?.url.split(":")[0]} ${event.senderFrame?.origin} ${event.senderFrame?.parent === null}`;
    return score(text);
  });
  ipcMain.handle("letters", (_event, text: string) => new Promise((resolve) => {
    worker.once("message", resolve);
    worker.postMessage(text);
  }));
  ipcMain.handle("words", (_event, text: string) => new Promise((resolve) => {
    thread.once("message", resolve);
    thread.postMessage(text);
  }));
  const win = new BrowserWindow({ show: !smoke, width: 640, height: 420, webPreferences: { preload: fileURLToPath(new URL("../preload/index.js", import.meta.url)), sandbox: true, contextIsolation: true } });
  const opened: string[] = [];
  win.webContents.setWindowOpenHandler(({ url }) => {
    opened.push(url);
    if (panels) void shell.openExternal(url);
    return { action: "deny" };
  });
  if (schemePage) await win.loadURL("egen://app/out/renderer/index.html");
  else await win.loadFile(join(app.getAppPath(), "out/renderer/index.html"));
  if (smoke) {
    // The page's compiled module defines window.smoke once its Wasm is instantiated, which can finish after the load
    // event (a fresh --user-data-dir has no code cache): wait for the flag it sets then.
    for (;;) {
      const ready: unknown = await win.webContents.executeJavaScript("window.smokeReady");
      if (ready === true) break;
      await new Promise((done) => setTimeout(done, 20));
    }
    const result = await win.webContents.executeJavaScript("window.smoke()");
    process.stdout.write(`@@SMOKE ${JSON.stringify({ shown: result.shown, versions: result.versions })}\n`);
    // The host's services the page used: the user agent, a scheme's handler, window.open; and the IPC event's frame.
    const ua = String(result.ua).endsWith(" EgenAgent/1") && app.userAgentFallback.endsWith(" EgenAgent/1");
    process.stdout.write(`@@HOST ${JSON.stringify({ ua, answer: result.answer, popup: result.popup, opened, frame, styled: result.styled, untyped: `${result.untyped} ${basename(import.meta.dirname)} ${Buffer.byteLength(result.untyped && "héllo")}`, schema: result.schema, handled: result.handled, location: result.location, navigated: result.navigated, stored: result.stored, copied: result.copied, reflected: result.reflected, helped: result.helped, userData: app.getPath("userData"), ticks: ticks.join(", ") })}\n`);
    if (panels) {
      const picked = await dialog.showOpenDialog(win, { title: "Pick", properties: ["openFile", "multiSelections"], filters: [{ name: "Text", extensions: ["txt"] }] });
      const saved = await dialog.showSaveDialog({ defaultPath: "out.txt" });
      const box = await dialog.showMessageBox(win, { type: "question", message: "Which?", buttons: ["One", "Two"], checkboxLabel: "Remember" });
      shell.showItemInFolder(join(tmpdir(), "egen-shown"));
      await shell.openExternal("https://example.invalid/external");
      // The application menu, the clipboard (a private one), the page's zoom, a notification (echoed) and the idle state.
      Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: "Egen", submenu: [{ id: "egen-check", label: "Check", type: "checkbox", checked: true, accelerator: "CommandOrControl+E" }, { type: "separator" }, { role: "quit" }] }, { role: "editMenu" }]));
      const bar = Menu.getApplicationMenu();
      // Electron 44's clipboard answers promises (earlier ones answer at once; await takes either).
      await clipboard.writeText("egen clip");
      const copied = await clipboard.readText();
      win.webContents.setZoomLevel(1);
      const notice = new Notification({ title: "Egen", body: "noticed" });
      const noticed = await new Promise<boolean>((done) => {
        notice.once("show", () => done(true));
        notice.show();
      });
      const desktop = [bar?.items.length, bar?.getMenuItemById("egen-check")?.checked, copied, win.webContents.getZoomLevel(), Notification.isSupported(), noticed, ["active", "idle", "locked"].includes(powerMonitor.getSystemIdleState(60))];
      process.stdout.write(`@@PANELS ${JSON.stringify({ picked: picked.filePaths, canceled: picked.canceled, saved: saved.filePath ?? "", box: [box.response, box.checkboxChecked], desktop })}\n`);
    }
    // Node's own modules: the page's text through a file and back, and its digest.
    const dir = mkdtempSync(join(tmpdir(), "egen-"));
    await writeFile(join(dir, "shown.txt"), String(result.shown));
    const back = await readFile(join(dir, "shown.txt"), "utf8");
    rmSync(dir, { recursive: true, force: true });
    process.stdout.write(`@@FILES ${createHash("sha256").update(back).digest("hex")}\n`);
    process.stdout.write(`@@WORLD ${world}\n`);
    // node:sqlite (the host's, over the system's SQLite): a table, named and anonymous parameters, a transaction's
    // rollback, a blob, and an error's code.
    const sql = new DatabaseSync(":memory:");
    sql.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT UNIQUE, data BLOB)");
    const put = sql.prepare("INSERT INTO t (name, data) VALUES ($name, ?)");
    const first = put.run({ name: "a" }, new Uint8Array([1, 2]));
    put.run({ name: "b" }, null);
    sql.exec("BEGIN");
    put.run({ name: "c" }, null);
    sql.exec("ROLLBACK");
    let refused = "";
    try {
      put.run({ name: "a" }, null);
    } catch (e) {
      refused = String((e as { code?: unknown }).code);
    }
    const rows = sql.prepare("SELECT id, name, data IS NULL AS empty FROM t ORDER BY id").all().map((r) => `${r["id"]}:${r["name"]}:${r["empty"]}`);
    const blob = sql.prepare("SELECT data FROM t WHERE id = 1").get()?.["data"];
    const bytes = blob instanceof Uint8Array ? [...blob].join("+") : `not a Uint8Array (${typeof blob})`;
    process.stdout.write(`@@SQLITE ${JSON.stringify({ first: [first.changes, first.lastInsertRowid], rows, bytes, refused, open: sql.isOpen })}\n`);
    sql.close();
    // An npm package's values in a partial record: Object.values lists the connections opened, not the slot left unset.
    const pool: Partial<Record<"first" | "second" | "third", Connection>> = {};
    pool.first = open("first");
    pool.third = open("third");
    const connections = Object.values(pool);
    await Promise.all(connections.map((c) => c?.end({ timeout: 2 })));
    process.stdout.write(`@@POOL ${connections.length} ${connections.map((c) => c?.name).join(",")} ${connections[0]?.platform === process.platform} ${connections[0]?.fsValues} ${connections[0]?.fsAsync}\n`);
    worker.kill();
    await thread.terminate();
    app.quit();
  }
});
app.on("window-all-closed", () => app.quit());
