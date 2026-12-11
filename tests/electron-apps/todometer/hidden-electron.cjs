// Runs an Electron app's main process with nothing on the screen and nothing outside the run touched: its windows stay
// offscreen and hidden, dialogs answer from the environment, the shell, notifications and clipboard writes are printed,
// the protocol is not registered, electron-updater checks find nothing, and a second window the page opens is printed.
// run.mjs's Electron side.
//
//   HIDDEN_MAIN    the app's built main process (todometer: dist/main/index.cjs)
//   HIDDEN_APP     the app's folder (app.getAppPath())
//   HIDDEN_DIALOG_PATHS, HIDDEN_DIALOG_BUTTON   what open dialogs and message boxes answer, as the native host's
//                  DIALOG_PATHS and DIALOG_BUTTON test hooks do (paths joined by ":"; a button index)
//   STEPS          `<verb>[:<arg>]@<ms>` steps from the page's load, joined by ";" (run.mjs's scenarios)
const Module = require("module");
const electron = require("electron");
const { app, BrowserWindow, dialog } = electron;
process.on("uncaughtException", (e) => { console.log("[main error]", e && e.stack || e); app.exit(1); });
const button = process.env.HIDDEN_DIALOG_BUTTON, paths = process.env.HIDDEN_DIALOG_PATHS ? process.env.HIDDEN_DIALOG_PATHS.split(":") : null;
const answer = (o) => (button !== undefined ? Number(button) : o.cancelId ?? 0);
dialog.showErrorBox = (title, content) => console.log("[dialog error]", title, content);
dialog.showMessageBoxSync = (w, o) => { o = o ?? w; console.log("[dialog]", o.title); return answer(o); };
dialog.showMessageBox = async (w, o) => { o = o ?? w; console.log("[dialog]", o.title); return { response: answer(o), checkboxChecked: false }; };
dialog.showOpenDialogSync = () => paths ?? undefined;
dialog.showOpenDialog = async () => (paths ? { canceled: false, filePaths: paths } : { canceled: true, filePaths: [] });
dialog.showSaveDialogSync = () => undefined;
dialog.showSaveDialog = async () => ({ canceled: true });
electron.shell.openExternal = async (u) => console.log("[shell] openExternal", u);
electron.shell.showItemInFolder = (p) => console.log("[shell] showItemInFolder", p);
electron.clipboard.writeText = (t) => console.log("[clipboard]", JSON.stringify(t));
if (app.dock) app.dock.hide();
class EchoNotification {
  constructor(o = {}) { this.o = o; }
  static isSupported() { return true; }
  show() { console.log("[notification]", JSON.stringify(this.o.title), JSON.stringify(this.o.body)); }
  on() { return this; }
  once() { return this; }
  close() {}
}
if (process.env.HIDDEN_APP) app.getAppPath = () => process.env.HIDDEN_APP;
app.setAsDefaultProtocolClient = () => false;
let shown = null;
function steps(win) {
  const wc = win.webContents;
  try { wc.debugger.attach(); void wc.debugger.sendCommand("Emulation.setFocusEmulationEnabled", { enabled: true }); } catch {}
  wc.focus();
  for (const item of (process.env.STEPS ?? "").split(";")) {
    const m = /^(\w+)(?::([^]*))?@(\d+)ms$/.exec(item.trim());
    if (!m) continue;
    const [, verb, arg, ms] = m;
    setTimeout(async () => {
      const at = () => arg.split(",").map(Number);
      if (verb === "click") { const [x, y] = at(); wc.sendInputEvent({ type: "mouseMove", x, y }); wc.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 }); wc.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 }); }
      else if (verb === "ldown") { const [x, y] = at(); wc.sendInputEvent({ type: "mouseMove", x, y }); wc.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 }); }
      else if (verb === "move") { const [x, y] = at(); wc.sendInputEvent({ type: "mouseMove", x, y, modifiers: ["leftButtonDown"] }); }
      else if (verb === "lup") { const [x, y] = at(); wc.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 }); }
      // The wheel turned by notches at x, y (positive: toward the user, the page scrolling down), as the native host's
      // wheel step turns it.
      else if (verb === "wheel") { const [x, y, notches] = at(); wc.sendInputEvent({ type: "mouseMove", x, y }); wc.sendInputEvent({ type: "mouseWheel", x, y, deltaX: 0, deltaY: -100 * notches, wheelTicksX: 0, wheelTicksY: -notches, canScroll: true }); }
      else if (verb === "type") for (const ch of arg) wc.sendInputEvent({ type: "char", keyCode: ch });
      else if (verb === "key") {
        const keyCode = arg === "Space" ? " " : arg === "Enter" ? "Return" : arg;
        wc.sendInputEvent({ type: "keyDown", keyCode });
        if (keyCode.length === 1 || keyCode === "Return") wc.sendInputEvent({ type: "char", keyCode: keyCode === "Return" ? "\r" : keyCode });
        wc.sendInputEvent({ type: "keyUp", keyCode });
      }
      else if (verb === "clicktext") {
        const xy = await wc.executeJavaScript(`(() => { const want = ${JSON.stringify(arg)}.toLowerCase(); let best = null, area = Infinity; for (const el of document.querySelectorAll("body *")) { if ((el.textContent || "").toLowerCase().includes(want)) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.width * r.height < area) { area = r.width * r.height; best = [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; } } } return best; })()`);
        if (!xy) { console.log("[clicktext] not found", arg); return; }
        const [x, y] = xy;
        wc.sendInputEvent({ type: "mouseMove", x, y }); wc.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 }); wc.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
      }
      // A select's option, as the native host's `choose:` answers the next drop-down menu (its press follows there).
      else if (verb === "choose") console.log("[choose]", await wc.executeJavaScript(`(() => { const s = document.querySelector("select"); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set; set.call(s, s.options[${Number(arg)}].value); s.dispatchEvent(new Event("change", { bubbles: true })); return s.value; })()`));
      else if (verb === "closebutton") win.close();
      else if (verb === "reopen") app.emit("activate", { preventDefault() {} }, shown !== false);
      else if (verb === "facts") process.stdout.write(`@@HTML ${JSON.stringify(await wc.executeJavaScript("document.documentElement.outerHTML"))}\n`);
      else if (verb === "quit") app.exit(0);
    }, Number(ms));
  }
}
class Hidden extends BrowserWindow {
  constructor(options = {}) {
    super({ ...options, show: false, x: -10000, y: -10000, webPreferences: { ...(options.webPreferences ?? {}), offscreen: true } });
    // The page's clipboard writes are printed, never put on the system clipboard.
    this.webContents.on("did-finish-load", () => void this.webContents.executeJavaScript("navigator.clipboard.writeText = async (t) => console.log('[page-clipboard] ' + JSON.stringify(t)); undefined"));
    this.webContents.on("console-message", (e) => { if (e.message.startsWith("[page-clipboard] ")) console.log(e.message); });
    this.webContents.once("did-finish-load", () => steps(this));
    // A second window the page opens (window.open with no handler of the app's): printed, not opened. The native host
    // opens such a window's web address in the default browser (docs/electron-native.md), and run.mjs reads this line
    // as that open. An app that sets its own handler replaces this one.
    this.webContents.setWindowOpenHandler((d) => { console.log("[new-window]", d.url); return { action: "deny" }; });
  }
  show() { shown = true; console.log("[window] show"); }
  hide() { shown = false; console.log("[window] hide"); }
  showInactive() {}
  focus() {}
}
const patched = new Proxy(electron, { get: (t, k) => (k === "BrowserWindow" ? Hidden : k === "Notification" ? EchoNotification : t[k]) });
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === "electron") return patched;
  if (request === "electron-updater") return { autoUpdater: { on() {}, checkForUpdates: async () => null, checkForUpdatesAndNotify: async () => null } };
  return load.call(this, request, ...rest);
};
require(process.env.HIDDEN_MAIN);
