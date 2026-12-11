// electron-updater's port (packages/compiler/ports/electron-updater), as a native build's main process uses it: the
// updater is inactive, so checkForUpdates and checkForUpdatesAndNotify resolve null and emit nothing, as electron-updater
// does when the app is not packaged (nothing prints at start; "Check for Updates…" finds nothing to show). The .out file
// beside it pins that behavior (Node runs the port itself, so it alone would only compare the two builds of it).
import { autoUpdater } from "../../../packages/compiler/ports/electron-updater/index.ts";

const events: string[] = [];
autoUpdater.on("error", () => events.push("error"));
autoUpdater.on("checking-for-update", () => events.push("checking-for-update"));
autoUpdater.on("update-available", () => events.push("update-available"));
autoUpdater.on("update-not-available", () => events.push("update-not-available"));
const result = await autoUpdater.checkForUpdates();
const notified = await autoUpdater.checkForUpdatesAndNotify();
await new Promise((resolve) => setTimeout(resolve, 10));
console.log(result, notified, events.length, autoUpdater.isUpdaterActive());
const download = await autoUpdater.downloadUpdate().then(() => "downloaded", (e: Error) => e.message);
console.log(download);
