import { app, BrowserWindow } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
app.whenReady().then(() => {
  const win = new BrowserWindow({ width: 900, height: 600, show: true, webPreferences: { contextIsolation: true, sandbox: false, preload: join(here, "../preload/index.cjs") } });
  win.webContents.on("console-message", (event) => { process.stdout.write(`@@PAGE ${event.message}\n`); });
  // The page's window.close() is kept the first time, and the window hidden, as an app that lives on in the Dock does
  // (todometer); a Dock click (app `activate`, run.mjs's reopen step) shows it again, and its close button (closebutton)
  // closes it.
  let closes = 0;
  win.on("close", (event) => {
    closes += 1;
    if (closes === 1) {
      event.preventDefault();
      win.hide();
      process.stdout.write(`@@PAGE window close kept ${event.defaultPrevented}\n`);
    } else process.stdout.write("@@PAGE window closes\n");
  });
  app.on("activate", (_event, visible) => {
    process.stdout.write(`@@PAGE window activate ${visible}\n`);
    win.show();
    process.stdout.write("@@PAGE window shown\n");
  });
  // new-windows.js's window.open calls and new-window links: each printed, none opened.
  win.webContents.setWindowOpenHandler((details) => {
    process.stdout.write(`@@PAGE popup ${details.url} ${JSON.stringify(details.frameName)} ${details.disposition} ${JSON.stringify(details.features)}\n`);
    return { action: "deny" };
  });
  void win.loadFile(join(here, "../renderer/index.html"));
});
app.on("window-all-closed", () => app.quit());
