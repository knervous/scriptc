// Imported by the main process and by the page. In Electron each has its own copy, and the main process's finds no
// window. Natively the two are one module, the page's, which keeps the window and runs first in the main process: a
// listener added then, before any page is loaded, must not keep the page from its own document (run-native.mjs).
if (typeof window !== "undefined") window.addEventListener("beforeunload", () => {});
export const early = true;
