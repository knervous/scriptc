import { app, BrowserWindow } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 900, height: 600, show: true, webPreferences: { contextIsolation: true, sandbox: false } });
  win.webContents.on("console-message", (event) => { process.stdout.write(`@@PAGE ${event.message}\n`); });
  void win.loadFile(join(here, "../renderer/index.html"));
});
app.on("window-all-closed", () => app.quit());
