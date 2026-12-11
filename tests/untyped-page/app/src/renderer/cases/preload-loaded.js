// @ts-nocheck
// The preload's API is there when the page's scripts run, the one it exposes once Electron has loaded it too.
console.log("preload", JSON.stringify(window.preloadNow), JSON.stringify(window.preloadLoaded));
