// The window's preload (sandboxed, context-isolated): the versions to show, and the MessagePort to the utility
// process, handed on to the page. The page never reaches Node or the main process otherwise.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("app", { versions: { electron: process.versions.electron, chrome: process.versions.chrome, v8: process.versions.v8, node: process.versions.node } });
ipcRenderer.on("compute-port", (e) => window.postMessage("compute-port", "*", e.ports));
