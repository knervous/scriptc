import { contextBridge, ipcRenderer } from "electron";

// A typed wrapper over invoke, as preloads often write one: the rest arguments pass through as a spread.
function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args);
}

contextBridge.exposeInMainWorld("egen", {
  score: (text: string): Promise<number> => invoke<number>("score", text),
  letters: (text: string): Promise<Record<string, number>> => ipcRenderer.invoke("letters", text),
  words: (text: string): Promise<string[]> => ipcRenderer.invoke("words", text),
  ticks: (): void => {
    ipcRenderer.send("tick", 1);
    ipcRenderer.send("tick", 2);
  },
  versions: `electron ${process.versions.electron}, chrome ${process.versions.chrome}, node ${process.versions.node} (${process.version})`,
});
