// The window's preload: one API exposed at once, and one once Electron has loaded the preload (`process.once("loaded")`,
// as todometer exposes its whole API). The host objects' methods read as values are functions, as in Electron.
// preload-loaded.js reads both.
const { contextBridge, ipcRenderer } = require("electron");
const methods = [contextBridge.exposeInMainWorld, ipcRenderer.send, ipcRenderer.invoke, ipcRenderer.on, process.once].map((m) => typeof m).join(",");
contextBridge.exposeInMainWorld("preloadNow", { ran: true, methods, absent: typeof ipcRenderer.nothing });
process.once("loaded", () => contextBridge.exposeInMainWorld("preloadLoaded", { loaded: true }));
