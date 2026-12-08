// The sandboxed preload of ipc.cjs's window: ipcRenderer.invoke through contextBridge (the way a secure app reaches
// its main process), and the MessagePort to the utility process handed on to the page.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("bench", { echo: (data) => ipcRenderer.invoke("bench:echo", data) });
ipcRenderer.on("bench:port", (e) => window.postMessage("bench:port", "*", e.ports));
